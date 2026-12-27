// Disposable universal device. No service is bound to the LAN, no .env or
// cloud credentials are loaded and the test relay never opens a tunnel.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { buildWizard } from './local/bundle.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const device = join(root, 'deviceapp');
const web = join(root, 'companion/packages/web');
const api = join(root, 'companion/packages/api');
const resolveIn = (dir, dependency) => createRequire(join(dir, 'package.json')).resolve(dependency);
const ip = '127.0.0.1';
const kiosk = 'http://127.0.0.1:3210';
const origin = 'http://127.0.0.1:3211';
const backend = 'http://127.0.0.1:3212';
const express = 'http://127.0.0.1:3213';
const temp = mkdtempSync(join(tmpdir(), 'inge-device-'));
const setupToken = randomBytes(16).toString('hex');
const services = [];
const servers = [];
let stopping = false;

async function stop(code) {
  if (stopping) return;
  stopping = true;
  await Promise.allSettled(servers.map(server => server.close()));
  await Promise.all(services.map(async child => {
    if (child.exitCode !== null || child.signalCode !== null || !child.pid) return;
    const exited = once(child, 'exit');
    child.kill('SIGTERM');
    await exited;
  }));
  rmSync(temp, { recursive: true, force: true });
  process.exit(code);
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => void stop(0));
function start(binary, args, env = {}) {
  const child = spawn(binary, args, { cwd: temp, stdio: 'inherit', env: { PATH: process.env.PATH, ...env } });
  services.push(child);
  child.once('error', error => { console.error(error.message); void stop(1); });
  child.once('exit', () => {
    if (!stopping) { console.error('Testdienst beendet:', binary); void stop(1); }
  });
}

