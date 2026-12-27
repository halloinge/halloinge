import { cpSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isIPv4 } from 'node:net';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const { values: { host: suppliedHost, output, yolo, tailscale, local: localOnly, connect, universal, desktop } } = parseArgs({ options: {
  desktop: { type: 'boolean' },
  universal: { type: 'boolean' },
  local: { type: 'boolean' },
  connect: { type: 'boolean' },
  tailscale: { type: 'boolean' }, host: { type: 'string' }, output: { type: 'string' }, yolo: { type: 'boolean' },
} });
if (desktop && (!universal || yolo)) throw Error('Use --desktop with --universal and without --yolo.');
const kioskOrigin = desktop ? 'http://127.0.0.1:3220' : 'http://127.0.0.1:3000';
if (universal && (connect || localOnly || suppliedHost)) throw Error('Universal images choose the server on the device.');
const local = localOnly || connect || universal;
if (local && tailscale || localOnly && connect) throw new Error('Choose one of --local, --connect or --tailscale.');
if (connect && (!suppliedHost || !/^[a-f0-9]{24}\.(?:[a-z0-9-]+\.)+[a-z]{2,63}$/.test(suppliedHost)
    || /\.(local|internal|localhost)$/.test(suppliedHost))) {
  throw new Error('Use --connect --host <name emitted by connect/provision.mjs>');
}
const host = suppliedHost || (local ? 'omat-lokal.local' : undefined);
const privateIP = isIPv4(host || '') && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
const domain = host && host.length <= 253 && /\.[a-z][a-z0-9-]*$/.test(host)
  && host.split('.').every(part => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(part));
if (!output || (!domain && !privateIP) || (tailscale && !/^[^.]+\.[^.]+\.ts\.net$/.test(host))) {
  throw new Error('Usage: node tools/balena-home/prepare.mjs --output <new directory> [--local] [--host omat.local] [--yolo] [--tailscale]');
}
const deviceRequire = createRequire(join(root, 'deviceapp/package.json'));
const QR = deviceRequire('qrcode');
const yaml = deviceRequire('js-yaml');
const dest = resolve(output);
mkdirSync(dest, { mode: 0o700 }); // Refuse existing directories, even if they look empty.
function copy(from, to, entries) {
  for (const entry of entries) {
    cpSync(join(root, from, entry), join(dest, to, entry), {
      recursive: true,
      filter(path) {
        const name = basename(path);
        if (path === dest || name.startsWith('.') || lstatSync(path).isSymbolicLink()) return false;
        if (/^(node_modules|coverage|dist|yolo-env|__pycache__|test-results|token(\.management)?\.txt)$/.test(name)) return false;
        return !/(firebase-adminsdk|\.test\.(py|cjs)$|\.env(\.|$)|\.(pt|pyc|pem|key|p12|pfx|log)$)/i.test(name);
      },
    });
  }
}
function select(dir, pattern) {
  return readdirSync(join(root, dir)).filter(name => pattern.test(name));
}
function template(file) {
  return readFileSync(join(here, file), 'utf8').replaceAll('HOME_HOST', host);
}
function write(file, value) {
  writeFileSync(join(dest, file), value);
}

// Stage only the Docker inputs. A Balena upload must never include a developer's
// local credentials, git metadata, mobile projects or unrelated workspace files.
const kiosk = 'deviceapp/electron';
copy(kiosk, kiosk, ['Dockerfile', 'package.json', 'package-lock.json', 'balena', 'recovery', 'debug',
  'controlCommands.json', 'whatsapp.css', 'pulse-system.pa', 'start-electron.sh', ...select(kiosk, /\.cjs$/)]);
copy('deviceapp', 'device/deviceapp', ['Dockerfile.dokploy', 'package.json', 'package-lock.json', 'index.html',
  'tsconfig.json', 'tsconfig.server.json', 'vite.config.mts', 'captionModel.mts', 'public', 'server', 'src',
  'electron/controlCommands.json', 'electron/homeAssistantClient.cjs', 'electron/homeAssistantClient.d.cts']);
copy('companion', 'companion', ['package.json', 'yarn.lock', 'eslint.config.mjs']);
for (const name of ['api', 'web', 'helpers']) {
  const pkg = 'companion/packages/' + name;
  copy(pkg, pkg, ['src', 'tsconfig.json', 'package.json']);
}
const api = 'companion/packages/api';
copy(api, api, ['Dockerfile', ...select(api + '/scripts', /\.mjs$/).map(file => 'scripts/' + file)]);
const web = 'companion/packages/web';
copy(web, web, ['Dockerfile', 'index.html', 'tsconfig.node.json', 'vite.config.ts', 'captionModel.ts', 'public',
  'releaseEnvironment.ts', 'release-target.ts', 'intakeTemplatePlugin.ts']);
