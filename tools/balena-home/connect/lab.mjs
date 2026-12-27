// Reuse both production Compose definitions, with no public ports or external ACME.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(new URL('../../../deviceapp/package.json', import.meta.url));
const yaml = require('js-yaml');
const [work, pebble] = process.argv.slice(2);
const home = join(work, 'stack');
const read = file => readFileSync(file, 'utf8');
const host = read(join(work, 'host')).trim();
const portal = process.env.OMAT_TEST_WEB === '1';
const base = portal ? 'connect.halloinge.com' : 'connect.omat.test';
const universal = process.env.OMAT_TEST_UNIVERSAL === '1';
assert.ok(host.endsWith('.' + base));
const browser = read(join(home, 'gateway/index.html')) + read(join(home, 'gateway/omat-setup.js'));
for (const value of universal ? ['OMAT_CONNECT_TOKEN',host] : ['Zertifikatsvertrauenseinstellungen', '/omat.crt', 'OMAT_CONNECT_TOKEN', 'im selben WLAN']) {
  assert.ok(!browser.includes(value), 'Unexpected local-only browser content: ' + value);
}
const stack = yaml.load(read(join(home, 'docker-compose.yml')));
const relay = yaml.load(read(join(here, 'compose.yml')));
const config = JSON.parse(read(join(work, 'pebble-config.json')));
config.pebble.tlsPort = 443;
writeFileSync(join(work, 'lab.json'), JSON.stringify(config));
const gatewayFile = universal ? 'Connect' : 'Caddyfile';
for (const [file, name] of [[join(here, 'Issuer.Caddyfile'), 'issuer'], [join(home, 'gateway', gatewayFile), 'device']]) {
  const caddy = read(file).replace('dir https://acme-v02.api.letsencrypt.org/directory',
    'dir https://pebble:14000/dir\n      trusted_roots /lab.pem');
  assert.ok(caddy.includes('https://pebble:14000/dir') && caddy.includes('disable_http_challenge'));
  assert.ok(!caddy.includes('letsencrypt.org'));
  writeFileSync(join(work, name + '.caddy'), caddy);
}
const { services } = stack;
delete stack.version;
delete services['next-pwa'];
for (const svc of Object.values(services)) {
  if (typeof svc.build === 'string') svc.build = join(home, svc.build);
  else svc.build.context = join(home, svc.build.context);
}
delete services.gateway.network_mode;
services.connect.network_mode = 'service:gateway';
services.connect.environment.SSL_CERT_FILE = '/root.pem';
services.connect.volumes = ['connect-status:/run/connect', './root.pem:/root.pem:ro',
  './keys/' + host + ':/var/lib/omat-connect:ro'];
if (universal) {
  services.connect.environment.OMAT_CONNECT_HOST = host;
  services.connect.volumes[2] = './keys/device:/var/lib/omat-connect:ro';
  const api = services['companion-api'];
  api.volumes = api.volumes.filter(v => !v.startsWith('connect-key:'));
  api.volumes.push('./keys/device:/var/lib/omat-connect', './root.pem:/root.pem:ro');
  api.environment.NODE_EXTRA_CA_CERTS = '/root.pem';
}
services.gateway.volumes.push('./device.caddy:/etc/caddy/' + gatewayFile + ':ro', './authority.pem:/lab.pem:ro');
Object.assign(services, relay.services);
Object.assign(stack.volumes, relay.volumes);
services.relay.build.context = here;
services.relay.environment.OMAT_CONNECT_DOMAIN = base;
services.relay.volumes = ['enrollments:/var/lib/omat-relay', './keys/registrations:/registrations:ro', './authority.pem:/lab.pem:ro'];
services.relay.networks = { default: { aliases: [base, host, 'unknown.' + base] } };
delete services.relay.ports;
if (process.env.OMAT_TEST_TRAEFIK === '1') {
  // Exercise the production TCP rules without giving the lab a Docker socket.
  const overlay = yaml.load(read(join(here, 'compose.halloinge.yml')).replace('!reset []', '[]'));
  const { labels, networks, environment } = overlay.services.relay;
  const rule = name => {
    const value = labels['traefik.tcp.routers.' + name + '.rule'];
    return portal ? value : value.replaceAll('halloinge.com', 'omat.test').replaceAll('halloinge[.]com', 'omat[.]test');
  };
  const route = { entryPoints: ['websecure'], service: 'relay' };
  writeFileSync(join(work, 'routes.yml'), yaml.dump({ tcp: {
    routers: {
      connect: { ...route, rule: rule('omat-connect'), tls: { passthrough: true } },
      peer: { ...route, rule: rule('omat-peer'), priority: 1 },
    },
    services: { relay: { loadBalancer: { servers: [{ address: 'relay:443' }] } } },
  } }));
  services.edge = {
    image: 'traefik:v3.8.3',
    command: ['--entrypoints.websecure.address=:443', '--providers.file.filename=/routes.yml'],
    networks: services.relay.networks, volumes: ['./routes.yml:/routes.yml:ro'],
  };
  services.relay.networks = { default: networks.default };
  Object.assign(services.relay.environment, environment);
  services.gateway.depends_on.push('edge');
}
services.issuer.environment.OMAT_CONNECT_DOMAIN = base;
services.issuer.volumes = ['./issuer.caddy:/etc/caddy/Caddyfile:ro', './authority.pem:/lab.pem:ro', 'issuer-certs:/data'];
services.pebble = {
  image: pebble, command: ['-config', '/lab.json'],
  volumes: ['./lab.json:/lab.json:ro'],
  environment: { PEBBLE_VA_NOSLEEP: '1', PEBBLE_WFE_NONCEREJECT: '0' },
};
if (portal) {
  // Official names resolve exclusively inside this isolated Compose network.
  // Exercise the real compiled client, CSP and TLS with the lab CA.
  const web = join(here, '../../companion-web');
  const caddy = read(join(web, 'Caddyfile')).replace('auto_https off', 'auto_https disable_redirects')
    .replace(':8080 {', `https://web.halloinge.com {
    tls {
      issuer acme {
        dir https://pebble:14000/dir
        trusted_roots /lab.pem
        disable_http_challenge
      }
    }`);
  writeFileSync(join(work, 'portal.caddy'), caddy);
  services.portal = {
    image: 'caddy:2.11.9-alpine',
    volumes: ['./portal.caddy:/etc/caddy/Caddyfile:ro', './authority.pem:/lab.pem:ro', web + '/dist:/srv/portal:ro'],
    networks: { default: { aliases: ['web.halloinge.com'] } },
  };
}
for (const name of ['default', 'database']) stack.networks[name] = { internal: true };
for (const service of Object.values(services)) {
  assert.ok(!service.privileged && !service.ports && service.network_mode !== 'host');
  service.restart = 'no';
}
writeFileSync(join(work, 'lab.yml'), yaml.dump(stack, { noRefs: true }));
require('esbuild').buildSync({
  entryPoints: [require.resolve('@zxing/library', { paths: ['./companion/packages/web'] })],
  bundle: true, globalName: 'ZXing', minify: true, outfile: join(work, 'reader.js'),
});
