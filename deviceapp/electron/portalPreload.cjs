const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("portal", {
  action: (action, value) => ipcRenderer.invoke("omat-portal:action", action, value),
  onStatus: callback => ipcRenderer.on("omat-portal:status", (_event, text) => callback(text)),
});
