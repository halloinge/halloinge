import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { startTestRunner } from './local.mjs';

const imageId = process.env.OMAT_TEST_COUNTER_IMAGE;
test('counter example runs isolated with a fresh Docker container on each request', { skip: !imageId }, async t => {
  const image = 'ghcr.io/omat-example/backend@' + imageId;
  const token = randomBytes(32).toString('hex');
  const { OMAT_ROOTLESS_UID, OMAT_ROOTLESS_GID } = process.env;
  const workerEnv = OMAT_ROOTLESS_UID !== undefined || OMAT_ROOTLESS_GID !== undefined
    ? { OMAT_ROOTLESS_UID, OMAT_ROOTLESS_GID } : undefined;
  const runner = await startTestRunner({ socket: process.env.OMAT_DOCKER_SOCKET, imageId, image, token, workerEnv });
  t.after(() => runner.close());
  async function send(path, input, status = 200) {
    const response = await fetch(runner.url + '/v1/' + path, {
      method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ image, input }),
    });
    assert.equal(response.status, status);
    return response.json();
  }
  assert.deepEqual(await send('check'), { ready: true });
  assert.deepEqual(await send('prepare'), { ready: true });
  const result = await send('run', { surface: 'device', payload: { action: 'increment' }, state: null });
  assert.deepEqual(result, { result: { count: 1 }, state: { count: 1 } });
  assert.deepEqual(await send('run', { surface: 'companion', payload: { action: 'read' }, state: result.state }),
    { result: { count: 1 } });
  await send('run', { surface: 'device', payload: { action: 'reset' }, state: result.state }, 502);
  assert.deepEqual(await send('run', { surface: 'companion', payload: { action: 'reset' }, state: result.state }),
    { result: { count: 0 }, state: { count: 0 } });
});
