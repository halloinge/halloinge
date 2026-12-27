const assert = require("node:assert/strict");
const test = require("node:test");
const { getShellConfig, isTrustedAppUrl, isTrustedShellSender } = require("./shellConfig.cjs");

test("KIOSK_URL takes precedence over a stale fleet APP_URL", () => {
  const config = getShellConfig({ env: { KIOSK_URL: "http://omat.wirewire.de/", AVATARMEDIKI_APP_URL: "http://next-pwa" } });
  assert.equal(config.url, "http://omat.wirewire.de/");
  assert.equal(isTrustedAppUrl("https://omat.wirewire.de/settings/wifi", config.origins), true);
  for (const url of ["https://omat.wirewire.de.evil.test/", "https://other.test", "file:///tmp/test", "https://omat.wirewire.de:8888"]) {
    assert.equal(isTrustedAppUrl(url, config.origins), false);
  }
});

test("does not allow HTTPS downgrades or credential-bearing kiosk URLs", () => {
  const config = getShellConfig({ env: { KIOSK_URL: "https://omat.wirewire.de/" } });
  assert.equal(isTrustedAppUrl("http://omat.wirewire.de/", config.origins), false);
  for (const url of ["file:///etc/passwd", "javascript:alert(1)", "https://user:pass@example.com"]) {
    assert.throws(() => getShellConfig({ env: { KIOSK_URL: url } }));
  }
});

test("hardware IPC accepts only the main frame of the app or exact recovery file", () => {
  const { origins } = getShellConfig({ env: { KIOSK_URL: "http://omat.wirewire.de/" } });
  const mainFrame = { url: "https://omat.wirewire.de/settings/wifi" };
  const webContents = { mainFrame };
  const window = { webContents, isDestroyed: () => false };
  const event = { sender: webContents, senderFrame: mainFrame };
  const recovery = "file:///app/recovery/index.html";
  assert.equal(isTrustedShellSender(event, window, origins, recovery), true);
  assert.equal(isTrustedShellSender({ ...event, senderFrame: { url: mainFrame.url } }, window, origins, recovery), false);
  assert.equal(isTrustedShellSender({ ...event, sender: {} }, window, origins, recovery), false);
  mainFrame.url = recovery;
  assert.equal(isTrustedShellSender(event, window, origins, recovery), true);
  mainFrame.url = "file:///app/recovery/other.html";
  assert.equal(isTrustedShellSender(event, window, origins, recovery), false);
});

test("keeps local diagnostics off unless explicitly enabled", () => {
  for (const KIOSK_DEBUG_GUI of [undefined, "", "0", "false", "invalid"]) {
    assert.equal(getShellConfig({ env: { KIOSK_DEBUG_GUI } }).debugOverlayEnabled, false);
  }
  assert.equal(getShellConfig({ env: { KIOSK_DEBUG_GUI: "1" } }).debugOverlayEnabled, true);
});
