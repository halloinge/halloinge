import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const yaml = createRequire(new URL('../../../deviceapp/package.json', import.meta.url))('js-yaml');
const [project, work] = process.argv.slice(2);
const fromCompose = yaml.load(readFileSync(join(project, 'docker-compose.yml'), 'utf8'));
const kiosk = readFileSync(join(work, 'kiosk.ref'), 'utf8').trim();
assert.match(kiosk, /^registry2\.balena-cloud\.com\/v2\/[a-f0-9]{32}@sha256:[a-f0-9]{64}$/);
assert.equal(fromCompose.services['next-pwa'].environment.KIOSK_URL, 'http://127.0.0.1:3000/home-start');
const connect = fromCompose.services.connect;
const universal = connect?.environment.OMAT_UNIVERSAL === '1';
const host = connect && !universal ? connect.environment.OMAT_CONNECT_HOST : 'omat-lokal.local';
if (universal) {
  assert.deepEqual(connect.environment, { OMAT_UNIVERSAL: '1' });
  assert.equal(fromCompose.services['companion-api'].environment.OMAT_UNIVERSAL, '1');
  assert.ok(!JSON.stringify(fromCompose).includes('OMAT_CONNECT_TOKEN'));
} else if (connect) {
  assert.match(host, /^[a-f0-9]{24}\./);
  assert.deepEqual(Object.keys(connect.environment), ['OMAT_CONNECT_HOST']);
  assert.equal(fromCompose.services['companion-api'].environment.OMAT_CONNECT_HOST, host);
}
assert.equal(fromCompose.services['companion-api'].environment.BETTER_AUTH_URL, 'https://' + host);
assert.deepEqual(Object.keys(fromCompose.services).sort(), ['companion', 'companion-api', ...(connect ? ['connect'] : []), 'gateway', 'mongo', 'next-pwa', 'web']);

// v3 preload format. Local identifiers only. No account, device UUID or fleet token.
const named = group => Object.fromEntries(Object.keys(group).map(name => [name, group[name] || {}]));
const uuid = () => randomUUID().replaceAll('-', '');
const services = {};
let next = 73200;
for (const [name, { build, ...composition }] of Object.entries(fromCompose.services)) {
  const id = ++next;
  if (name === 'next-pwa') {
    // The pinned factory kiosk predates the Bluetooth startup fix in
    // deviceapp/electron/start-electron.sh. bluetoothctl's internal timeout
    // never starts while it is waiting for BlueZ. Apply the same one-line
    // fix in the container's writable layer, leaving the base intact.
    composition.command = ['/bin/bash', '-ec', [
      'if grep -qF "bluetoothctl --timeout 3 show" /app/start-electron.sh; then',
      '  sed -i "s/bluetoothctl --timeout 3 show/timeout 3 bluetoothctl show/" /app/start-electron.sh',
      'fi',
      'exec /app/balena/start.sh',
    ].join('\n')];
  }
  // Supervisor v18 normalizes only top-level compose keys. Its nested health
  // object reads startPeriod. Allow slow USB initialization on a cold boot.
  if (composition.healthcheck) {
    const { start_period, ...probe } = composition.healthcheck;
    assert.ok(start_period, 'Missing startup grace period for ' + name);
    composition.healthcheck = { ...probe, startPeriod: '300s', timeout: '15s' };
  }
  services[name] = {
    id, image_id: id, image: name === 'next-pwa' ? kiosk : 'omat7320-' + name + ':latest',
    composition, labels: composition.labels || {}, environment: composition.environment || {},
  };
}
const release = { id: 73201, services, networks: named(fromCompose.networks), volumes: named(fromCompose.volumes) };
const app = { id: 7320, class: 'fleet', is_host: false, name: universal ? 'inge-universal' : connect ? 'omat-connect' : 'omat-lokal', releases: { [uuid()]: release } };
writeFileSync(join(work, 'apps.json'), JSON.stringify({ apps: { [uuid()]: app }, config: {}, pinDevice: false }, null, 2));
