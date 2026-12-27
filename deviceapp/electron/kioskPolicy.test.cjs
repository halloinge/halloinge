const assert = require("node:assert/strict");
const test = require("node:test");
const {
  createFlexibleWindowOptions,
  deviceNavigationKey,
  isBlockedKioskInput,
  isMacQuitInput,
  isStartupWindowModeInput,
  shouldStartFullscreen,
} = require("./kioskPolicy.cjs");

test("starts fullscreen unless explicitly overridden", () => {
  assert.equal(
    shouldStartFullscreen({ env: {}, argv: ["electron", "."] }),
    true,
  );
  assert.equal(
    shouldStartFullscreen({
      env: { AVATARMEDIKI_FULLSCREEN: "false" },
      argv: ["electron", "."],
    }),
    false,
  );
  assert.equal(
    shouldStartFullscreen({
      env: { AVATARMEDIKI_KIOSK: "false" },
      argv: ["electron", "."],
    }),
    false,
  );
  assert.equal(
    shouldStartFullscreen({
      env: { AVATARMEDIKI_KIOSK: "true" },
      argv: ["electron", ".", "--windowed"],
    }),
    false,
  );
});

test("keeps native window controls flexible in fullscreen and windowed mode", () => {
  assert.deepEqual(createFlexibleWindowOptions(true), {
    closable: true,
    fullscreen: true,
    fullscreenable: true,
    kiosk: false,
    maximizable: true,
    minimizable: true,
    resizable: true,
  });
  assert.equal(createFlexibleWindowOptions(false).fullscreen, false);
  assert.equal(createFlexibleWindowOptions(false).resizable, true);
});

test("accepts a plain X only for the startup window-mode choice", () => {
  assert.equal(
    isStartupWindowModeInput({ type: "keyDown", key: "x", code: "KeyX" }),
    true,
  );
  assert.equal(
    isStartupWindowModeInput({
      type: "keyDown",
      key: "X",
      code: "KeyX",
      shift: true,
    }),
    true,
  );
  assert.equal(
    isStartupWindowModeInput({
      type: "keyDown",
      key: "x",
      code: "KeyX",
      control: true,
    }),
    false,
  );
  assert.equal(
    isStartupWindowModeInput({ type: "keyDown", key: "c", code: "KeyC" }),
    false,
  );
});

test("recognizes and blocks the macOS Cmd+Q shortcut in kiosk mode", () => {
  const cmdQ = { type: "keyDown", key: "q", meta: true };
  assert.equal(isMacQuitInput(cmdQ), true);
  assert.equal(isBlockedKioskInput(cmdQ), true);
  assert.equal(
    isMacQuitInput({ ...cmdQ, shift: true }),
    false,
  );
});

test("blocks common close, fullscreen, reload, and devtools shortcuts", () => {
  [
    { type: "keyDown", key: "Escape" },
    { type: "keyDown", key: "F5" },
    { type: "keyDown", key: "F11" },
    { type: "keyDown", key: "F12" },
    { type: "keyDown", key: "F10", shift: true },
    { type: "keyDown", key: "F4", alt: true },
    { type: "keyDown", key: "ArrowLeft", alt: true },
    { type: "keyDown", key: "ContextMenu" },
    { type: "keyDown", key: "q", meta: true },
    { type: "keyDown", key: "w", meta: true },
    { type: "keyDown", key: "w", control: true },
    { type: "keyDown", key: "c", control: true, shift: true },
    { type: "keyDown", key: "i", control: true, shift: true },
  ].forEach((input) => assert.equal(isBlockedKioskInput(input), true));

  assert.equal(
    isBlockedKioskInput({ type: "keyDown", key: "x", code: "KeyX" }),
    false,
  );
});

test("offline QR camera permission is limited to the bundled recovery page and video", () => {
  const { isRecoveryCameraAllowed } = require("./kioskPolicy.cjs");
  const url = "file:///app/recovery/index.html";
  let current = url;
  const contents = { getURL: () => current };
  const request = { contents, sender: contents, recoveryUrl: url, permission: "media", details: { requestingUrl: url, mediaTypes: ["video"] } };
  assert.equal(isRecoveryCameraAllowed(request), true);
  assert.equal(isRecoveryCameraAllowed({ ...request, sender: {} }), false);
  assert.equal(isRecoveryCameraAllowed({ ...request, permission: "geolocation" }), false);
  assert.equal(isRecoveryCameraAllowed({ ...request, details: { mediaType: "audio" } }), false);
  assert.equal(isRecoveryCameraAllowed({ ...request, details: { mediaTypes: ["video", "audio"] } }), false);
  assert.equal(isRecoveryCameraAllowed({ ...request, details: { requestingUrl: "file:///tmp/evil.html" } }), false);
  assert.equal(isRecoveryCameraAllowed({ ...request, details: { isMainFrame: false } }), false);
  current = "file:///tmp/evil.html";
  assert.equal(isRecoveryCameraAllowed(request), false);
});

test("relays menu actions without unlocking kiosk shortcuts or stealing typing in guests", () => {
  const input = { type: "keyDown", key: "Escape" };
  for (const key of ["Escape", "ContextMenu", "BrowserBack", "Menu"]) {
    assert.equal(deviceNavigationKey({ ...input, key }, "app"), "Escape");
    assert.equal(deviceNavigationKey({ ...input, key }, "guest"), "Escape");
  }
  for (const key of ["ArrowLeft", "ArrowRight", "Enter"]) {
    assert.equal(deviceNavigationKey({ ...input, key }, "app"), undefined);
    assert.equal(deviceNavigationKey({ ...input, key }, "guest"), undefined);
    assert.equal(deviceNavigationKey({ ...input, key }, "news"), key);
  }
  for (const change of [{ key: "F12" }, { key: "b" }, { type: "keyUp" }, { control: true }, { alt: true }, { shift: true }, { meta: true }]) {
    assert.equal(deviceNavigationKey({ ...input, ...change }, "news"), undefined);
  }
});
