import { dockerClient } from './docker.mjs';
import { settings } from './service.mjs';

// Check the worker from the same unprivileged account used to start jobs.
// No image is downloaded or run, even on a brand new empty installation.
const config = settings(process.env);
const signal = AbortSignal.timeout(5500);
const client = dockerClient(config.socket, config.rootless);
try {
  await client.backend.check(signal);
  const response = await fetch(`http://127.0.0.1:${config.port}/v1/approvals/list`, {
    method: 'POST', redirect: 'error', signal,
    headers: { authorization: 'Bearer ' + config.adminToken, 'content-type': 'application/json' },
    body: '{}',
  });
  if (!response.ok) throw new Error('Runner approval service unavailable');
  await response.body?.cancel();
} finally {
  client.close();
}