async function run() {
  // Refuse to reuse a database or API from another test or development session.
  for (const port of [3210, 3211, 3212, 3213, 3214]) {
    const probe = createServer().listen(port, ip);
    await once(probe, 'listening');
    await new Promise(resolve => probe.close(resolve));
  }
  start('mongod', ['--bind_ip', ip, '--port', '3214', '--dbpath', temp, '--nounixsocket',
    '--wiredTigerCacheSizeGB', '0.25', '--logpath', join(temp, 'mongo.log')]);
  start(process.execPath, ['--loader', resolveIn(api, 'ts-node/esm'), '--experimental-specifier-resolution=node',
    join(root, 'tools/balena-home/local/preview-api.mjs')], {
    NODE_ENV: 'test', PORT: '3212', TS_NODE_PROJECT: join(api, 'tsconfig.json'), TS_NODE_TRANSPILE_ONLY: '1',
    TS_NODE_SKIP_IGNORE: 'true', DISABLE_CRONJOBS: 'true', MONGODB_URL: 'mongodb://127.0.0.1:3214/inge-preview',
    SELF_HOST_DEVICE_URL: kiosk, COMPANION_APP_URL: origin, FRONTEND_URL: origin + '/',
    BETTER_AUTH_URL: origin, CORS_WHITELIST: origin + ',' + kiosk,
    BETTER_AUTH_SECRET: randomBytes(32).toString('hex'), BETTER_AUTH_SETUP_TOKEN: setupToken,
    SPOTIFY_CONNECTION_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
    PUBLIC_CALENDAR_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
    STRIPE_SECRET_KEY: 'sk_test_local_only', STRIPE_ENDPOINT_SECRET_KEY: 'whsec_local_only',
  });
  start(process.execPath, ['--import', resolveIn(device, 'tsx'), join(device, 'server/index.ts')], {
    OMAT_PROVIDER_SOCKET_DIR: temp, NODE_ENV: 'development', PORT: '3213', HOST: ip, ENABLE_WIFI_CONTROL: 'false',
    AUTH_MODE: 'memo-api-key', APP_BASE_URL: kiosk, MEMO_API_URL: backend + '/v1',
    COMPANION_API_URL: kiosk + '/v1', COMPANION_DEVICE_SOCKET_URL: 'ws://127.0.0.1:3210/v1/companion/ws/sync',
    NEXT_PUBLIC_MEMO_WSS_URL: 'ws://127.0.0.1:3210/v1',
  });

  const file = join(temp, 'onboarding.json');
  const { index, script } = buildWizard({ universal: true });
  const css = readFileSync(new URL('./local/omat-setup.css', import.meta.url));
  const html = index.replace('<section id="boot">', '<p id="previewInfo">Lokaler Test · WLAN und Fernzugriff sind simuliert. Nur Testdaten verwenden.</p><section id="boot">');
  const wifi = `window.avatarmedikiShell = { platform: 'linux', wifi: {
    status: async () => ({ssid: sessionStorage.getItem('previewWifi')}),
    scan: async () => ({ networks: [{ ssid: 'Test-WLAN', active: !!sessionStorage.getItem('previewWifi'), security: 'none', signal: 90 }] }),
    connect: async ({ssid}) => {
      if (ssid !== 'Test-WLAN') throw Error('Bitte Test-WLAN auswählen.');
      sessionStorage.setItem('previewWifi', ssid);
    }
  }};\n`;
  for (const local of [true, false]) {
    const dir = local ? device : web;
    const vite = await import(resolveIn(dir, 'vite/package.json').replace(/package.json$/, 'dist/node/index.js'));
    const socketPath = join(temp, local ? 'kiosk.sock' : 'phone.sock');
    const port = local ? 3210 : 3211;
    const proxy = { '/v1': { target: backend, ws: true } };
    if (local) {
      for (const path of ['/runtime-config.js', '/api', '/auth', '/realtime', '/calls']) {
        proxy[path] = { target: express, ws: path === '/realtime' || path === '/calls' };
      }
    }
    const server = await vite.createServer({
      root: dir, envDir: false, cacheDir: join(dir, 'node_modules/.vite-inge-preview'),
      mode: 'playwright', logLevel: 'warn',
      // Avoid a Vite reload in the middle of the first QR scan.
      optimizeDeps: local ? { include: ['zxing-wasm/reader', 'qrcode'] } : undefined,
      server: { host: ip, port, strictPort: true, cors: false, proxy },
      define: local ? {} : {
        'import.meta.env.REACT_APP_SERVER_BASE_URL': JSON.stringify('same-origin'),
        'import.meta.env.REACT_APP_AUTH_REDIRECT_URL': JSON.stringify(origin),
        'import.meta.env.REACT_APP_SERVER_WEBSITE_URL': JSON.stringify(origin),
        'import.meta.env.REACT_APP_SENTRY_ENABLED': JSON.stringify('false'),
      },
      plugins: [{ name: 'inge-setup',
      transformIndexHtml() {
        return local ? [{ tag: 'script', injectTo: 'head-prepend', children: wifi }] : [];
      },
      configureServer(viteServer) {
        viteServer.middlewares.use((req, res, next) => {
          if (req.headers.host !== ip + ':' + port) { res.writeHead(403); return res.end(); }
          if (local && req.url.startsWith('/v1/provider-keys')) { res.writeHead(404); return res.end(); }
          if (req.url.startsWith('/local-setup/')) {
            const upstream = request({ socketPath, path: req.url, method: req.method, headers: req.headers }, reply => {
              res.writeHead(reply.statusCode, reply.headers);
              reply.pipe(res);
            });
            upstream.on('error', () => { res.writeHead(503); res.end(); });
            return req.pipe(upstream);
          }
          if (local && req.url === '/' && (!existsSync(file) || !JSON.parse(readFileSync(file, 'utf8')).completed)) {
            res.writeHead(302, { Location: '/home-start', 'Cache-Control': 'no-store' });
            return res.end();
          }
          if (req.url === (local ? '/einrichten' : '/home-start')) { res.writeHead(404); return res.end(); }
          const send = (type, content) => {
            res.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store',
              'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
            res.end(content);
          };
          if (local) {
            if (req.url === '/home-start') {
              res.setHeader('X-Frame-Options', 'DENY');
              res.setHeader('Referrer-Policy', 'no-referrer');
            }
            return next();
          }
          if (req.url === '/einrichten') return send('text/html', html);
          if (req.url === '/omat-setup.js') return send('text/javascript', script);
          if (req.url === '/omat-setup.css') return send('text/css', css);
          next();
        });
      } }],
    });
    servers.push(server);
    await server.listen();
  }
  for (const url of [backend + '/health', express + '/healthz']) {
    for (let i = 0; i < 120; i++) {
      if (await fetch(url).then(r => r.ok).catch(() => false)) break;
      if (i === 119) throw Error('Testdienst nicht erreichbar: ' + url);
      await sleep(500);
    }
  }
  console.log('Gerätetest bereit:', kiosk + '/home-start', '· Begleit-App:', origin);
  console.log('Nur Testdaten verwenden. Strg+C beendet den Test und entfernt die temporäre Datenbank.');
}

run().catch(error => { console.error(error); void stop(1); });
