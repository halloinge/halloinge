const { writeFileSync, unlinkSync } = require('node:fs');
const { spawn } = require('node:child_process');

function configuration(env) {
  const deviceId = env.HA_REMOTE_DEVICE_ID || '';
  const token = env.HA_REMOTE_TUNNEL_KEY || '';
  const domain = env.HA_REMOTE_DOMAIN || '';
  const server = env.HA_REMOTE_SERVER || '';
  if (!/^[a-f0-9]{24}$/.test(deviceId) || !/^[a-f0-9]{64}$/.test(token) ||
      !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(domain) || !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(server)) {
    throw Error('HA_REMOTE_DEVICE_ID, HA_REMOTE_TUNNEL_KEY, HA_REMOTE_DOMAIN and HA_REMOTE_SERVER are required');
  }
  const port = Number(env.HA_REMOTE_SERVER_PORT || 7000);
  const localPort = Number(env.HA_REMOTE_LOCAL_PORT || 8123);
  if (![port, localPort].every(value => Number.isInteger(value) && value > 0 && value <= 65535)) throw Error('Invalid tunnel port');
  // Only deployment configuration selects the fixed target. The browser cannot supply a LAN URL.
  const localIP = env.HA_REMOTE_LOCAL_HOST || '127.0.0.1';
  if (!/^[a-zA-Z0-9.:-]+$/.test(localIP)) throw Error('Invalid HA_REMOTE_LOCAL_HOST');
  return {
    serverAddr: server, serverPort: port, user: deviceId, metadatas: { token },
    loginFailExit: false,
    transport: { protocol: 'tcp', tls: { enable: true, serverName: server, trustedCaFile: '/etc/ssl/certs/ca-certificates.crt' } },
    proxies: [{ name: 'home-assistant', type: 'http', localIP, localPort, customDomains: [`${deviceId}.${domain}`] }],
    log: { level: 'warn', disablePrintColor: true },
  };
}
if (require.main === module) {
  const path = '/tmp/omat-frpc.json';
  try {
    writeFileSync(path, JSON.stringify(configuration(process.env)), { mode: 0o600 });
    const child = spawn('frpc', ['-c', path], { stdio: 'inherit' });
    for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => child.kill(signal));
    child.on('error', () => { try { unlinkSync(path); } catch { /* The temporary config may already have been removed. */ } process.exit(1); });
    child.on('exit', code => { try { unlinkSync(path); } catch { /* The temporary config may already have been removed. */ } process.exit(code ?? 1); });
  } catch (error) { console.error(error.message); process.exit(1); }
}
module.exports = { configuration };
