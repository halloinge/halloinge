import { test } from 'node:test';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openApprovals } from '../approvals.mjs';
import { settings, createService } from '../service.mjs';

const token = randomBytes(32).toString('hex');
const adminToken = randomBytes(32).toString('hex');
const ref = index => 'ghcr.io/omat-example/backend@sha256:' + index.toString(16).padStart(64, '0');
const image = ref(1);
const fixed = ref(2);
const input = { surface: 'device', payload: { action: 'read' }, state: null };
const base = { OMAT_DOCKER_SOCKET: '/unused.sock', OMAT_RUNNER_TOKEN: token, OMAT_RUNNER_IMAGES: fixed };
const manage = { OMAT_RUNNER_ADMIN_TOKEN: adminToken, OMAT_RUNNER_APPROVALS_DIR: '/unused' };

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'omat-approvals-'));
  const env = { ...base, ...manage, OMAT_RUNNER_APPROVALS_DIR: directory };
  const servers = new Set();
  const close = server => new Promise(resolve => server.close(() => {
    servers.delete(server);
    resolve();
  }));
  t.after(async () => {
    await Promise.all([...servers].map(close));
    rmSync(directory, { recursive: true, force: true });
  });
  async function start(backend = {}, config = env) {
    const server = createService(settings(config), backend);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    servers.add(server);
    async function call(path, body, key, expected = 200) {
      const response = await fetch('http://127.0.0.1:' + server.address().port + '/v1/' + path, {
        method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      assert.equal(response.status, expected, path);
      return response.json();
    }
    return {
      close: () => close(server),
      call,
      admin: (action, data, status) => call('approvals/' + action, data, adminToken, status),
    };
  }
  return { env, directory, file: join(directory, 'approvals.sqlite'), start };
}

test('requires a separate management token and private absolute directory', () => {
  for (const change of [
    { OMAT_RUNNER_ADMIN_TOKEN: '' }, { OMAT_RUNNER_ADMIN_TOKEN: token }, { OMAT_RUNNER_ADMIN_TOKEN: 'short' },
    { OMAT_RUNNER_APPROVALS_DIR: '' }, { OMAT_RUNNER_APPROVALS_DIR: 'relative' },
    { OMAT_RUNNER_IMAGES: fixed + ',' }, { OMAT_RUNNER_IMAGES: 'ghcr.io/org/image:latest' },
  ]) assert.throws(() => settings({ ...base, ...manage, ...change }));
  for (const value of [undefined, '']) {
    assert.equal(settings({ ...base, ...manage, OMAT_RUNNER_IMAGES: value }).images.size, 0);
    assert.throws(() => settings({ ...base, OMAT_RUNNER_IMAGES: value }));
  }
});

test('rejects unsafe permissions, symlinks and corrupt approval state at startup', t => {
  const { directory, file, env } = fixture(t);
  const start = () => createService(settings(env), {});
  chmodSync(directory, 0o755);
  assert.throws(start);
  chmodSync(directory, 0o700);
  const target = join(directory, 'target');
  writeFileSync(target, '', { mode: 0o600 });
  symlinkSync(target, file);
  assert.throws(start);
  assert.equal(statSync(target).size, 0);
  rmSync(file);
  writeFileSync(file, 'invalid database', { mode: 0o600 });
  assert.throws(start);
});

test('isolates administration from job credentials and accepts only exact request shapes', async t => {
  const { start } = fixture(t);
  const disabled = await start({}, { ...base, OMAT_RUNNER_ADMIN_TOKEN: '', OMAT_RUNNER_APPROVALS_DIR: '' });
  await disabled.admin('list', {}, 401);
  await disabled.call('approvals/approve', { image }, token, 401);
  await disabled.call('check', { image }, token, 403);
  const { call, admin } = await start();
  for (const action of ['list', 'approve', 'revoke']) {
    await call('approvals/' + action, action === 'list' ? {} : { image }, token, 401);
    await admin(action, { image, flags: [] }, 400);
  }
  for (const action of ['check', 'prepare', 'run']) {
    await call(action, { image: fixed }, adminToken, 401);
  }
  await admin('list', { image }, 400);
  await admin('approve', {}, 400);
  for (const invalid of [null, [image], 'ghcr.io/omat-example/backend:latest', image.replace('ghcr.io', 'other')]) {
    await admin('approve', { image: invalid }, 400);
    await admin('revoke', { image: invalid }, 400);
  }
  await admin('approve', { image: fixed }, 409);
  await admin('revoke', { image: fixed }, 409);
  assert.deepEqual(await admin('list', {}), { images: [], staticImages: [fixed] });
  await call('check', { image: fixed }, token);
});

test('persists exact grants and revocations across restarts without pulling on approval', async t => {
  const { start, file, env } = fixture(t);
  let prepares = 0;
  const backend = {
    prepare: async () => { prepares++; },
    run: async () => Buffer.from('{"result":true}'),
  };
  const config = { ...env, OMAT_RUNNER_IMAGES: '' };
  const first = await start(backend, config);
  await first.call('check', { image }, token, 403);
  await first.call('prepare', { image }, token, 403);
  assert.deepEqual(await first.admin('approve', { image }), { ready: true });
  await first.admin('approve', { image });
  await first.call('check', { image }, token);
  await first.call('check', { image: ref(3) }, token, 403);
  assert.equal(prepares, 0);
  await first.close();
  assert.equal(statSync(file).mode & 0o777, 0o600);
  const second = await start(backend, config);
  assert.deepEqual(await second.admin('list', {}), { images: [image], staticImages: [] });
  await second.call('prepare', { image }, token);
  assert.equal(prepares, 1);
  assert.deepEqual(await second.call('run', { image, input }, token), { result: true });
  await second.admin('revoke', { image });
  await second.admin('revoke', { image });
  await second.call('run', { image, input }, token, 403);
  await second.close();
  const third = await start(backend, config);
  await third.call('check', { image }, token, 403);
});

test('keeps concurrent changes, caps dynamic approvals and prevents hidden grants under static ones', async t => {
  const { start, directory, env } = fixture(t);
  const store = openApprovals(directory, new Set());
  try {
    for (let i = 3; i <= 256; i++) assert.ok(store.approve(ref(i)));
  } finally { store.close(); }
  const config = { ...env, OMAT_RUNNER_IMAGES: '' };
  const first = await start({}, config);
  await Promise.all([first.admin('approve', { image }), first.admin('approve', { image: fixed })]);
  await first.admin('approve', { image: ref(257) }, 409);
  await first.admin('approve', { image });
  assert.equal((await first.admin('list', {})).images.length, 256);
  await first.close();
  const second = await start();
  assert.equal((await second.admin('list', {})).images.length, 255);
  await second.admin('approve', { image: ref(257) });
  await second.close();
  const third = await start({}, config);
  await third.call('check', { image: fixed }, token, 403);
});

test('revocation cancels active preparation and invocation, including during immediate reapproval', async t => {
  const { start } = fixture(t);
  const busy = Promise.withResolvers();
  const pending = Promise.withResolvers();
  const signals = [];
  async function work(...args) {
    signals.push(args.at(-1));
    if (signals.length === 2) busy.resolve();
    await pending.promise;
    return Buffer.from('{"result":true}');
  }
  const { call, admin } = await start({ prepare: work, run: work });
  await admin('approve', { image });
  const jobs = [call('prepare', { image }, token, 403), call('run', { image, input }, token, 403)];
  await busy.promise;
  try {
    await admin('revoke', { image });
    await admin('approve', { image });
    assert.ok(signals.every(signal => signal.aborted));
  } finally { pending.resolve(); }
  for (const response of await Promise.all(jobs)) assert.deepEqual(response, { error: 'Request failed' });
  await call('check', { image }, token);
});

test('rejects stale results when a replacement runner revokes and reapproves during a job', async t => {
  const { start } = fixture(t);
  const first = await start({
    async run() {
      await second.admin('revoke', { image });
      await second.admin('approve', { image });
      return Buffer.from('{"result":true}');
    },
  });
  await first.admin('approve', { image });
  const second = await start();
  await first.call('run', { image, input }, token, 403);
  await first.call('check', { image }, token);
});
