import { test } from 'node:test';
import { once } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { settings, validImage, createService, decodeResult } from '../service.mjs';
import { assertRootlessSocket, dockerBackend, dockerClient } from '../docker.mjs';

const imageId = 'sha256:' + 'f'.repeat(64);
const image = 'ghcr.io/omat-example/backend@' + imageId;
const token = randomBytes(32).toString('hex');
const env = { OMAT_DOCKER_SOCKET: '/unused.sock', OMAT_RUNNER_TOKEN: token, OMAT_RUNNER_IMAGES: image };
const input = { surface: 'device', payload: { action: 'read' }, state: null };
const descriptor = { Id: imageId, Config: {}, Os: 'linux' };
const info = '["name=seccomp,profile=builtin"]|systemd|2|true|true|true|true|linux';
const rootless = { uid: 1003, gid: 1004 };
const rootlessInfo = info.replace('[', '["name=rootless",') + '|' + randomUUID();
const buffer = value => Buffer.from(JSON.stringify(value));

test('allows only exact pinned GHCR names and valid service settings', () => {
  assert.ok(settings(env).images.has(image));
  for (const bad of [imageId, 'ghcr.io/test', image + '\n', image + ' ', image + '@other', image.slice(0, -1),
    image.replace('ghcr.io', 'elsewhere'), image.replace('backend', '../backend'), image.replace('backend', 'backend:latest')]) {
    assert.equal(validImage(bad), false);
    if (bad.trim() !== image) assert.throws(() => settings({ ...env, OMAT_RUNNER_IMAGES: bad }));
  }
  for (const change of [{ OMAT_RUNNER_TOKEN: '' }, { OMAT_RUNNER_IMAGES: '' }, { OMAT_DOCKER_SOCKET: 'tcp://x' }]) {
    assert.throws(() => settings({ ...env, ...change }));
  }
});

test('rootless IDs must be a complete positive decimal pair on the dedicated socket', () => {
  const vars = { ...env, OMAT_DOCKER_SOCKET: '/run/omat/docker.sock', OMAT_ROOTLESS_UID: '1003', OMAT_ROOTLESS_GID: '1004' };
  assert.equal(settings(env).rootless, undefined);
  assert.deepEqual(settings(vars).rootless, rootless);
  assert.throws(() => settings({ ...vars, OMAT_DOCKER_SOCKET: '/var/run/docker.sock' }), /OMAT_DOCKER_SOCKET/);
  for (const key of ['OMAT_ROOTLESS_UID', 'OMAT_ROOTLESS_GID']) {
    const partial = { ...vars };
    delete partial[key];
    assert.throws(() => settings(partial), new RegExp(key));
    for (const value of ['', '0', '-1', '+1', '001', '10 ', '1.0', '1e3', '0x10', '4294967295', '99999999999']) {
      assert.throws(() => settings({ ...vars, [key]: value }), new RegExp(key));
    }
  }
});

test('rootless Docker only accepts a socket matching the configured user and group with no world access', async t => {
  const stat = { ...rootless, mode: 0o140660, isSocket: () => true };
  assertRootlessSocket(stat, rootless);
  assertRootlessSocket({ ...stat, mode: 0o141660 }, rootless);
  for (const patch of [{ uid: 0 }, { uid: 1001 }, { gid: 0 }, { gid: 1001 },
    { isSocket: () => false }, { mode: 0o140664 }, { mode: 0o140662 }, { mode: 0o140661 },
    { mode: 0o140600 }, { mode: 0o140770 }, { mode: 0o141666 },
    { mode: 0o142660 }, { mode: 0o144660 }]) {
    assert.throws(() => assertRootlessSocket({ ...stat, ...patch }, rootless), /rootless Docker socket/);
  }
  // No Docker binary or daemon is needed. A real regular file fails before spawn.
  const client = dockerClient(import.meta.filename, rootless);
  t.after(client.close);
  await assert.rejects(client.backend.check(AbortSignal.timeout(1000)), /rootless Docker socket/);
});

