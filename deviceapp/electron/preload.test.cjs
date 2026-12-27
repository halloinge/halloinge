/* global __dirname */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const test = require("node:test");

for (const platform of ["linux", "win32", "darwin"]) {
  test(`preload exposes the expected native interfaces on ${platform}`, async () => {
    let bridge;
    const calls = [];
    vm.runInNewContext(fs.readFileSync(`${__dirname}/preload.cjs`, "utf8"), {
      process: { platform },
      require: () => ({
        contextBridge: { exposeInMainWorld(name, api) { assert.equal(name, "avatarmedikiShell"); bridge = api; } },
        ipcRenderer: { invoke: async (...args) => calls.push(args) },
      }),
    });
    assert.equal(bridge.homeAssistant, undefined);
    assert.equal(bridge.tv, undefined);
    if (platform === "linux") {
      await bridge.sms.get();
      assert.deepEqual(calls.splice(0), [["sms:get"]]);
    } else assert.equal(bridge.sms, undefined);
    if (platform === "darwin") assert.equal(bridge.wifi, undefined);
    else {
      await bridge.wifi.scan();
      await bridge.wifi.connect({ ssid: "Clinic" });
      assert.deepEqual(calls.splice(0), [["wifi:scan"], ["wifi:connect", { ssid: "Clinic" }]]);
    }
    await bridge.diagnostics.get();
    await bridge.brightness.get();
    await bridge.audioOutput.get();
    await bridge.controller.getState();
    await bridge.whatsapp.getState();
    assert.deepEqual(calls.map(([name]) => name), ["diagnostics:get", "brightness:get", "audio-output:get", "controller:get-state", "whatsapp:get-state"]);
    calls.length = 0;
    await bridge.volume.get();
    await bridge.volume.apply({ action: "change", value: 10 });
    assert.deepEqual(calls.splice(0), [["volume:get"], ["volume:apply", { action: "change", value: 10 }]]);
    await bridge.audioInput.get();
    await bridge.audioInput.setBoost({ id: "mic", db: 10 });
    assert.deepEqual(calls, [["audio-input:get"], ["audio-input:set-boost", { id: "mic", db: 10 }]]);
    calls.length = 0;
    await bridge.power.setScreenOff(true);
    await bridge.power.setScreenOff(false);
    assert.deepEqual(calls, [["power:set-screen-off", true], ["power:set-screen-off", false]]);
  });
}

test("the TV kiosk exposes only the boolean call lifecycle signal", async () => {
  let bridge;
  const calls = [];
  vm.runInNewContext(fs.readFileSync(`${__dirname}/preload.cjs`, "utf8"), {
    process: { platform: "linux", argv: ["electron", "--omat-tv"] },
    require: () => ({
      contextBridge: { exposeInMainWorld(_name, api) { bridge = api; } },
      ipcRenderer: { invoke: async (...args) => calls.push(args) },
    }),
  });
  assert.deepEqual(Object.keys(bridge.tv), ["setCallActive"]);
  await bridge.tv.setCallActive(true);
  await bridge.tv.setCallActive(false);
  assert.deepEqual(calls, [["tv:call-active", true], ["tv:call-active", false]]);
});

test("only opted-in kiosk preloads expose the local Home Assistant UI", async () => {
  let bridge;
  const calls = [];
  vm.runInNewContext(fs.readFileSync(`${__dirname}/preload.cjs`, "utf8"), {
    process: { platform: "linux", argv: ["electron", "--omat-local-home-assistant"] },
    require: () => ({
      contextBridge: { exposeInMainWorld(_name, api) { bridge = api; } },
      ipcRenderer: { invoke: async (...args) => calls.push(args) },
    }),
  });
  await bridge.homeAssistant.getState();
  await bridge.homeAssistant.show({ x: 0, y: 80, width: 800, height: 400 });
  await bridge.homeAssistant.hide();
  await bridge.homeAssistant.reload();
  assert.deepEqual(calls.map(([name]) => name), ["home-assistant:get-state", "home-assistant:show", "home-assistant:hide", "home-assistant:reload"]);
});

test("navigation bridge forwards only the four device keys and removes its listener", () => {
  let bridge;
  const ipcRenderer = new (require("node:events").EventEmitter)();
  vm.runInNewContext(fs.readFileSync(`${__dirname}/preload.cjs`, "utf8"), {
    process: { platform: "linux" },
    require: () => ({
      contextBridge: { exposeInMainWorld(_name, api) { bridge = api; } },
      ipcRenderer,
    }),
  });
  const keys = [];
  const remove = bridge.onNavigationKey(key => keys.push(key));
  for (const key of ["ArrowLeft", "ArrowRight", "Enter", "Escape", "F12", "b", null]) {
    ipcRenderer.emit("device-navigation:key", {}, key);
  }
  remove();
  ipcRenderer.emit("device-navigation:key", {}, "Enter");
  assert.deepEqual(keys, ["ArrowLeft", "ArrowRight", "Enter", "Escape"]);
});