copy('companion/packages/helpers', 'companion/packages/helpers', ['rollup.config.mjs']);
copy('tools/balena-home', '', ['mongo', 'gateway']);
write(web + '/nginx.home.conf', template('nginx.home.conf'));
write('companion/home-start.mjs', template('home-start.mjs'));
write(api + '/Dockerfile', readFileSync(join(dest, api, 'Dockerfile'), 'utf8') + `
WORKDIR /app/packages/api
COPY home-start.mjs ./
ENV TS_NODE_SKIP_IGNORE=true TS_NODE_TRANSPILE_ONLY=1
CMD ["node", "--loader", "ts-node/esm", "--experimental-specifier-resolution=node", "home-start.mjs"]
`);
write('gateway/companion.caddy', template((tailscale ? 'tailscale' : 'gateway') + '/companion.caddy'));
const qr = await QR.toString('https://' + host + '/', { type: 'svg', margin: 4 });
const instructions = tailscale
  ? 'Verbinde dein Handy mit dem privaten Tailscale-Netz und öffne dann den QR-Code.'
  : 'Öffne den QR-Code mit einem Handy im selben Netzwerk. Das Handy muss dem Zertifikat dieses Geräts vertrauen.';
write('gateway/index.html', template('gateway/index.html').replace('HOME_QR', qr).replace('PHONE_INSTRUCTIONS', instructions));
if (local) {
  write('companion/local-setup.mjs', template('local/local-setup.mjs'));
  write(api + '/Dockerfile', readFileSync(join(dest, api, 'Dockerfile'), 'utf8') +
    '\nCOPY local-setup.mjs ./\n');
  write('gateway/Caddyfile', template(connect ? 'connect/Device.Caddyfile' : 'local/Caddyfile'));
  const { buildWizard } = await import('./local/bundle.mjs');
  const { index, script } = buildWizard({ universal, connect });
  write('gateway/index.html', index);
  write('gateway/omat-setup.js', script);
  write('gateway/omat-setup.css', template('local/omat-setup.css'));
  write('gateway/Dockerfile', 'FROM caddy:2.11.9-alpine\nCOPY Caddyfile /etc/caddy/Caddyfile\nCOPY index.html omat-setup.css omat-setup.js /srv/\n');
}

