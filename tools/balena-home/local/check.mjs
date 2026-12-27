// Run in the disposable test project's gateway namespace. Validate its CA,
// then pin only that test endpoint's public key in the browser.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import tls from 'node:tls';
import puppeteer from 'puppeteer';

const local = 'http://127.0.0.1:3000';
const connect = process.env.TEST_CONNECT_HOST;
const activation = process.env.TEST_INVITE;
const offline = process.env.TEST_OFFLINE === '1';
const host = connect || 'omat.example.invalid';
const companion = 'https://' + host;
const portal = host.endsWith('.connect.halloinge.com');
const args = ['--no-sandbox'];
if (!connect && !offline) {
  const tlsSocket = tls.connect({ host: '127.0.0.1', port: 443, servername: host, ca: process.env.TEST_CA });
  await once(tlsSocket, 'secureConnect');
  const publicKey = tlsSocket.getPeerX509Certificate().publicKey.export({ type: 'spki', format: 'der' });
  const pin = createHash('sha256').update(publicKey).digest('base64');
  tlsSocket.end();
  args.push('--host-resolver-rules=MAP ' + host + ' 127.0.0.1', '--ignore-certificate-errors-spki-list=' + pin);
}
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_BIN,
  args,
});
async function visible(page, selector) {
  await page.bringToFront();
  try {
    await page.waitForSelector(selector, { visible: true, timeout: activation ? 90000 : 30000 });
  } catch (error) {
    console.log('Current screen:', await page.evaluate(() => [document.querySelector('section:not([hidden])')?.id, document.querySelector('#notice')?.textContent]));
    throw error;
  }
}
const post = (page, action, input = {}) => page.evaluate(async (action, input) => {
  const res = await fetch('/local-setup/' + action, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Omat-Setup': '1' }, body: JSON.stringify(input),
  });
  return res.status;
}, action, input);
try {
  const screen = await browser.newPage();
  const phone = await browser.newPage();
  if (process.env.LOCAL_FLOW === 'phone') {
    await screen.evaluateOnNewDocument(readFileSync('/tmp/reader.js', 'utf8'));
  }
  await screen.setViewport({ width: 1024, height: 640 });
  await phone.setViewport({ width: 390, height: 844, isMobile: true });
  for (const page of [phone, screen]) {
    page.on('pageerror', err => console.error('Browser error:', err.name, err.message.slice(0, 130)));
    page.on('response', r => {
      if (r.url().includes('local-setup/') && !r.ok()) console.log(new URL(r.url()).pathname, r.status());
    });
  }
  await screen.evaluateOnNewDocument(() => {
    window.avatarmedikiShell = { wifi: {
      status: async () => ({}),
      scan: async () => ({ networks: [{ ssid: 'Familie', security: 'wpa', signal: 80 }] }),
      connect: async data => { if (data.ssid !== 'Familie' || data.passphrase !== 'synthetic') throw Error(); },
    } };
  });
  await screen.bringToFront();
  for (let attempt = 0; attempt < 60; attempt++) {
    const response = await screen.goto(local + '/home-start').catch(() => null);
    if (response?.ok()) break;
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  if (connect && (!activation || process.env.AFTER_RESTART === 'yes')) {
    if (process.env.AFTER_RESTART !== 'yes') assert.equal(await screen.$('#trust'), null);
    assert.equal((await phone.goto(companion + '/home-start')).status(), 404);
    assert.equal((await phone.goto(companion + '/omat.crt')).status(), 404);
    assert.equal((await phone.goto(companion + '/')).status(), process.env.AFTER_RESTART === 'yes' ? 200 : 403);
    console.log('PASS HTTPS via relay, kiosk and certificate download isolated');
  }
  if (process.env.AFTER_RESTART === 'yes') {
    if (activation) {
      await visible(screen, '#manage');
      await screen.click('#manage');
      await screen.click('#localOnly');
      await visible(screen, '#manage');
      assert.match(await screen.$eval('#currentMode', e => e.textContent), /Nur lokal/);
      await screen.click('#manage');
      await screen.click('#activateButton');
      await visible(screen, '#showLogin');
      await screen.click('#showLogin');
      await visible(screen, '#loginQr');
      assert.equal(await screen.$eval('#addressUrl', e => e.textContent), companion);
      await Promise.all([screen.waitForNavigation({waitUntil:'domcontentloaded'}), screen.click('#closeAddress')]);
      console.log('PASS Disable and reactivate without a second code, same login URL');
    }
    await screen.waitForFunction(() => location.pathname !== '/home-start', { timeout: 45000 });
    assert.ok(screen.url().startsWith(local + '/'));
    if (process.env.LOCAL_FLOW === 'direct') assert.equal(await post(screen, 'profile'), 403);
    else assert.equal(await post(screen, 'invite'), 410);
    console.log('PASS No second registration after restart');
  } else {
    const direct = process.env.LOCAL_FLOW === 'direct';
    const owner = direct ? screen : phone;
    if (direct) {
      await visible(screen, '#direct');
      await screen.click('#direct');
      await visible(screen, '#profile');
      assert.equal(await screen.$('input[type=email]'), null);
      assert.equal(await screen.$('input[type=password]'), null);
    } else if (activation || !connect) {
      await visible(screen, '#pair');
      await screen.click('#pair');
      await visible(screen, '#networks button');
      await screen.click('#networks button');
      await visible(screen, '#pass');
      await screen.click('#pass');
      assert.equal(await screen.$('#keyboard'), null);
      await screen.click('#wireless button:has(svg)');
      await visible(screen, '[aria-label="On-Screen-Keyboard"] [data-skbtn="s"]');
      for (const letter of 'synthetic') await screen.click('[data-skbtn="' + letter + '"]');
      await screen.keyboard.press('Escape');
      assert.equal(await screen.$eval('#pass', el => el.value), 'synthetic');
      await screen.click('#wireless button[type=submit]');
      await visible(screen, '#phoneChoice');
      assert.equal(await screen.$('#pass'), null);
      console.log('PASS Wi-Fi step using the shared device keyboard');
      if (activation) {
        await screen.click('#options');
        await visible(screen, '#activate');
        assert.equal(await post(screen, 'invite'), 409);
        assert.equal(await post(screen, 'configure', {mode:'custom',server:'https://invalid/path',code:activation}), 400);
        if (!portal) {
          await screen.select('#relay', '');
          await visible(screen, '#server');
          await screen.type('#server', 'https://Connect.Omat.Test/');
        }
        // A live video track with synthetic pixels exercises the shipped decoder.
        await screen.evaluate(() => {
          const canvas = document.createElement('canvas');
          canvas.width = 640;
          canvas.height = 480;
          const ctx = canvas.getContext('2d');
          window.label = text => {
            const matrix = new ZXing.QRCodeWriter().encode(text, ZXing.BarcodeFormat.QR_CODE, 240, 240, new Map());
            ctx.fillStyle = 'white';
            ctx.fillRect(0, 0, 640, 480);
            ctx.fillStyle = 'black';
            for (let y = 0; y < 240; y++) for (let x = 0; x < 240; x++) {
              if (matrix.get(x, y)) ctx.fillRect(x + 170, y + 90, 1, 1);
            }
          };
          window.sample = 'https://unrelated.invalid/';
          navigator.mediaDevices.getUserMedia = async constraints => {
            if (constraints.audio !== false || !constraints.video) throw Error();
            const video = canvas.captureStream(10);
            window.camera = video.getVideoTracks()[0];
            window.label(window.sample);
            // captureStream only delivers changes, including while video.play()
            // is starting. Keep the synthetic camera producing frames.
            const track = window.camera;
            const refresh = setInterval(() => {
              if (track.readyState === 'ended') return clearInterval(refresh);
              ctx.fillRect(0, 0, 1, 1);
            }, 120);
            return video;
          };
          navigator.mediaDevices.enumerateDevices = async () => [];
        });
        await screen.click('#scanSticker');
        await visible(screen, '#cameraHint');
        await screen.waitForFunction(() => document.getElementById('cameraHint')?.textContent.includes('passt nicht'));
        await screen.click('#cancelScan');
        assert.equal(await screen.evaluate(() => window.camera.readyState), 'ended');
        await screen.evaluate(code => { window.sample = 'INGE:1:' + code.trim().replaceAll('-', ''); }, activation);
        for (const action of ['discardSticker', 'useSticker']) {
          await visible(screen, '#scanSticker');
          await screen.click('#scanSticker');
          await screen.waitForSelector('#useSticker', {visible: true, timeout: 10000});
          assert.equal(await screen.evaluate(() => window.camera.readyState), 'ended');
          assert.equal(await screen.$eval('#scanServer', e => e.textContent), host.slice(25));
          assert.equal(await screen.$('#accessCode'), null);
          await screen.click('#' + action);
        }
        console.log('PASS Sticker scan, unrelated QR rejected, camera stopped and explicit activation');
        await visible(screen, '#qr');
        assert.equal((await phone.goto(companion + '/')).status(), 403);
        console.log('PASS No default exposure, local mode, relay selection and automatic registration');
      }
    }
    const password = randomBytes(18).toString('hex');
    const pin = '372906';
    if (direct) {
      await screen.type('#profile [name=firstName]', 'Test');
      await screen.click('#profile button[type=submit]');
    } else {
      if (!connect) await screen.click('#localOnly');
      await visible(screen, '#qr');
      assert.ok(await screen.$eval('#qr', el => el.src.startsWith('data:image/png;base64,')));
      // Decode the pixels at the displayed size using the companion app's reader.
      const link = await screen.$eval('#qr', async el => {
        await el.decode();
        const canvas = document.createElement('canvas');
        canvas.width = el.clientWidth;
        canvas.height = el.clientHeight;
        const context = canvas.getContext('2d');
        context.drawImage(el, 0, 0, canvas.width, canvas.height);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        const light = new Uint8ClampedArray(canvas.width * canvas.height);
        for (let i = 0; i < light.length; i++) light[i] = pixels[4 * i];
        const source = new ZXing.RGBLuminanceSource(light, canvas.width, canvas.height);
        return new ZXing.QRCodeReader().decode(new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(source))).getText();
      });
      const invite = new URL(link).hash.slice(1).split('/').pop();
      assert.match(invite, /^[\w-]{43}$/);
      const id = host.split('.')[0];
      assert.ok(link === (portal ? 'https://web.halloinge.com/#' + id + '/' : companion + '/einrichten#') + invite);
      console.log('PASS QR code decoded at the displayed size');
      const scan = phone.waitForResponse(r => r.url().endsWith('/local-setup/scan'));
      await phone.bringToFront();
      await phone.goto(link);
      if (portal) {
        await visible(phone, 'input[type=checkbox]');
        assert.equal(phone.url(), 'https://web.halloinge.com/');
        await phone.click('input[type=checkbox]');
        await phone.click('button.ui-btn--primary');
        console.log('PASS Companion portal opened from device QR and invitation removed from URL');
      }
      const { client } = await (await scan).json();
      await visible(phone, '#number');
      await visible(screen, '#approve');
      assert.ok(!phone.url().includes(invite));
      assert.equal(await post(phone, 'scan', { invite }), 403);
      assert.equal(await post(phone, 'approve', { client }), 403);
      assert.equal(await post(phone, 'finish', { client }), 403);
      assert.equal(await post(phone, 'status'), 403);
      if (activation) assert.equal(await post(phone, 'configure', {mode:'local'}), 403);
      assert.equal(await screen.$eval('#number', e => e.textContent), await phone.$eval('#number', e => e.textContent));
      await screen.click('#approve');
      console.log('PASS One-use invitation, code comparison, physical approval and socket isolation');
      await visible(owner, '#account');
      await owner.type('[name=name]', 'Testperson');
      await owner.type('#owner [name=email]', 'owner@example.invalid');
      await owner.type('#owner [name=password]', password);
      await owner.click('#owner button:last-child');
      await owner.type('[name=firstName]', 'Test');
      await owner.type('[name=lastName]', 'Only');
      const finish = owner.waitForResponse(r => r.url().endsWith('/local-setup/finish'), { timeout: 90000 });
      await owner.click('#profile button:last-child');
      const result = await finish;
      if (!result.ok()) throw Error('Profile creation failed with HTTP ' + result.status() + ' ' + (await result.json()).error);
    }
    await visible(screen, '#success');
    assert.ok(await screen.evaluate(async () => {
      const saved = JSON.parse(localStorage.getItem('avatarmediki.deviceCredential.v1'));
      return (await fetch('/api/device-pairing/me', { headers: { 'x-device-key': saved.deviceApiKey } })).ok;
    }));
    if (!direct) {
      await visible(phone, '#success');
      assert.ok(await phone.evaluate(async () => (await fetch('/v1/session', { method: 'POST', headers: { 'x-companion': 'web', 'Content-Type': 'application/json' }, body: '{}' })).ok));
      if (portal) {
        await phone.goto('https://web.halloinge.com/');
        await visible(phone, 'button.ui-btn--primary');
        assert.deepEqual(await phone.evaluate(() => Object.values(localStorage)), [host.split('.')[0]]);
        await Promise.all([phone.waitForNavigation({waitUntil:'domcontentloaded'}), phone.click('button.ui-btn--primary')]);
        assert.equal(new URL(phone.url()).origin, companion);
        assert.ok(await phone.evaluate(async () => (await fetch('/v1/session', { method: 'POST', headers: { 'x-companion': 'web', 'Content-Type': 'application/json' }, body: '{}' })).ok));
        console.log('PASS Reopened Companion through relay using only the remembered device ID');
      }
    }
    if (direct) assert.equal(await post(screen, 'profile'), 403);
    else assert.equal(await post(screen, 'invite'), 410);
    console.log(direct ? 'PASS Local profile without account' : 'PASS Phone account, profile and device pairing');
    if (activation || offline) {
      if (!direct) assert.equal(await post(phone, 'unlock'), 410);
      await screen.bringToFront();
      await Promise.all([screen.waitForNavigation({ waitUntil: 'domcontentloaded' }), screen.click('#open')]);
      await screen.goto(local + '/menu');
      async function openSettings() {
        await visible(screen, '[aria-label="Hauptmenü"]');
        await screen.waitForFunction(() => [...document.querySelectorAll('button')]
          .some(button => button.textContent.trim() === 'Einstellungen'));
        const settings = await screen.evaluateHandle(() => [...document.querySelectorAll('button')]
          .find(button => button.textContent.trim() === 'Einstellungen'));
        await settings.asElement().click();
      }
      async function pinPage() {
        await visible(screen, '[aria-label="Einstellungen"] nav');
        const item = await screen.evaluateHandle(() => [...document.querySelectorAll('nav button')]
          .find(button => button.textContent.includes('Geräte-PIN')));
        await item.asElement().click();
        await visible(screen, '#pinForm');
      }
      await openSettings();
      if (direct) {
        await pinPage();
        await screen.type('#pinForm [name=pin]', pin);
        await screen.type('#pinForm [name=repeat]', pin);
        await screen.click('#pinForm button[type=submit]');
        await screen.waitForFunction(() => document.body.innerText.includes('Geräte-PIN gespeichert'));
        await screen.reload();
        await openSettings();
        await visible(screen, '#unlockForm');
        await screen.type('#unlockForm [name=pin]', pin);
        console.log('PASS Settings open without a PIN until one is set at the device');
      } else {
        await visible(screen, '#unlockForm');
        await screen.type('#unlockForm [name=email]', 'owner@example.invalid');
        await screen.type('#unlockForm [name=password]', password);
      }
      const handoffErrors = [];
      const recordError = error => handoffErrors.push(error.name + ': ' + error.message.slice(0, 130));
      screen.on('pageerror', recordError);
      await screen.click('#unlockButton');
      await visible(screen, '[aria-label="Einstellungen"] nav');
      const item = await screen.evaluateHandle(() => [...document.querySelectorAll('nav button')]
        .find(button => button.textContent.includes('Fernzugriff')));
      await item.asElement().click();
      await screen.waitForFunction(() => location.pathname === '/settings/remote');
      await screen.waitForFunction(offline => document.body.innerText.includes(offline ?
        'Fernzugriff ist aus' : 'Fernzugriff ist aktiv'), { timeout: 60000 }, offline);
      assert.equal(await screen.evaluate(() => sessionStorage.getItem('inge.maintenance')), null);
      screen.off('pageerror', recordError);
      assert.deepEqual(handoffErrors, [], 'Opening settings should not cause browser errors');
      await screen.reload();
      await screen.waitForFunction(() => location.pathname === '/menu');
      console.log('PASS Protected settings, remote access status and expired maintenance on reload');
      if (direct) {
        await openSettings();
        await visible(screen, '#unlockForm');
        await screen.type('#unlockForm [name=pin]', pin);
        await screen.click('#unlockButton');
        await pinPage();
        await screen.type('#pinForm [name=pin]', pin);
        await screen.click('#pinForm button[type=submit]');
        await screen.waitForFunction(() => document.body.innerText.includes('Geräte-PIN entfernt'));
        await screen.reload();
        await openSettings();
        await visible(screen, '[aria-label="Einstellungen"] nav');
        console.log('PASS Settings open without a PIN again after removal');
      }
    }
  }
} finally { await browser.close(); }
