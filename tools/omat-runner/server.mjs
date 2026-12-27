import { settings, createService } from './service.mjs';
import { dockerClient } from './docker.mjs';

const config = settings(process.env);
const client = dockerClient(config.socket, config.rootless);
const { backend } = client;
if (config.rootless) {
  try {
    await backend.check(AbortSignal.timeout(5500));
  } catch (error) {
    client.close();
    throw error;
  }
}
const server = createService(config, backend);
const reap = () => backend.reap().catch(() => console.error('Unable to check for expired jobs.'));
reap();
const timer = setInterval(reap, 30_000);
server.listen(config.port, config.host, () => console.log('Omat backend runner ready.'));

function stop() {
  clearInterval(timer);
  server.close(() => client.close());
  server.closeAllConnections();
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
