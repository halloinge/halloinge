const assert = require("node:assert/strict");
const test = require("node:test");
const { EventEmitter } = require("node:events");
const { localHomeAssistantEnabled, isLocalHomeAssistantUrl, createLocalHomeAssistant } = require("./localHomeAssistant.cjs");

test("local installation requires an explicit Balena opt-in", () => {
  for (const env of [{}, { BALENA_KIOSK: "1" }, { ENABLE_HOME_ASSISTANT: "true" }, { BALENA_KIOSK: "1", ENABLE_HOME_ASSISTANT: "false" }]) {
    assert.equal(localHomeAssistantEnabled(env), false);
  }
  assert.equal(localHomeAssistantEnabled({ BALENA_KIOSK: "1", ENABLE_HOME_ASSISTANT: "true" }), true);
});

test("navigation is restricted to the local HA origin without credentials", () => {
  assert.equal(isLocalHomeAssistantUrl("http://127.0.0.1:8123/lovelace/default_view"), true);
  for (const url of ["http://127.0.0.1:3007/", "https://example.com", "http://127.0.0.1:8123.evil.test/", "http://user@127.0.0.1:8123/", "file:///etc/passwd", "invalid"]) {
    assert.equal(isLocalHomeAssistantUrl(url), false);
  }
});

test("guest is lazy, sandboxed, trusted-IPC only, recoverable, and disposable", async () => {
  const handlers = new Map();
  let guest;
  let options;
  let loads = 0;
  class FakeView {
    constructor(input) {
      guest = this; options = input;
      this.webContents = new EventEmitter();
      Object.assign(this.webContents, {
        session: Object.assign(new EventEmitter(), { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} }),
        setWindowOpenHandler(handler) { this.openHandler = handler; },
        isDestroyed() { return false; },
        loadURL: async url => { assert.equal(url, "http://127.0.0.1:8123/"); loads++; },
        close() { this.closed = true; },
      });
    }
    setVisible(value) { this.visible = value; }
    setBounds(value) { this.bounds = value; }
  }
  const bridge = createLocalHomeAssistant({
    window: { isDestroyed: () => false, webContents: { send() {} }, contentView: { addChildView() {} } },
    WebContentsView: FakeView,
    ipcMain: { handle: (name, handler) => handlers.set(name, handler), removeHandler: name => handlers.delete(name) },
    assertTrustedRenderer: event => { if (event !== "trusted") throw new Error("untrusted"); },
    boundedRectangle: bounds => bounds,
    beforeInput() {},
  });
  const invoke = (action, input) => handlers.get(`home-assistant:${action}`)("trusted", input);
  assert.equal(guest, undefined);
  assert.equal(invoke("get-state").phase, "idle");
  assert.throws(() => handlers.get("home-assistant:show")("untrusted", {}), /untrusted/);
  invoke("show", { x: 0, y: 100, width: 800, height: 500 });
  assert.equal(loads, 1);
  assert.equal(options.webPreferences.preload, undefined);
  assert.equal(options.webPreferences.sandbox, true);
  assert.equal(options.webPreferences.nodeIntegration, false);
  assert.equal(guest.visible, true);
  assert.deepEqual(guest.webContents.openHandler({ url: "https://example.com" }), { action: "deny" });
  let blocked = false;
  guest.webContents.emit("will-redirect", { preventDefault() { blocked = true; } }, "https://example.com");
  assert.equal(blocked, true);
  guest.webContents.emit("did-fail-load", {}, -102, "refused", "http://127.0.0.1:8123/", true);
  assert.equal(invoke("get-state").phase, "error");
  assert.equal(guest.visible, false);
  invoke("reload");
  assert.equal(loads, 2);
  guest.webContents.emit("did-finish-load");
  assert.equal(invoke("get-state").phase, "ready");
  bridge.hide();
  assert.equal(guest.visible, false);
  bridge.dispose();
  assert.equal(handlers.size, 0);
  assert.equal(guest.webContents.closed, true);
});
