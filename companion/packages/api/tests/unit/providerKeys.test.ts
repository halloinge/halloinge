import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, get, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import routes from '../../src/providerKeys/routes.js';
import { canManageProviderKeys, changeKey, keySource, providerCredentials, providerKey, startProviderKeys } from '../../src/providerKeys/store.js';

const { rows, session } = vi.hoisted(() => ({ rows: new Map(), session: vi.fn() }));
vi.mock('../../src/auth/session.js', () => ({ authService: () => ({ api: { getSession: session } }) }));
vi.mock('../../src/auth/directory.js', () => ({
  database: () => ({
    collection: () => ({
      findOne: ({ _id }) => rows.get(_id),
      replaceOne: ({ _id }, data) => rows.set(_id, data),
      deleteOne: ({ _id }) => rows.delete(_id),
    }),
  }),
}));

const path = '/v1/provider-keys';
const app = express().use(path, routes);
const post = (body: object) => request(app).post(path).set('x-companion', 'web').send(body);
const save = { action: 'save', provider: 'openai', key: 'dummy-test-only' };
const remove = { action: 'remove', provider: 'openai' };
const servers: Server[] = [];
let directory: string;
let override: string;
beforeEach(async () => {
  for (const name of [
    'OPENAI_API_KEY', 'OPENWEATHERMAP_API_KEY', 'YOUTUBE_API_KEY', 'ELEVENLABS_API_KEY',
    'SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET', 'SPOTIFY_REDIRECT_URI',
    'TWILIO_ACCOUNT_SID', 'TWILIO_API_KEY_SID', 'TWILIO_API_KEY_SECRET', 'TWILIO_AUTH_TOKEN',
    'TWILIO_TWIML_APP_SID', 'TWILIO_WEBHOOK_BASE_URL',
  ]) vi.stubEnv(name, '');
  vi.stubEnv('BETTER_AUTH_URL', 'https://home.example.test');
  vi.stubEnv('SELF_HOST_DEVICE_URL', 'http://127.0.0.1:3000');
  vi.stubGlobal('fetch', vi.fn());
  directory = mkdtempSync(join(tmpdir(), 'keys-'));
  session.mockResolvedValue({ user: { id: 'owner' } });
  override = '';
  servers.push(startProviderKeys({ key: randomBytes(32), directory, ownerId: () => 'owner' }));
  servers.push(createServer((_req, res) => res.end(override)).listen(join(directory, 'device.sock')));
  await Promise.all(servers.map(server => once(server, 'listening')));
});
afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise(resolve => server.close(resolve))));
  rows.clear();
  rmSync(directory, { recursive: true, force: true });
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('limits management to the original owner session, including read access', async () => {
  await request(app).post(path).send(save).expect(403);
  await post(save).set('x-api-key', 'token').expect(403);
  await post(save).set('x-device-key', 'device').expect(403);
  await post(save).set('authorization', 'Bearer token').expect(403);
  await post(save).set('origin', 'http://127.0.0.1:3000').expect(403);
  session.mockResolvedValueOnce(null);
  await post(save).expect(401);
  session.mockResolvedValue({ user: { id: 'invited-admin' } });
  await request(app).get(path).set('x-companion', 'web').expect(403);
  await post(save).expect(403);
  expect(rows.size).toBe(0);
});

it('returns metadata only and resolves each change without restarting', async () => {
  expect(await keySource('openai')).toBe('missing');
  await post(save).expect(200, { id: 'openai', source: 'saved' });
  expect(JSON.stringify([...rows])).not.toContain(save.key);
  const original = rows.get('openai');
  await post(save).expect(200);
  expect(rows.get('openai').iv).not.toEqual(original.iv);
  expect(await providerKey('openai')).toBe(save.key);
  const status = await request(app).get(path).set('x-companion', 'web').expect(200);
  expect(status.headers['cache-control']).toContain('no-store');
  expect(status.body.services).toEqual([
    { id: 'openai', source: 'saved' }, { id: 'openweathermap', source: 'missing' }, { id: 'youtube', source: 'missing' },
    { id: 'elevenlabs', source: 'missing' },
    { id: 'spotify', source: 'missing', locked: [], saved: false, redirectUri: 'https://home.example.test/v1/apps/spotify/callback' },
    { id: 'twilio', source: 'missing', locked: [], saved: false, webhookBaseUrl: 'https://home.example.test' },
  ]);
  rows.set('youtube', original);
  expect(await keySource('youtube')).toBe('unavailable');
  await post({ ...save, key: 'updated-dummy' }).expect(200);
  expect(await providerKey('openai')).toBe('updated-dummy');
  await post(remove).expect(200, { id: 'openai', source: 'missing' });
  expect(await providerKey('openai')).toBe('');
});

