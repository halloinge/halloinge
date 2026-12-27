const { test } = require('node:test');
const assert = require('node:assert/strict');
const { configuration } = require('./start.cjs');
const env = { HA_REMOTE_DEVICE_ID: 'a'.repeat(24), HA_REMOTE_TUNNEL_KEY: 'b'.repeat(64), HA_REMOTE_DOMAIN: 'ha.example.org', HA_REMOTE_SERVER: 'tunnel.example.org' };
test('client restricts the tunnel to one installation and verifies TLS', () => {
  const config = configuration(env);
  assert.equal(config.transport.tls.enable, true);
  assert.equal(config.transport.tls.serverName, env.HA_REMOTE_SERVER);
  assert.equal(config.proxies.length, 1);
  assert.deepEqual(config.proxies[0].customDomains, [`${env.HA_REMOTE_DEVICE_ID}.ha.example.org`]);
  assert.equal(config.proxies[0].localIP, '127.0.0.1');
  assert.equal(config.proxies[0].localPort, 8123);
  for (const override of [{ HA_REMOTE_TUNNEL_KEY: '' }, { HA_REMOTE_DEVICE_ID: '../other' }, { HA_REMOTE_SERVER_PORT: '0' }, { HA_REMOTE_LOCAL_HOST: 'http://evil/path' }]) assert.throws(() => configuration({ ...env, ...override }));
});
