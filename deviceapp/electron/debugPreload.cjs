const { contextBridge, ipcRenderer } = require("electron");
// This preload is used exclusively by the bundled local diagnostics view.
const call = (action, input) => ipcRenderer.invoke("omat-debug:invoke", action, input);
contextBridge.exposeInMainWorld("omatDebug", {
  keyboard: { getPreference: () => call("keyboard.preference") },
  mode: value => call("mode", value), height: value => call("height", value),
  info: () => call("info"), brightness: value => call("brightness", value),
  powerMode: value => call("power.mode", value),
  audio: {
    get: () => call("audio.get"), volume: value => call("audio.volume", value),
    port: value => call("audio.port", value), boost: value => call("audio.boost", value),
    play: value => call("audio.play", value), stop: () => call("audio.stop"),
  },
  wifi: { check: () => call("wifi.check"), portal: () => call("wifi.portal"), scan: () => call("wifi.scan"), status: () => call("wifi.status"), connect: value => call("wifi.connect", value) },
  cameraReload: () => call("camera.reload"),
  controllerRefresh: () => call("controller.refresh"), controllerEnabled: value => call("controller.enabled", value),
  supervisor: value => call("supervisor", value),
  cache: includeData => call("cache", includeData), open: url => call("open", url),
});