it('respects both deployment overrides and preserves the encrypted fallback', async () => {
  await post(save).expect(200);
  override = 'device-override';
  for (const value of ['device-override', 'api-override']) {
    if (value === 'api-override') vi.stubEnv('OPENAI_API_KEY', '  api-override ');
    expect(await providerKey('openai')).toBe(value);
    expect(await keySource('openai')).toBe('environment');
    await post(remove).expect(409);
    await post({ ...save, key: 'should-not-be-saved' }).expect(409);
    await post({ ...save, action: 'test' }).expect(409);
  }
  expect(fetch).not.toHaveBeenCalled();
  override = '';
  vi.stubEnv('OPENAI_API_KEY', ' ');
  expect(await providerKey('openai')).toBe(save.key);
  await new Promise(resolve => servers.pop()!.close(resolve));
  expect(await keySource('openai')).toBe('unavailable');
  await post(remove).expect(503);
  expect(rows.has('openai')).toBe(true);
});

it('never returns YouTube, arbitrary settings or API keys to the public router', async () => {
  await post(save).expect(200);
  const ipc = (path: string) => new Promise(resolve => {
    get({ socketPath: join(directory, 'api.sock'), path, agent: false }, res => {
      let value = '';
      res.on('data', chunk => { value += chunk; });
      res.on('end', () => resolve([res.statusCode, value]));
    });
  });
  expect(await ipc('/openai')).toEqual([200, save.key]);
  for (const id of ['youtube', 'elevenlabs', 'spotify', 'twilio']) expect(await ipc('/' + id)).toEqual([404, '']);
  expect(await ipc('/BETTER_AUTH_SECRET')).toEqual([404, '']);
  await request(app).get(path + '/openai').set('x-companion', 'web').expect(404);
  await post({ ...save, provider: 'BETTER_AUTH_SECRET' }).expect(400);
  await post({ ...save, url: 'https://other.invalid' }).expect(400);
  await post({ ...save, key: 'abc defghi' }).expect(400);
  const malformed = await request(app).post(path).set('x-companion', 'web').type('json').send('{"key":"' + save.key).expect(400);
  expect(malformed.text).not.toContain(save.key);
});

it.each(['openai', 'openweathermap', 'youtube', 'elevenlabs'])('tests %s without saving input or echoing provider failures', async provider => {
  const cmd = { ...save, action: 'test', provider };
  const mock = vi.mocked(fetch);
  mock.mockResolvedValueOnce(new Response(save.key, { status: 401 }));
  await post(cmd).expect(200, { result: 'denied' });
  expect(rows.size).toBe(0);
  expect(mock.mock.calls[0][1]?.redirect).toBe('error');
  await post({ ...save, provider }).expect(200);
  mock.mockResolvedValueOnce(new Response('{}'));
  await post({ provider, action: 'test' }).expect(200, { result: 'ok' });
  mock.mockRejectedValueOnce(Error(save.key));
  await post({ provider, action: 'test' }).expect(200, { result: 'unavailable' });
});

it('ignores stored keys and disables management outside a home installation', async () => {
  await post(save).expect(200);
  await new Promise(resolve => servers.shift()!.close(resolve));
  expect(await providerKey('openai')).toBe('');
  expect(await changeKey('openai', null)).toBe(false);
  expect(await canManageProviderKeys('owner')).toBe(false);
  vi.stubEnv('OPENAI_API_KEY', 'server-only');
  expect(await providerKey('openai')).toBe('server-only');
});

const spotify = { clientId: 'test-client-id', clientSecret: 'test-client-secret' };
const twilio = {
  accountSid: 'AC' + '1'.repeat(32), apiKeySid: 'SK' + '2'.repeat(32), twimlAppSid: 'AP' + '3'.repeat(32),
  authToken: 'test-token', apiKeySecret: 'test-secret',
};
const statusFor = async (id: string) => {
  const result = await request(app).get(path).set('x-companion', 'web').expect(200);
  return result.body.services.find((value: { id: string }) => value.id === id);
};

it('uses only the API environment for ElevenLabs and probes voices without generating speech', async () => {
  override = 'unrelated-device-key';
  const provider = 'elevenlabs';
  await post({ ...save, provider }).expect(200);
  expect(await providerKey(provider)).toBe(save.key);
  vi.stubEnv('ELEVENLABS_API_KEY', '  test-env-key ');
  await post({ ...remove, provider }).expect(409);
  vi.mocked(fetch).mockResolvedValueOnce(new Response('{}'));
  await post({ provider, action: 'test' }).expect(200, { result: 'ok' });
  const [url, options] = vi.mocked(fetch).mock.calls[0];
  expect(String(url)).toBe('https://api.elevenlabs.io/v2/voices?page_size=1');
  expect(new Headers(options?.headers).get('xi-api-key')).toBe('test-env-key');
});

