/* global __dirname */
const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const { overlayBounds, trustedDebugSender, clearWebsiteData, createDebugOverlay } = require("./debugOverlay.cjs");

test("collapsed menu occupies only its button; toolbar and dashboard have bounded native areas", () => {
  assert.deepEqual(overlayBounds("collapsed", [1280, 800]), { x: 1122, y: 728, width: 158, height: 72 });
  assert.deepEqual(overlayBounds("toolbar", [1280, 800], 170.2), { x: 0, y: 0, width: 1280, height: 171 });
  assert.deepEqual(overlayBounds("dashboard", [1280, 800]), { x: 0, y: 0, width: 1280, height: 800 });
  assert.deepEqual(overlayBounds("collapsed", [100, 50]), { x: 0, y: 0, width: 100, height: 50 });
});
test("privileged IPC accepts only the exact bundled main frame", () => {
  const url = "file:///app/debug/index.html";
  const contents = { mainFrame: { url } };
  assert.equal(trustedDebugSender({ sender: contents, senderFrame: contents.mainFrame }, contents, url), true);
  assert.equal(trustedDebugSender({ sender: {}, senderFrame: contents.mainFrame }, contents, url), false);
  assert.equal(trustedDebugSender({ sender: contents, senderFrame: { url } }, contents, url), false);
  contents.mainFrame.url = "https://omat.wirewire.de/";
  assert.equal(trustedDebugSender({ sender: contents, senderFrame: contents.mainFrame }, contents, url), false);
});
test("cache-only preserves sign-ins; explicit data clearing clears the supplied website session", async () => {
  const calls = [];
  const session = Object.fromEntries(["clearCache", "clearStorageData", "clearAuthCache", "clearHostResolverCache"].map(name => [name, async () => calls.push(name)]));
  await clearWebsiteData(session, false);
  assert.deepEqual(calls, ["clearCache", "clearHostResolverCache"]);
  calls.length = 0;
  await clearWebsiteData(session, true);
  assert.deepEqual(calls, ["clearCache", "clearStorageData", "clearAuthCache", "clearHostResolverCache"]);
});
test("overlay actions deny remote renderers, foreign URLs, unknown commands and dispose the child", async () => {
  const url = pathToFileURL(path.join(__dirname, "debug/index.html")).href;
  const contents = Object.assign(new EventEmitter(), {
    mainFrame: { url }, session: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} },
    setWindowOpenHandler() {}, async loadFile() {}, isDestroyed: () => false, close() { this.closed = true; },
  });
  let bounds;
  let contentBounds = { width: 1280, height: 800 };
  const contentView = Object.assign(new EventEmitter(), { addChildView() {}, getBounds: () => contentBounds });
  const window = Object.assign(new EventEmitter(), { contentView });
  const ipc = new Map();
  const loaded = [];
  const shortcutKeys = [];
  const overlay = createDebugOverlay({
    window, WebContentsView: class { constructor() { this.webContents = contents; } setBackgroundColor() {} setBounds(value) { bounds = value; } },
    ipcMain: { handle: (name, fn) => ipc.set(name, fn), removeHandler: name => ipc.delete(name) },
    app: {}, origins: new Set(["https://omat.wirewire.de"]), kioskUrl: "https://omat.wirewire.de/",
    reloadWebsite: async url => loaded.push(url), beforeInput(_event, input) { shortcutKeys.push(input.key); },
  });
  const handler = ipc.get("omat-debug:invoke");
  contents.emit("before-input-event", {}, { key: "Escape" });
  contents.emit("before-input-event", {}, { key: "F12" });
  assert.deepEqual(shortcutKeys, ["F12"]);
  const local = { sender: contents, senderFrame: contents.mainFrame };
  await assert.rejects(handler({ sender: {}, senderFrame: contents.mainFrame }, "supervisor", "shutdown"), /Diagnosemenü/);
  await assert.rejects(handler(local, "exec", "reboot"), /Unbekannte/);
  await assert.rejects(handler(local, "open", "https://example.com"), /Hallo Inge-Website/);
  await assert.rejects(handler(local, "open", "https://name:password@omat.wirewire.de/"), /Hallo Inge-Website/);
  await handler(local, "open", "https://omat.wirewire.de/menu");
  assert.deepEqual(loaded, ["https://omat.wirewire.de/menu"]);
  await handler(local, "mode", "dashboard");
  assert.equal(bounds.height, 800);
  await handler(local, "mode", "collapsed");
  assert.equal(bounds.width, 158);
  contentBounds = { width: 1440, height: 900 };
  contentView.emit("bounds-changed");
  assert.deepEqual(bounds, { x: 1282, y: 828, width: 158, height: 72 });
  overlay.dispose();
  assert.equal(contents.closed, true);
  assert.equal(ipc.size, 0);
  assert.equal(contentView.listenerCount("bounds-changed"), 0);
});
