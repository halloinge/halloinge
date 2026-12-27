import { once } from 'node:events';
import assert from 'node:assert/strict';
import { dockerClient, dockerBackend } from '../docker.mjs';
import { createService, settings } from '../service.mjs';

// Never packaged in the runner image. Exercise the real sandbox locally without
// a public pull or uploading test images to GHCR.
export async function startTestRunner({ socket, token, imageId, image, workerEnv }) {
  assert.match(imageId, /^sha256:[a-f0-9]{64}$/);
  const config = settings({
    ...workerEnv, OMAT_RUNNER_TOKEN: token, OMAT_RUNNER_IMAGES: image,
    OMAT_DOCKER_SOCKET: workerEnv ? '/run/omat/docker.sock' : socket,
  });
  // Outside Compose the same socket lives in the worker's runtime directory.
  if (config.rootless) assert.equal(socket, '/run/user/' + config.rootless.uid + '/docker.sock');
  const client = dockerClient(socket, config.rootless);
  const backend = dockerBackend((args, options) => {
    if (args[0] === 'pull') throw new Error('Unexpected image pull');
    if (args[0] === 'image' && args[1] === 'inspect') {
      assert.equal(args.at(-1), image);
      return client.invoke([...args.slice(0, -1), imageId], options);
    }
    return client.invoke(args, options);
  }, config.rootless);
  const server = createService(config, backend);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    async close() {
      server.close();
      await once(server, 'close');
      client.close();
    },
  };
}
