/* global __dirname */
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { createBalenaSupervisor } = require("./balenaSupervisor.cjs");
const { createDebugAudio } = require("./debugAudio.cjs");
const { createDebugCamera } = require("./debugCamera.cjs");

function overlayBounds(mode, [width, height], toolbarHeight = 200) {
  if (mode === "collapsed") return { x: Math.max(0, width - 158), y: Math.max(0, height - 72), width: Math.min(width, 158), height: Math.min(height, 72) };
  return { x: 0, y: 0, width, height: mode === "toolbar" ? Math.min(height, Math.max(72, Math.ceil(toolbarHeight))) : height };
}

function trustedDebugSender(event, contents, url) {
  return event.sender === contents && event.senderFrame === contents.mainFrame && event.senderFrame?.url === url;
}

async function clearWebsiteData(websiteSession, includeData) {
  await websiteSession.clearCache();
  if (includeData) {
    await websiteSession.clearStorageData();
    await websiteSession.clearAuthCache();
  }
  await websiteSession.clearHostResolverCache();
}

function createDebugOverlay({ window, WebContentsView, ipcMain, app, systemKeyboard, brightness, power, diagnostics, wifi, controller, reloadWebsite, beforeClearWebsite, kioskUrl, origins, beforeInput }) {
  const file = path.join(__dirname, "debug", "index.html");
  const url = pathToFileURL(file).href;
  const supervisor = createBalenaSupervisor();
  const audio = createDebugAudio();
  const camera = createDebugCamera();
  const view = new WebContentsView({ webPreferences: {
    preload: path.join(__dirname, "debugPreload.cjs"),
    contextIsolation: true, nodeIntegration: false, sandbox: true,
    partition: "omat-local-diagnostics",
  } });
  const contents = view.webContents;
  let mode = "collapsed";
  let toolbarHeight = 200;
  let disposed = false;
  view.setBackgroundColor("#00000000");
  const layout = () => {
    if (disposed) return;
    const { width, height } = window.contentView.getBounds();
    view.setBounds(overlayBounds(mode, [width, height], toolbarHeight));
  };
  const raise = () => { if (!disposed) window.contentView.addChildView(view); };
  const setMode = value => {
    if (!["collapsed", "toolbar", "dashboard", "wifi", "kiosk", "confirm"].includes(value)) throw new Error("Unbekannte Ansicht.");
    if (value !== "dashboard") audio.stop();
    mode = value;
    layout();
    raise();
  };
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  contents.on("will-navigate", (event, target) => { if (target !== url) event.preventDefault(); });
  contents.on("will-redirect", event => event.preventDefault());
  contents.on("before-input-event", (event, input) => {
    // Escape dismisses local maintenance dialogs; other kiosk shortcuts stay blocked.
    if (input.key !== "Escape") beforeInput(event, input);
  });
  const localPermission = (permission, requestingUrl) => ["media", "speaker-selection"].includes(permission) && requestingUrl === url;
  contents.session.setPermissionRequestHandler((sender, permission, callback, details) => {
    callback(sender === contents && localPermission(permission, details?.requestingUrl || sender.getURL()));
  });
  contents.session.setPermissionCheckHandler((sender, permission, _origin, details) => {
    return (!sender || sender === contents) && localPermission(permission, details?.requestingUrl || contents.getURL());
  });
  contents.on("render-process-gone", () => {
    audio.stop();
    if (!disposed) { setMode("collapsed"); void contents.loadFile(file).catch(() => {}); }
  });
  async function handle(event, action, input) {
    if (!trustedDebugSender(event, contents, url)) throw new Error("Lokales Diagnosemenü erforderlich.");
    switch (action) {
      case "keyboard.preference": return systemKeyboard?.getPreference() ?? "web";
      case "mode": setMode(input); return mode;
      case "height":
        if (typeof input !== "number" || !Number.isFinite(input)) throw new Error("Ungültige Menühöhe.");
        toolbarHeight = Math.min(400, Math.max(72, input)); layout(); return;
      case "info": return {
        kioskUrl, version: app.getVersion(), electron: process.versions.electron,
        architecture: process.arch, hostOS: process.env.BALENA_HOST_OS_VERSION || null,
        deviceType: process.env.BALENA_DEVICE_TYPE || null,
        release: process.env.BALENA_APP_COMMIT?.slice(0, 12) || null,
        gpu: app.getGPUFeatureStatus(), supervisor: supervisor.capabilities,
        diagnostics: await diagnostics.get(), controller: controller.getState(),
        brightness: await brightness.get(), power: await power.get(), camera: await camera.get(),
      };
      case "brightness": return brightness.set(input);
      case "power.mode": return power.setMode(input);
      case "audio.get": return audio.get();
      case "audio.volume": return audio.volume(input);
      case "audio.port": return audio.port(input);
      case "audio.boost": return audio.boost(input);
      case "audio.play": return audio.play(input);
      case "audio.stop": return audio.stop();
      case "wifi.check": return wifi.check();
      case "wifi.portal": return wifi.portal();
      case "wifi.scan": return wifi.scan();
      case "wifi.status": return wifi.status();
      case "wifi.connect": return wifi.connect(input);
      case "camera.reload": return camera.reload();
      case "controller.refresh": return controller.refresh();
      case "controller.enabled":
        if (typeof input !== "boolean") throw new Error("Ungültige Controller-Einstellung.");
        return controller.setEnabled(input);
      case "supervisor": return supervisor.act(input);
      case "cache":
        if (typeof input !== "boolean") throw new Error("Ungültige Cache-Aktion.");
        beforeClearWebsite?.();
        window.webContents.stop();
        try { await clearWebsiteData(window.webContents.session, input); }
        finally { await reloadWebsite(kioskUrl); }
        return;
      case "open": {
        const target = new URL(input || kioskUrl);
        if (!origins.has(target.origin) || !["http:", "https:"].includes(target.protocol) || target.username || target.password) {
          throw new Error("Hier sind nur Adressen der eingerichteten Hallo Inge-Website erlaubt. Andere Websites werden über KIOSK_URL in Balena eingerichtet.");
        }
        return (await reloadWebsite(target.href)) !== false;
      }
      default: throw new Error("Unbekannte Diagnoseaktion.");
    }
  }
  ipcMain.handle("omat-debug:invoke", handle);
  // Native content layout can finish after BrowserWindow's resize event.
  window.contentView.on("bounds-changed", layout);
  raise(); layout();
  void contents.loadFile(file).catch(error => console.error("Local diagnostic dashboard could not load:", error.message));
  return { raise, dispose() {
    if (disposed) return;
    disposed = true;
    audio.stop();
    window.contentView.off("bounds-changed", layout);
    ipcMain.removeHandler("omat-debug:invoke");
    if (!contents.isDestroyed()) contents.close();
  } };
}
module.exports = { createDebugOverlay, overlayBounds, trustedDebugSender, clearWebsiteData };
