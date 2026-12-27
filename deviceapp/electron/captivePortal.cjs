/* global __dirname */
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { randomUUID } = require("node:crypto");

// HTTP deliberately lets the access network redirect to its sign-in page.
const PORTAL_START = "http://connectivitycheck.gstatic.com/generate_204";
function isPortalUrl(value) {
  try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password; }
  catch { return false; }
}
function createCaptivePortal({ window, WebContentsView, ipcMain, session, wifi, systemKeyboard, beforeInput }) {
  let active;
  const localUrl = pathToFileURL(path.join(__dirname, "recovery", "portal.html")).href;
  function open() {
    if (active) return active.result;
    const isolated = session.fromPartition(`omat-portal-${randomUUID()}`);
    isolated.setPermissionRequestHandler((_sender, _permission, callback) => callback(false));
    isolated.setPermissionCheckHandler(() => false);
    isolated.on("will-download", event => event.preventDefault());
    const page = new WebContentsView({ webPreferences: { session: isolated, sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false } });
    const bar = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, preload: path.join(__dirname, "portalPreload.cjs") } });
    let finish;
    const result = new Promise(resolve => { finish = resolve; });
    const current = { result, page, bar };
    active = current;
    let keyboard = false;
    const layout = () => {
      const { width, height } = window.contentView.getBounds();
      const bottom = keyboard ? Math.min(330, Math.round(height * .46)) : 0;
      // Local controls surround the remote page and always remain accessible.
      bar.setBounds({ x: 0, y: 0, width, height });
      page.setBounds({ x: 0, y: 90, width, height: Math.max(1, height - 90 - bottom) });
    };
    const close = state => {
      if (active !== current) return;
      active = null;
      window.contentView.off("bounds-changed", layout);
      ipcMain.removeHandler("omat-portal:action");
      for (const view of [page, bar]) { window.contentView.removeChildView(view); if (!view.webContents.isDestroyed()) view.webContents.close(); }
      void isolated.clearStorageData().catch(() => {});
      finish(state);
    };
    const notify = message => { if (!bar.webContents.isDestroyed()) bar.webContents.send("omat-portal:status", message); };
    page.webContents.setWindowOpenHandler(({ url }) => { if (isPortalUrl(url)) void page.webContents.loadURL(url).catch(() => {}); return { action: "deny" }; });
    for (const eventName of ["will-navigate", "will-redirect", "will-frame-navigate"]) page.webContents.on(eventName, (event, url) => {
      if (!isPortalUrl(typeof url === "string" ? url : event.url)) event.preventDefault();
    });
    page.webContents.on("before-input-event", beforeInput);
    page.webContents.on("did-navigate", (_event, url) => { if (isPortalUrl(url)) notify(new URL(url).host); });
    page.webContents.on("did-fail-load", (_event, code, _description, _url, mainFrame) => { if (mainFrame && code !== -3) notify("Seite nicht erreichbar. Erneut laden oder Verbindung prüfen."); });
    page.webContents.on("render-process-gone", () => close(null));
    bar.webContents.on("render-process-gone", () => close(null));
    bar.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    bar.webContents.on("will-navigate", event => event.preventDefault());
    ipcMain.handle("omat-portal:action", async (event, action, value) => {
      if (event.sender !== bar.webContents || event.senderFrame !== bar.webContents.mainFrame || event.senderFrame.url !== localUrl) throw new Error("Lokale Anmeldung erforderlich.");
      if (action === "keyboard-mode") return systemKeyboard?.getPreference() === "web" || !systemKeyboard ? "web" : "system";
      if (action === "close") return close(null);
      if (action === "check") {
        const state = await wifi.check();
        if (state.connectivity === "full") close(state);
        else notify("Noch kein bestätigter Internetzugang. Anmeldung abschließen oder zurück zum WLAN.");
        return state;
      }
      if (action === "reload") return page.webContents.loadURL(PORTAL_START).catch(() => {});
      if (action === "keyboard") { keyboard = value === true && (!systemKeyboard || systemKeyboard.getPreference() === "web"); layout(); return; }
      if (action === "key") {
        if (typeof value !== "string" || value.length > 16) return;
        // Restore native focus after touching the local keyboard view.
        page.webContents.focus();
        if (["Backspace", "Tab", "Enter"].includes(value)) {
          page.webContents.sendInputEvent({ type: "keyDown", keyCode: value });
          page.webContents.sendInputEvent({ type: "keyUp", keyCode: value });
        } else await page.webContents.insertText(value);
      }
    });
    window.contentView.addChildView(bar); window.contentView.addChildView(page);
    window.contentView.on("bounds-changed", layout); layout();
    void bar.webContents.loadURL(localUrl).then(() => page.webContents.loadURL(PORTAL_START)).catch(() => notify("Anmeldeseite konnte nicht geladen werden."));
    active.close = close;
    return result;
  }
  return { open, dispose() { active?.close(null); } };
}
module.exports = { createCaptivePortal, isPortalUrl, PORTAL_START };