it.each([['spotify', spotify], ['twilio', twilio]] as const)('stores one encrypted %s group and never returns its contents', async (provider, credentials) => {
  const body = { provider, action: 'save', credentials };
  await post({ ...body, credentials: {} }).expect(400);
  await post({ ...body, credentials: { ...credentials, webhookBaseUrl: 'https://invalid.test' } }).expect(400);
  await post({ ...body, action: 'remove' }).expect(400);
  const saved = await post(body).expect(200);
  expect(await providerCredentials(provider)).toEqual(credentials);
  expect(rows.size).toBe(1);
  const status = await statusFor(provider);
  expect(status).toEqual(saved.body);
  expect(status).toMatchObject({ source: 'saved', locked: [] });
  for (const secret of Object.values(credentials)) {
    expect(saved.text).not.toContain(secret);
    expect(JSON.stringify([...rows])).not.toContain(secret);
  }
  await post({ provider, action: 'remove' }).expect(200);
  expect(Object.values(await providerCredentials(provider)).every(v => v === '')).toBe(true);
});

it('locks each Spotify field separately, including tests, and ignores local credentials on hosted APIs', async () => {
  const provider = 'spotify';
  const cmd = { provider, action: 'save', credentials: spotify };
  vi.stubEnv('SPOTIFY_CLIENT_ID', ' env-client-id  ');
  vi.stubEnv('SPOTIFY_REDIRECT_URI', 'https://remote.test/v1/apps/spotify/callback');
  expect(await statusFor(provider)).toMatchObject({
    source: 'partial', locked: ['clientId'], redirectUri: 'https://remote.test/v1/apps/spotify/callback',
  });
  await post(cmd).expect(409);
  await post({ ...cmd, action: 'test' }).expect(409);
  expect(fetch).not.toHaveBeenCalled();
  const credentials = { clientSecret: spotify.clientSecret };
  vi.mocked(fetch).mockResolvedValueOnce(new Response('secret-access-token'));
  await post({ ...cmd, credentials, action: 'test' }).expect(200, { result: 'ok' });
  const [url, options] = vi.mocked(fetch).mock.calls[0];
  expect(url).toBe('https://accounts.spotify.com/api/token');
  expect(new Headers(options?.headers).get('authorization')).toBe('Basic ' + Buffer.from('env-client-id:' + credentials.clientSecret).toString('base64'));
  expect(rows.size).toBe(0);
  await post({ ...cmd, credentials }).expect(200);
  expect(await providerCredentials(provider)).toEqual({ clientId: 'env-client-id', ...credentials });
  vi.stubEnv('SPOTIFY_CLIENT_SECRET', 'env-secret');
  expect((await statusFor(provider)).source).toBe('environment');
  await post({ ...remove, provider }).expect(409);
  vi.stubEnv('SPOTIFY_CLIENT_ID', '');
  expect((await providerCredentials(provider)).clientId).toBe('');
  vi.stubEnv('SPOTIFY_CLIENT_SECRET', '');
  expect(await statusFor(provider)).toMatchObject({ source: 'partial', saved: true });
  await new Promise(resolve => servers.shift()!.close(resolve));
  expect(await providerCredentials(provider)).toEqual({ clientId: '', clientSecret: '' });
});

it('checks Twilio auth and API key against the selected application without a call or webhook request', async () => {
  const provider = 'twilio';
  vi.stubEnv('TWILIO_WEBHOOK_BASE_URL', 'https://voice.example.test/');
  vi.stubEnv('TWILIO_AUTH_TOKEN', twilio.authToken);
  const { authToken, ...credentials } = twilio;
  const cmd = { provider, credentials, action: 'test' };
  await post({ ...cmd, credentials: { ...credentials, twimlAppSid: '../not-an-app' } }).expect(400);
  await post({ ...cmd, credentials: twilio }).expect(409);
  const mock = vi.mocked(fetch);
  mock.mockResolvedValueOnce(new Response(authToken)).mockResolvedValueOnce(new Response(twilio.apiKeySecret, { status: 401 }));
  await post(cmd).expect(200, { result: 'denied' });
  expect(rows.size).toBe(0);
  const base = 'https://api.twilio.com/2010-04-01/Accounts/' + twilio.accountSid;
  expect(mock.mock.calls.map(([url]) => url)).toEqual([base + '.json', base + '/Applications/' + twilio.twimlAppSid + '.json']);
  expect(mock.mock.calls.map(([, options]) => new Headers(options?.headers).get('authorization'))).toEqual(
    [twilio.accountSid + ':' + authToken, twilio.apiKeySid + ':' + twilio.apiKeySecret].map(s => 'Basic ' + Buffer.from(s).toString('base64')),
  );
  await post({ ...cmd, action: 'save' }).expect(200);
  expect(await statusFor(provider)).toMatchObject({ source: 'saved', locked: ['authToken'], webhookBaseUrl: 'https://voice.example.test' });
  mock.mockRejectedValueOnce(Error(authToken)).mockResolvedValueOnce(new Response('{}'));
  await post({ provider, action: 'test' }).expect(200, { result: 'unavailable' });
  const removed = await post({ provider, action: 'remove' }).expect(200);
  expect(removed.body.source).toBe('partial');
  expect((await providerCredentials(provider)).authToken).toBe(authToken);
});
