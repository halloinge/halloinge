const assert = require("node:assert/strict");
const test = require("node:test");
const {
  createD100HBridge,
  detectD100H,
  detectLinuxD100H,
  outputIdentifiesD100H,
} = require("./d100hBridge.cjs");

function fakeShortcuts({ rejected = [] } = {}) {
  const callbacks = new Map();
  const unregistered = [];
  return {
    callbacks,
    unregistered,
    register(accelerator, callback) {
      if (rejected.includes(accelerator)) return false;
      callbacks.set(accelerator, callback);
      return true;
    },
    unregister(accelerator) {
      callbacks.delete(accelerator);
      unregistered.push(accelerator);
    },
  };
}

test("recognizes the D100H name and hardware IDs", () => {
  assert.equal(outputIdentifiesD100H('"Product" = "Ulanzi Dial"'), true);
  assert.equal(
    outputIdentifiesD100H('"VendorID" = 65521\n"ProductID" = 130'),
    true,
  );
  assert.equal(outputIdentifiesD100H("VID_FFF1&PID_0082"), true);
  assert.equal(outputIdentifiesD100H("Apple Internal Keyboard"), false);
});

test("detects the controller on macOS and supports an explicit override", async () => {
  const calls = [];
  assert.equal(
    await detectD100H({
      platform: "darwin",
      env: {},
      run: async (file, args) => {
        calls.push([file, args]);
        return '"Product" = "Ulanzi Dial"';
      },
    }),
    true,
  );
  assert.equal(calls[0][0], "/usr/sbin/ioreg");
  assert.equal(
    await detectD100H({ platform: "freebsd", env: { AVATARMEDIKI_D100H_PRESENT: "true" } }),
    true,
  );
});

test("detects the controller through the Windows PnP query", async () => {
  const calls = [];
  const detected = await detectD100H({
    platform: "win32",
    env: {},
    run: async (file, args) => {
      calls.push([file, args]);
      return "BTHLEDEVICE\\{00001812-0000-1000-8000-00805F9B34FB}";
    },
  });
  assert.equal(detected, true);
  assert.equal(calls[0][0], "powershell.exe");
  assert.match(calls[0][1].at(-1), /Ulanzi Dial/);
  assert.match(calls[0][1].at(-1), /VID_FFF1/);
});

test("detects Linux HID devices from sysfs and tolerates disappearing entries", async () => {
  const result = await detectLinuxD100H({
    sysfsDirectory: "/hid",
    readdir: async () => [{ name: "first" }, { name: "second" }],
    readFile: async (file) => {
      if (file.endsWith("first/uevent")) throw new Error("gone");
      if (file.endsWith("second/uevent")) {
        return "HID_ID=0005:0000FFF1:00000082\nHID_NAME=Ulanzi Dial";
      }
      return "";
    },
  });
  assert.equal(result, true);
});

test("registers only while enabled, focused and connected, then emits controls", async () => {
  const shortcuts = fakeShortcuts();
  const controls = [];
  const bridge = createD100HBridge({
    platform: "linux",
    globalShortcut: shortcuts,
    detectDevice: async () => true,
    onControl: (control) => controls.push(control),
    setIntervalFn: () => ({ unref() {} }),
    clearIntervalFn() {},
  });

  bridge.start();
  bridge.setFocused(true);
  await bridge.setEnabled(true);
  assert.equal(bridge.getState().complete, true);
  assert.equal(shortcuts.callbacks.size, 5);

  shortcuts.callbacks.get("VolumeUp")();
  shortcuts.callbacks.get("MediaPreviousTrack")();
  assert.deepEqual(controls, ["rotateClockwise", "topLeft"]);

  bridge.setFocused(false);
  assert.equal(shortcuts.callbacks.size, 0);
  assert.equal(bridge.getState().active, false);
  await bridge.setEnabled(false);
  bridge.setFocused(true);
  assert.equal(shortcuts.callbacks.size, 0);
  assert.equal(bridge.getState().enabled, false);
  bridge.stop();
});

test("reports partial registration and requests macOS accessibility once", async () => {
  const shortcuts = fakeShortcuts({ rejected: ["MediaPreviousTrack"] });
  const prompts = [];
  const bridge = createD100HBridge({
    platform: "darwin",
    globalShortcut: shortcuts,
    detectDevice: async () => true,
    accessibility: {
      isTrusted(prompt) {
        prompts.push(prompt);
        return false;
      },
    },
    setIntervalFn: () => ({ unref() {} }),
    clearIntervalFn() {},
  });

  bridge.start();
  bridge.setFocused(true);
  const state = await bridge.setEnabled(true);
  assert.equal(state.permission, "required");
  assert.equal(state.active, true);
  assert.equal(state.complete, false);
  assert.equal(state.registeredControls.topLeft, false);
  assert.deepEqual(prompts, [true]);
  bridge.stop();
});

test("does not register shortcuts when no D100H is connected", async () => {
  const shortcuts = fakeShortcuts();
  const bridge = createD100HBridge({
    platform: "win32",
    globalShortcut: shortcuts,
    detectDevice: async () => false,
    setIntervalFn: () => ({ unref() {} }),
    clearIntervalFn() {},
  });

  bridge.start();
  bridge.setFocused(true);
  const state = await bridge.setEnabled(true);
  assert.equal(state.devicePresent, false);
  assert.equal(shortcuts.callbacks.size, 0);
  bridge.stop();
});