test('rootless checks reject unsuitable workers before inspect, pull, run or cleanup', async () => {
  const invalidWorkers = [
    rootlessInfo.replace('name=rootless', 'name=rootless-other'), rootlessInfo.replace('systemd', 'cgroupfs'),
    rootlessInfo.replace('builtin', 'unconfined'), rootlessInfo.replace('|2|', '|1|'),
    rootlessInfo.replace(/[^|]+$/, ''), rootlessInfo.replace('linux', 'windows'),
    ...[0, 1, 2, 3].map(index => {
      const fields = rootlessInfo.split('|');
      fields[index + 3] = 'false';
      return fields.join('|');
    }),
  ];
  for (const invalid of invalidWorkers) {
    const calls = [];
    const runner = dockerBackend(async args => {
      calls.push(args[0]);
      return invalid;
    }, rootless);
    const signal = AbortSignal.timeout(1000);
    await assert.rejects(runner.check(signal));
    await assert.rejects(runner.prepare(image, signal));
    await assert.rejects(runner.run(image, input, signal));
    await assert.rejects(runner.reap());
    assert.deepEqual(calls, ['info', 'info', 'info', 'info']);
  }
  await dockerBackend(async () => info.replace('systemd', 'cgroupfs')).check(AbortSignal.timeout(1000));
});

test('rootless worker identity stays pinned across jobs, failed commands and cleanup', async () => {
  const expired = 'omat-job-' + (Date.now() - 60000) + '-' + randomUUID();
  const signal = AbortSignal.timeout(1000);
  const prepare = runner => runner.prepare(image, signal);
  const run = runner => runner.run(image, input, signal);
  const reap = runner => runner.reap();
  for (const [changeAfter, operation, expected, rejection] of [
    ['missing', prepare, ['inspect'], /identity changed/],
    ['inspect', run, ['inspect'], /identity changed/],
    ['run', run, ['inspect', 'run'], /Job failed/],
    ['ls', reap, ['ls'], /identity changed/],
    ['never', null, ['inspect', 'inspect', 'run', 'ls', 'rm']],
  ]) {
    const calls = [];
    let current = rootlessInfo;
    const runner = dockerBackend(async args => {
      const action = ['container', 'image'].includes(args[0]) ? args[1] : args[0];
      if (action === 'info') {
        assert.ok(args[2].includes('{{.ID}}'));
        return current;
      }
      calls.push(action);
      if (action === changeAfter || changeAfter === 'missing') current = rootlessInfo.replace(/[^|]+$/, randomUUID());
      if (changeAfter === 'missing') throw new Error('Missing image');
      if (action === 'inspect') return buffer(descriptor);
      if (action === 'run' && changeAfter === 'run') throw new Error('Job failed');
      if (action === 'ls') return expired;
    }, rootless);
    await runner.check(signal);
    if (operation) {
      await assert.rejects(operation(runner), rejection);
      await assert.rejects(runner.reap(), /identity changed/);
    } else {
      await prepare(runner);
      await run(runner);
      await reap(runner);
    }
    assert.deepEqual(calls, expected, changeAfter);
  }
});

test('rejects invalid responses and oversized fields before returning data to the API', () => {
  for (const invalid of [{}, { state: null }, { result: true, extra: true }, { result: { '$where': true } },
    { result: '€'.repeat(6000) }, { result: null, state: 'x'.repeat(16384) }]) {
    assert.throws(() => decodeResult(buffer(invalid)));
  }
  assert.throws(() => decodeResult(Buffer.from('{"result":1e9999}')));
  assert.throws(() => decodeResult(Buffer.from('{"result":true}\nextra')));
  assert.deepEqual(decodeResult(buffer({ result: null, state: false })), { result: null, state: false });
});

test('preparation alone can fetch the exact image and an invocation has no caller-supplied flags', async () => {
  const calls = [];
  let available = false;
  const runner = dockerBackend(async (args, options) => {
    calls.push({ args, options });
    if (args[0] === 'info') return info;
    if (args[0] === 'pull') { available = true; return; }
    if (!available) throw new Error('not found');
    return buffer(descriptor);
  });
  const signal = AbortSignal.timeout(1000);
  await assert.rejects(runner.run(image, input, signal));
  assert.equal(available, false);
  await runner.prepare(image, signal);
  assert.deepEqual(calls.find(c => c.args[0] === 'pull').args, ['pull', '--quiet', image]);
  await runner.run(image, input, signal);
  const { args, options } = calls.at(-1);
  assert.equal(args[0], 'run');
  assert.equal(args.at(-1), imageId);
  assert.deepEqual(JSON.parse(options.input), input);
  assert.equal(options.limit, 33 * 1024);
  for (const flag of ['--rm', '--pull=never', '--network=none', '--user=65532:65532', '--read-only',
    '--cap-drop=ALL', '--security-opt=no-new-privileges', '--pids-limit=32', '--cpus=0.5', '--memory=128m',
    '--no-healthcheck', '--log-driver=none']) assert.ok(args.includes(flag));
  assert.ok(!args.some(arg => /^--(mount|volume|env|privileged|publish|device)/.test(arg)));
});

