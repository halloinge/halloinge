// Run only in the isolated gateway network namespace created by test.sh.
// The fixed .invalid host and CA prevent touching a real installation.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import http from 'node:http';
import https from 'node:https';
import { setTimeout as sleep } from 'node:timers/promises';
import puppeteer from 'puppeteer';
import WebSocket from 'ws';

const origin = 'https://omat.example.invalid';
const local = 'http://127.0.0.1:3000';
const api = origin + '/v1/';
const ca = process.env.TEST_CA;
assert.ok(ca?.includes('BEGIN CERTIFICATE'));
const lookup = (_host, options, done) => options.all
  ? done(null, [{ address: '127.0.0.1', family: 4 }]) : done(null, '127.0.0.1', 4);
const reveal = { 'Sec-Fetch-Site': 'same-origin', 'X-Omat-Setup': 'reveal' };

function request(url, { status = 200, body, headers = {}, method } = {}) {
  const { protocol, origin: caller, pathname } = new URL(url);
  assert.ok(caller === origin || caller === local);
  return new Promise((resolve, reject) => {
    const req = (protocol === 'https:' ? https : http).request(url, {
      method: method || (body ? 'POST' : 'GET'), lookup, ca, signal: AbortSignal.timeout(10000),
      headers: { origin: caller, ...(body && { 'Content-Type': 'application/json' }), ...headers },
    }, res => {
      let raw = '';
      res.setEncoding('utf8').on('data', chunk => { raw += chunk; });
      res.on('error', reject);
      res.on('end', () => {
        if (res.statusCode !== status) {
          reject(new Error(`${pathname.replace(/[a-f0-9]{24,}/g, '<id>')} HTTP ${res.statusCode}, expected ${status}`));
        } else resolve({ raw, headers: res.headers, json: () => JSON.parse(raw) });
      });
    });
    req.on('error', reject);
    req.end(body && JSON.stringify(body));
  });
}
async function waitFor(fn) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (error) {
      if (i >= 60) throw error;
      await sleep(1000);
    }
  }
}

const page = await waitFor(() => request(origin + '/'));
assert.ok(page.raw.includes('/assets/'));
const kiosk = await waitFor(() => request(local + '/home-start'));
assert.ok(kiosk.raw.includes('<svg') && kiosk.raw.includes(origin));
await waitFor(() => request(local + '/healthz'));
const config = await waitFor(() => request(api + 'session/config'));
const configLocal = await request(local + '/v1/session/config');
assert.deepEqual(config.json(), configLocal.json());
await request(local + '/home-code', { status: 403 });
await request(local + '/home-code', { status: 403, headers: { ...reveal, 'Sec-Fetch-Site': 'cross-site' } });
// Chromium runs only in the throwaway test container, without host mounts.
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox'] });
try {
  const screen = await browser.newPage();
  await screen.setViewport({ width: 1024, height: 600 });
  await screen.goto(local + '/home-start');
  if (process.env.AFTER_RESTART === 'yes') {
    await screen.waitForFunction(() => location.pathname !== '/home-start', { timeout: 15000 });
    assert.ok(screen.url().startsWith(local + '/'));
  } else {
    await screen.waitForSelector('section svg', { visible: true });
    const revealResponse = screen.waitForResponse(res =>
      res.url() === local + '/home-code' && res.request().method() === 'GET');
    await screen.click('button');
    assert.equal((await revealResponse).status(), 200);
    await screen.waitForFunction(() => document.querySelector('output').textContent.trim().length > 32, { timeout: 5000 });
    await screen.click('button');
    assert.ok(await screen.$eval('output', el => !el.textContent));
  }
} finally {
  await browser.close();
}
console.log('PASS Kiosk startup in Chromium');
if (process.env.AFTER_RESTART === 'yes') {
  assert.deepEqual(config.json(), { provider: null });
  await request(local + '/home-code', { headers: reveal, status: 404 });
  console.log('PASS Registration stays closed after restart');
  process.exit(0);
}
assert.equal(config.json().setup, true);
const code = (await waitFor(() => request(local + '/home-code', { headers: reveal }))).raw;
assert.ok(/^[a-f0-9]{32}$/.test(code));
const runtime = (await request(local + '/runtime-config.js')).raw;
assert.ok(runtime.includes(local + '/v1') && !runtime.includes('companion-api:3000'));
const remote = await request(origin + '/home-code', { headers: reveal });
assert.ok([kiosk.raw, remote.raw, page.raw, runtime].every(raw => !raw.includes(code)));
console.log('PASS HTTPS, kiosk, same-origin API and protected setup code');

const post = (path, body, headers, status) => request(api + path, { body, headers, status });
const credentials = { name: 'Test', email: 'test@example.invalid', password: randomBytes(24).toString('hex') };
const registration = { 'x-registration-code': code };
await post('auth/sign-up/email', credentials, registration);
await post('auth/sign-up/email', { ...credentials, email: 'second@example.invalid' }, registration, 403);
const login = await post('auth/sign-in/email', credentials);
const cookies = login.headers['set-cookie'];
assert.ok(cookies.some(value => /; Secure/i.test(value) && /; HttpOnly/i.test(value)));
const cookie = cookies.map(value => value.split(';')[0]).join('; ');
const session = (await post('session', {}, { cookie, 'x-companion': 'web' })).json();
assert.equal(session.deviceOrigin, local);
const auth = { cookie, authorization: 'Bearer ' + session.token };
const organization = (await post('organizations', { kind: 'private' }, auth, 201)).json().id;
const patient = (await post('users', {
  organization, category: 'patient', role: 'patient', timezone: 'Europe/Berlin',
  meta: { firstName: 'Test', lastName: 'Only' },
}, auth, 201)).json().id;
assert.ok(organization && patient);
const pairing = local + '/api/device-pairing/';
const start = (await request(pairing + 'start', { body: { deviceId: randomUUID() }, status: 201 })).json();
const secret = { pairingSecret: start.pairingSecret };
await post('devices/pair/' + start.pairingId + '/claim', { ...secret, organization }, auth, 201);
const { deviceId, deviceApiKey } = (await request(pairing + start.pairingId + '/exchange', { body: secret })).json();
assert.ok(deviceId && deviceApiKey);
await request(api + 'devices/' + deviceId, { headers: auth, body: { patient }, method: 'PATCH' });
const scope = (await request(api + 'devices/session', { headers: { 'x-device-key': deviceApiKey } })).json();
assert.ok(scope.patient === patient && scope.organization === organization);
await waitFor(() => request(local + '/home-code', { headers: reveal, status: 404 }));
console.log('PASS One-time registration, secure login, patient and device pairing');
for (const [url, hello, expected] of [
  ['ws://127.0.0.1:3000/v1/companion/ws/sync', { type: 'hello', role: 'device', deviceId, token: deviceApiKey }, 'welcome'],
  ['ws://127.0.0.1:3000/calls', { type: 'authenticate', deviceId, deviceToken: deviceApiKey }, 'ready'],
  ['wss://omat.example.invalid/v1/calls', { type: 'authenticate', deviceId, deviceToken: deviceApiKey }, 'ready'],
]) {
  const ws = new WebSocket(url, { ca, lookup, origin: url.startsWith('wss:') ? origin : local });
  const signal = AbortSignal.timeout(12000);
  await once(ws, 'open', { signal });
  const reply = once(ws, 'message', { signal });
  ws.send(JSON.stringify(hello));
  assert.equal(JSON.parse((await reply)[0]).type, expected);
  ws.terminate();
}
console.log('PASS Device sync, device calls and companion calls');
