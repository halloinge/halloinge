import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { createSetup } from './local-setup.mjs';
import { selectedRelay, standard } from './connection.mjs';

const kiosk = 'http://127.0.0.1:3000';
const origin = 'https://phone.example.invalid';
const account = { email: 'owner@example.invalid', password: 'synthetic-only' };

function fixture(t, state = { completed: true, ownerId: 'original' }) {
  const temp = mkdtempSync(join(tmpdir(), 'inge-maintenance-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const file = join(temp, 'onboarding.json');
  writeFileSync(file, JSON.stringify(state));
  const setup = createSetup({
    origin, kiosk, file, apiBase: 'http://api.invalid/v1/',
    connection: { settings: () => ({ base: 'local', standard: 'connect.test' }) },
    profile: async () => ({
      newProfile: () => ({ organization: 'home', patient: 'first', deviceId: 'device', deviceApiKey: 'dummy' }),
      provision: async (keys, hardware, firstName) => {
        assert.equal(keys.patient, 'first');
        assert.match(hardware, /^avatarmediki-/);
        assert.equal(firstName, 'Test');
      },
    }),
  });
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push(url);
    if (url.endsWith('session/config')) return Response.json({ setup: true });
    if (url.endsWith('auth/sign-out')) {
      assert.equal(options.headers.cookie, 'session=test');
      return Response.json({ success: true });
    }
    assert.ok(url.endsWith('auth/sign-in/email'));
    const { email, password } = JSON.parse(options.body);
    if (password !== account.password) return new Response(null, { status: 401 });
    return Response.json({ user: { id: email === account.email ? 'original' : 'different' } },
      { headers: { 'set-cookie': 'session=test; HttpOnly' } });
  });
  async function post(action, body = {}, local = true, source = local ? kiosk : origin) {
    const req = Object.assign(Readable.from([JSON.stringify(body)]), {
      url: '/local-setup/' + action, method: 'POST', headers: { origin: source, 'x-omat-setup': '1' },
    });
    let result;
    await setup(local)(req, {
      statusCode: 200,
      setHeader(name) { assert.notEqual(name.toLowerCase(), 'set-cookie'); },
      end(data) { result = { status: this.statusCode, data: JSON.parse(data) }; },
    });
    return result;
  }
  async function access() {
    let status;
    await setup(false)({ method: 'GET', url: '/local-setup/access' }, {
      setHeader() {}, end() { status = this.statusCode; },
    });
    return status;
  }
  return { calls, post, access, saved: () => JSON.parse(readFileSync(file, 'utf8')) };
}

const person = { firstName: 'Test', lastName: '' };
const protection = { pin: '157429' };

test('only the kiosk can provision a local profile, with no account, login or reusable credential in storage', async t => {
  const { calls, post, saved, access } = fixture(t, {});
  assert.equal((await post('profile', person, false)).status, 403);
  assert.equal((await post('profile', person, true, origin)).status, 403);
  assert.equal((await post('profile', { ...person, pin: '123' })).status, 400);
  assert.equal((await post('profile', { ...person, firstName: '  ' })).status, 400);
  assert.equal((await post('profile', person)).status, 200);
  assert.equal((await post('status')).data.phase, 'collect');
  assert.equal((await post('status', {}, false)).status, 403);
  assert.equal((await post('saved', { deviceId: 'device' })).status, 200);
  assert.equal((await post('profile', person)).status, 403);
  assert.equal((await post('status')).data.phase, 'done');
  assert.equal(await access(), 403);
  assert.ok(calls.every(path => path.endsWith('session/config')));
  assert.equal(saved().organization, 'home');
  assert.ok(!saved().credential && !saved().pending && !saved().ownerId && !saved().email);
  assert.equal(saved().pin, undefined);
  assert.equal((await post('settings')).data.needsAccount, true);
  const { data } = await post('unlock');
  assert.ok(data.ticket && !data.access);
  assert.equal((await post('redeem', data)).data.granted, true);
  const { invite } = (await post('invite')).data;
  assert.equal((await post('scan', { invite }, false)).data.hasProfile, true);
  assert.equal(await access(), 403);
});