const base = yaml.load(readFileSync(join(root, 'docker-compose.yml'), 'utf8'));
const home = yaml.load(template('services.yml'));
const services = home.services;
const electron = base.services['next-pwa'];
if (electron.build !== './deviceapp/electron' || !electron.volumes.includes('settings:/data')) {
  throw new Error('Review the changed Balena kiosk build and volumes before staging.');
}
electron.environment.KIOSK_URL = 'http://127.0.0.1:3000/home-start';
if (connect || universal) {
  copy('tools/balena-home/connect', 'connect', ['Dockerfile', 'requirements.txt', 'session.py', 'agent.py']);
  home.volumes['connect-status'] = {};
  home.volumes['connect-key'] = {};
  services['companion-api'].volumes.push('connect-status:/run/connect:ro');
  services['companion-api'].environment.OMAT_CONNECT_HOST = host;
  services.connect = {
    build: './connect', restart: 'always', network_mode: 'host', depends_on: ['gateway'],
    environment: { OMAT_CONNECT_HOST: host },
    volumes: ['connect-status:/run/connect', 'connect-key:/var/lib/omat-connect:ro'],
  };
  if (universal) {
    const apiService = services['companion-api'];
    delete apiService.environment.OMAT_CONNECT_HOST;
    apiService.environment.OMAT_UNIVERSAL = '1';
    apiService.volumes.push('connect-key:/var/lib/omat-connect');
    apiService.command = ['sh', 'api.sh'];
    services.connect.environment = { OMAT_UNIVERSAL: '1' };
    services.connect.command = ['python', 'universal.py'];
    services.gateway.command = ['sh', '/etc/caddy/gateway.sh'];
    write('connect/universal.py', template('connect/universal.py'));
    write('connect/Dockerfile', template('connect/Dockerfile') + '\nCOPY universal.py ./\n');
    write('companion/connection.mjs', template('local/connection.mjs'));
    write('companion/api.sh', template('local/api.sh'));
    write(api + '/Dockerfile', readFileSync(join(dest, api, 'Dockerfile'), 'utf8') +
      '\nCOPY connection.mjs api.sh ./\n');
    const lan = template('local/Caddyfile');
    write('gateway/Local', lan);
    write('gateway/Pending', lan.slice(0, lan.indexOf('# Only the public')) + lan.slice(lan.indexOf('http://127.0.0.1:3000')));
    write('gateway/Connect', readFileSync(join(here, 'connect/Device.Caddyfile'), 'utf8').replaceAll('HOME_HOST', '{$DEVICE_HOST}'));
    write('gateway/gateway.sh', template('local/gateway.sh'));
    write('gateway/Dockerfile', readFileSync(join(dest, 'gateway/Dockerfile'), 'utf8') +
      'COPY Local Pending Connect gateway.sh /etc/caddy/\nCMD ["sh", "/etc/caddy/gateway.sh"]\n');
  }
}
if (yolo) {
  copy('yolo', 'pose/yolo', ['Dockerfile.dokploy', 'requirements.txt', ...select('yolo', /\.py$/)]);
  services.web.environment.YOLO_URL = services['companion-api'].environment.YOLO_URL = 'http://yolo:8000';
  services.yolo = { build: { context: './pose', dockerfile: 'yolo/Dockerfile.dokploy' }, restart: 'always' };
}
if (tailscale) {
  copy('tools/balena-home/tailscale', 'tailscale', ['Dockerfile', 'serve.json']);
  home.volumes.tailscale = {};
  services.tailscale = {
    build: './tailscale', restart: 'always', network_mode: 'host', depends_on: ['gateway'],
    volumes: ['tailscale:/var/lib/tailscale'],
    environment: {
      TS_HOSTNAME: host.split('.')[0], TS_STATE_DIR: '/var/lib/tailscale', TS_USERSPACE: 'true',
      TS_AUTH_ONCE: 'true', TS_SERVE_CONFIG: '/etc/omat/serve.json', TS_ACCEPT_DNS: 'false',
    },
  };
}
if (desktop) {
  // Docker Desktop publishes only the browser kiosk on the host's loopback.
  // The agent shares Caddy's isolated network namespace. Its only forwarding
  // target is the unmodified HTTPS listener at 127.0.0.1:8443 inside it.
  for (const name of ['Pending', 'Local', 'Connect']) {
    const file = 'gateway/' + name;
    const original = readFileSync(join(dest, file), 'utf8');
    const listener = 'http://127.0.0.1:3000 {\n  bind 127.0.0.1';
    if (!original.includes(listener)) throw Error('Unexpected kiosk listener in ' + name);
    write(file, original.replace(listener, kioskOrigin + ' {\n  bind 0.0.0.0')
      .replace('ask http://127.0.0.1:3000/', 'ask ' + kioskOrigin + '/'));
  }
  // Only runtime Compose expands .env. Do not copy any build host values into images.
  for (const name of [
    'OPENAI_API_KEY', 'OPENWEATHERMAP_API_KEY', 'YOUTUBE_API_KEY', 'ELEVENLABS_API_KEY',
    'SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET', 'SPOTIFY_REDIRECT_URI', 'SPOTIFY_CONNECTION_ENCRYPTION_KEY',
    'TWILIO_ACCOUNT_SID', 'TWILIO_API_KEY_SID', 'TWILIO_API_KEY_SECRET', 'TWILIO_AUTH_TOKEN',
    'TWILIO_TWIML_APP_SID', 'TWILIO_WEBHOOK_BASE_URL',
  ]) {
    services['companion-api'].environment[name] = '${' + name + ':-}';
  }
  home.networks.kiosk = {};
  delete services.gateway.network_mode;
  services.gateway.networks = ['kiosk'];
  services.gateway.ports = ['127.0.0.1:3220:3220'];
  services.connect.network_mode = 'service:gateway';
  for (const svc of Object.values(services)) svc.restart = 'no';
  for (const svc of [services.web, services['companion-api']]) {
    for (const [key, value] of Object.entries(svc.environment)) {
      svc.environment[key] = value.replaceAll('127.0.0.1:3000', '127.0.0.1:3220');
    }
  }
  write('docker-compose.yml', yaml.dump(home, { lineWidth: -1 }));
} else {
  write('docker-compose.yml', yaml.dump({
    version: '2.4', volumes: { settings: base.volumes.settings, ...home.volumes },
    networks: home.networks, services: { 'next-pwa': electron, ...services },
  }, { lineWidth: -1 }));
}
console.log(universal ? 'Hallo Inge · Universal · ' + dest :
  (connect ? 'Omat Connect' : local ? 'Omat Lokal' : 'Omat Zuhause') + ' · https://' + host + '/ · ' + dest);