test('fails closed without kernel limits, with implicit volumes or with invalid image data', async () => {
  for (const invalid of ['[]|systemd|2|true|true|true|true|linux', info.replace('systemd', 'none'), info.replace('true', 'false'),
    { ...descriptor, Config: { Volumes: { '/shared': {} } } }, { ...descriptor, Id: 'tag' }]) {
    let started = false;
    const runner = dockerBackend(async args => {
      if (args[0] === 'info') return typeof invalid === 'string' ? invalid : info;
      if (args[0] === 'run') started = true;
      return buffer(invalid);
    });
    await assert.rejects(runner.run(image, input, AbortSignal.timeout(1000)));
    assert.equal(started, false);
  }
});

test('removes its own failed job and reaps only expired jobs matching the dedicated label and name', async () => {
  const old = 'omat-job-' + (Date.now() - 60000) + '-' + randomUUID();
  const recent = 'omat-job-' + Date.now() + '-' + randomUUID();
  const calls = [];
  const runner = dockerBackend(async args => {
    calls.push(args);
    if (args[0] === 'info') return info;
    if (args[0] === 'image') return buffer(descriptor);
    if (args[0] === 'run') throw new Error('timeout');
    if (args[1] === 'ls') return [old, recent, 'foreign', '--help'].join('\n');
  });
  await assert.rejects(runner.run(image, input, AbortSignal.timeout(1000)));
  const job = calls.find(args => args[0] === 'run')[2];
  assert.deepEqual(calls.at(-1), ['container', 'rm', '--force', job]);
  await runner.reap();
  assert.ok(calls.at(-2).includes('label=io.omat.job=1'));
  assert.deepEqual(calls.at(-1), ['container', 'rm', '--force', old]);
});

async function httpFixture(t, backend) {
  const server = createService(settings(env), backend);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return (data, path = 'run', key = token) => fetch('http://127.0.0.1:' + server.address().port + '/v1/' + path, {
    method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
    body: JSON.stringify(data),
  });
}

test('protects all HTTP paths, never pulls during a check and rejects extra fields', async t => {
  const events = [];
  const send = await httpFixture(t, {
    prepare: async ref => { events.push(ref); },
    run: async (_ref, value) => { events.push(value); return buffer({ result: true }); },
  });
  for (const path of ['check', 'prepare', 'run']) {
    assert.equal((await send({ image }, path, 'wrong')).status, 401);
    assert.equal((await send({ image: image.replace('backend', 'unknown'), ...(path === 'run' ? { input } : {}) }, path)).status, 403);
  }
  for (const body of [{ image, input, imageId }, { image, input: { ...input, secret: 'token' } },
    { image, input: { ...input, surface: 'operator' } }, { image, input: { ...input, state: 'x'.repeat(18000) } }]) {
    assert.equal((await send(body)).status, 400);
  }
  assert.equal((await send({ image, input: 'x'.repeat(52000) })).status, 413);
  assert.deepEqual(await (await send({ image }, 'check')).json(), { ready: true });
  assert.deepEqual(events, []);
  assert.equal((await send({ image }, 'prepare')).status, 200);
  assert.deepEqual(await (await send({ image, input })).json(), { result: true });
  assert.deepEqual(events, [image, input]);
});

test('limits concurrent requests, suppresses backend error details and frees slots after failure', async t => {
  const busy = Promise.withResolvers();
  const release = Promise.withResolvers();
  let calls = 0;
  const send = await httpFixture(t, {
    run: async () => {
      if (++calls === 2) busy.resolve();
      await release.promise;
      throw new Error('internal message');
    },
  });
  const pending = [send({ image, input }), send({ image, input })];
  await busy.promise;
  assert.equal((await send({ image, input })).status, 429);
  release.resolve();
  for (const response of await Promise.all(pending)) {
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: 'Request failed' });
  }
  assert.equal((await send({ image, input })).status, 502);
});
