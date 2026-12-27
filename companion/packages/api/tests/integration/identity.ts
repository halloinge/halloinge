import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import WebSocket from 'ws';
import mongoose from 'mongoose';
import { checkProgramme } from './programme.js';
import { checkOidc } from './oidc.js';
import { createOTP } from '@better-auth/utils/otp';
import { base32 } from '@better-auth/utils/base32';
import { checkOpenHealth } from './openhealth.js';
import { expect, vi } from 'vitest';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { prepareDirectory, database, rolesClaim } from '../../src/auth/directory.js';

export async function checkIdentity(base: string, databaseUrl: string) {
  await prepareDirectory();
  const setup = randomUUID();
  process.env.BETTER_AUTH_SETUP_TOKEN = setup;
  process.env.OMAT_RUNNER_BOOTSTRAP_ADMIN = 'true';
  process.env.OMAT_RUNNER_URL = 'http://127.0.0.1:8787';
  process.env.OMAT_RUNNER_TOKEN = randomUUID();
  process.env.OMAT_RUNNER_ADMIN_TOKEN = randomUUID();
  const credentials = { email: 'alex@example.invalid', password: randomUUID(), name: 'Alex' };
  const post = (path: string, body: object, headers = {}) =>
    fetch(base + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: new URL(base).origin, ...headers },
      body: JSON.stringify(body),
    });
  const register = (code: string, email = credentials.email) =>
    post('auth/sign-up/email', { ...credentials, email }, { 'x-registration-code': code });
  const refused = await register('incorrect');
  expect(refused.status, (await refused.text()).slice(0, 200)).toBe(403);
  const invalid = await post('auth/sign-up/email', { ...credentials, password: 'short' }, { 'x-registration-code': setup });
  expect(invalid.status).toBe(400);
  expect(await database().collection('authSetup').countDocuments()).toBe(0);
  const attempts = await Promise.all([register(setup), register(setup, 'parallel@example.invalid')]);
  expect(attempts.map(result => result.status).sort()).toEqual([200, 403]);
  const created = attempts.find(result => result.status === 200)!;
  expect((await register(setup, 'second@example.invalid')).status).toBe(403);
  const firstUser = await created.json();
  expect(firstUser.user.id).toMatch(/^[a-f0-9]{24}$/);
  const operatorSession = async () => {
    const cookie = created.headers.get('set-cookie')!.split(';')[0];
    const response = await post('session', {}, { cookie, 'x-companion': 'web' });
    expect(response.status).toBe(200);
    return response.json();
  };
  const operator = await operatorSession();
  expect(operator.user.sub).toBe('local:' + firstUser.user.id);
  expect(operator.user[rolesClaim]).toEqual(['runner-admin']);
  const group = new mongoose.Types.ObjectId();
  const person = new mongoose.Types.ObjectId();
  const marketplace = () => fetch(base + 'marketplace/patients/' + person, {
    headers: { authorization: 'Bearer ' + operator.token },
  });
  await database().collection('users').insertOne({ _id: person, organization: group, category: 'patient', role: 'patient' });
  expect((await marketplace()).status).toBe(403);
  const admin = await database().collection('users').insertOne({ owner: operator.user.sub, organization: group, role: 'admin' });
  await checkProgramme(base, operator.token, group, person, admin.insertedId);
  expect(await (await marketplace()).json()).toMatchObject({ canManage: true, canManageImages: true });
  const inviteCode = randomBytes(48).toString('base64url');
  await database().collection('users').insertOne({ email: 'invited@example.invalid', status: 'invited', inviteCode });
  expect((await register(inviteCode, 'wrong@example.invalid')).status).toBe(403);
  const invited = await register(inviteCode, 'invited@example.invalid');
  expect(invited.status).toBe(200);
  expect(await database().collection('companionIdentities').findOne({ userId: (await invited.json()).user.id })).toBeNull();
  expect(await database().collection('users').countDocuments({ email: credentials.email })).toBe(0);
  credentials.email = 'migrated@example.invalid';
  const organization = new mongoose.Types.ObjectId();
  await database().collection('users').insertOne({ organization, owner: 'auth0|existing', role: 'user' });
  const migrationCode = execFileSync(
    process.execPath,
    [
      fileURLToPath(new URL('../../scripts/authorize-account.mjs', import.meta.url)),
      credentials.email,
      'auth0|existing',
      'ai',
    ],
    {
      encoding: 'utf8',
      env: { PATH: process.env.PATH, MONGODB_URL: databaseUrl },
    },
  ).trim();
  expect((await register(migrationCode, 'other@example.invalid')).status).toBe(403);
  expect((await register(migrationCode)).status).toBe(200);
  expect((await register(migrationCode)).status).toBe(403);
  const signedIn = await post('auth/sign-in/email', credentials);
  expect(signedIn.status).toBe(200);
  const cookie = signedIn.headers.get('set-cookie')!.split(';')[0];
  const session = await post('session', {}, { cookie, 'x-companion': 'web' });
  expect(session.status).toBe(200);
  const account = await session.json();
  expect(account.localAccount).toBe(true);
  expect(account.user.sub).toBe('auth0|existing');
  const current = (value: string) =>
    fetch(base + 'accounts/current', {
      headers: { authorization: 'Bearer ' + value, cookie },
    });
  expect((await current('invalid')).status).toBe(401);
  const profile = await current(account.token);
  expect(profile.status).toBe(200);
  expect(await profile.json()).toMatchObject({ user_id: 'auth0|existing', email: credentials.email });
  expect(account.user['https://halloinge.com/roles']).toEqual(['ai']);
  const key = randomBytes(32).toString('hex');
  const tokens = database().collection('tokens');
  const keyId = await tokens.insertOne({ owner: account.user.sub, value: createHash('sha256').update(key).digest('hex') });
  const useKey = () => fetch(base + 'accounts/current', { headers: { 'x-api-key': key } });
  expect((await useKey()).status).toBe(200);
  await tokens.updateOne({ _id: keyId.insertedId }, { $set: { expiresAt: new Date(0) } });
  expect((await useKey()).status).toBe(401);
  await checkOpenHealth(base, account.token);
  // Use the real shared router without IoT credentials, including the POST
  // used by the companion form and the documented PATCH endpoint.
  const patient = new mongoose.Types.ObjectId();
  const foreign = new mongoose.Types.ObjectId();
  await database().collection('users').insertMany([
    { _id: patient, organization, role: 'patient' },
    { _id: foreign, organization: new mongoose.Types.ObjectId(), role: 'patient' },
  ]);
  const device = await database().collection('devices').insertOne({
    organization, kind: 'avatarmediki', deviceId: randomUUID(), meta: { locallyManaged: true },
  });
  const settings = (method: string, values?: object) =>
    fetch(base + 'devices/' + device.insertedId, {
      method,
      headers: { authorization: 'Bearer ' + account.token, 'content-type': 'application/json' },
      body: JSON.stringify(values),
    });
  expect((await settings('GET')).status).toBe(200);
  const assigned = await settings('POST', { patient, organization, meta: { name: 'Test' } });
  expect(assigned.status).toBe(200);
  expect(await assigned.json()).toMatchObject({ patient: String(patient), meta: { name: 'Test', locallyManaged: true } });
  expect((await settings('PATCH', { patient: foreign })).status).toBe(403);
  expect(await (await settings('GET')).json()).toMatchObject({ patient: String(patient) });
  expect((await settings('PATCH', { patient: null })).status).toBe(200);
  const socket = new WebSocket(base.replace('http:', 'ws:') + 'companion/ws/sync');
  await once(socket, 'open');
  socket.send(JSON.stringify({ type: 'hello', role: 'companion', organization, token: account.token }));
  const [welcome] = await once(socket, 'message');
  expect(JSON.parse(String(welcome)).type).toBe('welcome');
  // Use only fake Firebase settings and never contact the delivery service.
  const installation = { platform: 'android', token: 'test-logout-device-1234567890' };
  try {
    vi.stubEnv('FIREBASE_CLIENT_EMAIL', 'local@example.invalid');
    vi.stubEnv('FIREBASE_PRIVATE_KEY', 'synthetic-only');
    vi.stubEnv('FIREBASE_PROJECT_ID', 'synthetic-only');
    expect((await fetch(base + 'mobile/push', { method: 'PUT',
      headers: { authorization: 'Bearer ' + account.token, 'content-type': 'application/json' },
      body: JSON.stringify(installation) })).status).toBe(204);
  } finally { vi.unstubAllEnvs(); }
  expect(await database().collection('mobilePush').countDocuments(installation)).toBe(1);
  const closed = once(socket, 'close');
  expect((await post('auth/sign-out', {}, { cookie })).status).toBe(200);
  expect(await database().collection('mobilePush').countDocuments(installation)).toBe(0);
  expect((await current(account.token)).status).toBe(401);
  expect((await closed)[0]).toBe(1008);
  const challenge = await post('auth/sign-in/email', credentials);
  const access = { cookie: challenge.headers.get('set-cookie')!.split(';')[0] };
  const enrollment = await post('auth/two-factor/enable', { password: credentials.password }, access);
  expect(enrollment.status).toBe(200);
  const { totpURI, backupCodes } = await enrollment.json();
  const secret = new URL(totpURI).searchParams.get('secret')!;
  const code = await createOTP(base32.decode(secret)).totp();
  expect((await post('auth/two-factor/verify-totp', { code }, access)).status).toBe(200);
  const secondLogin = await post('auth/sign-in/email', credentials);
  expect(await secondLogin.json()).toMatchObject({ twoFactorRedirect: true });
  const challengeCookie = secondLogin.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
  expect((await post('session', {}, { cookie: challengeCookie, 'x-companion': 'web' })).status).toBe(401);
  const recovered = await post('auth/two-factor/verify-backup-code', { code: backupCodes[0] }, { cookie: challengeCookie });
  expect(recovered.status).toBe(200);
  await checkOidc(base);
  const bindings = database().collection('companionIdentities');
  expect(await bindings.countDocuments({ roles: 'runner-admin' })).toBe(1);
  await bindings.updateOne({ userId: firstUser.user.id }, { $set: { roles: [] } });
  expect((await operatorSession()).user[rolesClaim]).toEqual([]);
  expect(await (await marketplace()).json()).toMatchObject({ canManage: true, canManageImages: false });
  expect((await register(setup, 'retry@example.invalid')).status).toBe(403);
  expect(await bindings.countDocuments({ roles: 'runner-admin' })).toBe(0);
}