test('a PIN protects settings and later phone enrollment, including direct kiosk API calls', async t => {
  const { post, access, saved } = fixture(t, {});
  const now = t.mock.method(Date, 'now', () => 10000);
  await post('profile', person);
  assert.equal((await post('setpin', protection)).status, 403);
  await post('saved', { deviceId: 'device' });
  const old = await post('unlock');
  assert.equal((await post('setpin', protection, false)).status, 403);
  assert.equal((await post('setpin', protection, true, origin)).status, 403);
  assert.equal((await post('setpin', { pin: '123' })).status, 400);
  assert.equal((await post('setpin', protection)).status, 200);
  assert.notEqual(saved().pin.hash, protection.pin);
  assert.equal(saved().pin.hash.length, 64);
  assert.equal((await post('redeem', old.data)).status, 403);
  assert.equal((await post('setpin', { pin: '000000' })).status, 409);
  assert.equal((await post('unlock', protection, false)).status, 403);
  assert.equal((await post('unlock', { pin: '000000' })).status, 401);
  assert.equal((await post('unlock', protection)).status, 429);
  now.mock.mockImplementation(() => 15000);
  const { data } = await post('unlock', protection);
  assert.ok(data.access && data.ticket);
  assert.equal((await post('redeem', data)).data.granted, true);
  assert.equal((await post('redeem', data)).status, 403);
  assert.equal((await post('configure', { mode: 'standard' })).status, 403);
  assert.equal((await post('invite')).status, 403);
  const { invite } = (await post('invite', data)).data;
  const { client, hasProfile } = (await post('scan', { invite }, false)).data;
  assert.equal(hasProfile, true);
  assert.equal((await post('finish', { client }, false)).status, 403);
  const { request } = (await post('status', data)).data;
  assert.equal((await post('approve', { request })).status, 403);
  assert.equal((await post('approve', { request, ...data })).status, 200);
  assert.equal((await post('poll', { client }, false)).data.approved, true);
  assert.equal(await access(), 403);
  await post('cancel');
  now.mock.mockImplementation(() => 320000);
  assert.equal((await post('invite', data)).status, 403);
  assert.equal((await post('removepin', protection, false)).status, 403);
  assert.equal((await post('removepin', { pin: '000000' })).status, 401);
  now.mock.mockImplementation(() => 330000);
  assert.equal((await post('removepin', protection)).status, 200);
  assert.equal(saved().pin, undefined);
  assert.equal(saved().access, undefined);
  assert.equal((await post('unlock')).status, 200);
  assert.equal(await access(), 403);
});

test('adding a companion to a device-first installation does not make a local PIN mandatory', async t => {
  const { post } = fixture(t, { completed: true, localProfile: true, ownerId: 'original' });
  assert.equal((await post('unlock')).status, 200);
  assert.equal((await post('setpin', protection)).status, 200);
  assert.equal((await post('settings')).data.needsAccount, false);
  assert.equal((await post('unlock', protection)).status, 200);
  assert.equal((await post('removepin', protection)).status, 200);
  assert.equal((await post('unlock')).status, 200);
});

test('an existing PIN remains active without the new profile marker', async t => {
  const { post, saved } = fixture(t, { completed: true, localProfile: true });
  await post('setpin', protection);
  const legacy = fixture(t, { completed: true, pin: saved().pin, organization: 'home' });
  assert.equal((await legacy.post('settings')).data.locked, true);
  assert.equal((await legacy.post('unlock', protection)).status, 200);
  assert.equal((await legacy.post('invite')).status, 403);
});

test('relay selection accepts a custom HTTPS domain and rejects other addresses', () => {
  assert.equal(selectedRelay({ mode: 'standard', server: 'not-used.test' }), standard);
  assert.equal(selectedRelay({ mode: 'local' }), 'local');
  assert.equal(selectedRelay({ mode: 'custom', server: ' https://Relay.Example.org/ ' }), 'relay.example.org');
  for (const server of ['', 'http://example.org', 'relay.example.org:123', 'relay.example.org/path',
    'https://user@example.org', '127.0.0.1', 'relay.local', 'relay.internal', 'relay.example.org?query']) {
    assert.throws(() => selectedRelay({ mode: 'custom', server }));
  }
});

test('phone socket and foreign origins cannot grant or consume maintenance', async t => {
  const { calls, post } = fixture(t);
  for (const action of ['unlock', 'redeem', 'settings', 'setpin', 'removepin']) {
    assert.equal((await post(action, account, false)).status, 410);
    assert.equal((await post(action, account, true, origin)).status, 403);
  }
  assert.equal(calls.length, 0);
  assert.equal((await post('setpin', protection)).status, 410);
});

test('owner ticket is single-use, loopback-only and separate from account cookies', async t => {
  const { calls, post } = fixture(t);
  const { data } = await post('unlock', account);
  assert.match(data.ticket, /^[\w-]{43}$/);
  assert.equal(calls.length, 2);
  assert.equal((await post('redeem', data, false)).status, 410);
  assert.equal((await post('redeem', { ticket: 'invalid' })).status, 410);
  assert.deepEqual(await post('redeem', data), { status: 200, data: { granted: true } });
  assert.equal((await post('redeem', data)).status, 410);
  assert.deepEqual((await post('settings')).data,
    { base: 'local', standard: 'connect.test', ready: true, canUnlock: true });
});

test('login rejects an incorrect password, throttles retries and rejects another valid account', async t => {
  const { post } = fixture(t);
  const now = t.mock.method(Date, 'now', () => 10000);
  assert.equal((await post('unlock', { ...account, password: 'incorrect' })).status, 401);
  assert.equal((await post('unlock', account)).status, 429);
  now.mock.mockImplementation(() => 15000);
  assert.equal((await post('unlock', { ...account, email: 'other@example.invalid' })).status, 403);
});

test('expired ticket cannot reopen settings', async t => {
  const { post } = fixture(t);
  const now = t.mock.method(Date, 'now', () => 10000);
  const { data } = await post('unlock', account);
  now.mock.mockImplementation(() => 71000);
  assert.equal((await post('redeem', data)).status, 410);
});

test('older installations without an owner ID keep their existing access paths', async t => {
  const { calls, post } = fixture(t, { completed: true });
  assert.equal((await post('settings')).data.canUnlock, false);
  assert.equal((await post('unlock', account)).status, 410);
  assert.equal(calls.length, 0);
});
