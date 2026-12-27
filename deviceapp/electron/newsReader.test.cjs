const assert = require('node:assert/strict');
const test = require('node:test');
const { EventEmitter } = require('node:events');
const { isNewsUrl, createNewsReader } = require('./newsReader.cjs');

test('only approved HTTPS news hosts without credentials or alternative ports are opened', () => {
  for (const url of ['https://www.tagesschau.de/inland/a.html', 'https://nachrichtenleicht.de/a', 'https://www.mdr.de/a']) assert.equal(isNewsUrl(url), true);
  for (const url of ['https://www.tagesschau.de.evil.test/', 'https://evil.test/?url=https://www.tagesschau.de', 'file:///etc/passwd', 'javascript:alert(1)', 'http://www.tagesschau.de/', 'https://user@www.tagesschau.de/', 'https://www.tagesschau.de:444/', 'bad']) assert.equal(isNewsUrl(url), false);
});

test('isolated reader preserves its page during resizing, hides on errors, and closes on return', () => {
  const handlers = new Map();
  const guests = [];
  const states = [];
  class View {
    constructor(options) {
      this.options = options;
      this.webContents = Object.assign(new EventEmitter(), {
        session: Object.assign(new EventEmitter(), { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} }),
        setWindowOpenHandler(handler) { this.open = handler; },
        loadURL: async url => { this.loads.push(url); },
        isDestroyed: () => false,
        close: () => { this.closed = true; },
      });
      this.loads = [];
      guests.push(this);
    }
    setVisible(value) { this.visible = value; }
    setBounds(value) { this.bounds = value; }
  }
  const reader = createNewsReader({
    window: { isDestroyed: () => false, webContents: { send: (_channel, value) => states.push(value) }, contentView: { addChildView() {}, removeChildView() {} } },
    WebContentsView: View,
    ipcMain: { handle: (key, handler) => handlers.set(key, handler), removeHandler: key => handlers.delete(key) },
    assertTrustedRenderer: event => { if (event !== 'trusted') throw Error('untrusted'); },
    boundedRectangle: bounds => bounds, beforeInput() {},
  });
  const invoke = (action, input) => handlers.get(`news-reader:${action}`)('trusted', input);
  const input = { url: 'https://www.tagesschau.de/test.html', bounds: { x: 0, y: 150, width: 900, height: 400 } };
  assert.equal(guests.length, 0);
  assert.throws(() => handlers.get('news-reader:show')('untrusted', input), /untrusted/);
  assert.throws(() => invoke('show', { ...input, url: 'https://evil.test' }));
  invoke('show', input);
  const guest = guests[0];
  assert.equal(guest.options.webPreferences.sandbox, true);
  assert.equal(guest.options.webPreferences.preload, undefined);
  assert.equal(guest.options.webPreferences.nodeIntegration, false);
  invoke('show', input);
  assert.equal(guest.loads.length, 1);
  reader.hide();
  assert.equal(guest.visible, false);
  invoke('show', input);
  assert.equal(guest.visible, true);
  let prevented = false;
  guest.webContents.emit('will-redirect', { preventDefault() { prevented = true; } }, 'https://evil.test');
  assert.equal(prevented, true);
  assert.deepEqual(guest.webContents.open({ url: 'https://evil.test' }), { action: 'deny' });
  guest.webContents.emit('did-fail-load', {}, -102, 'failed', input.url, true);
  assert.equal(guest.visible, false);
  assert.equal(states.at(-1).phase, 'error');
  invoke('close');
  assert.equal(guest.closed, true);
  invoke('show', input);
  assert.equal(guests.length, 2);
  assert.equal(guests[1].visible, true);
  reader.dispose();
  assert.equal(handlers.size, 0);
  assert.equal(guests[1].closed, true);
});
