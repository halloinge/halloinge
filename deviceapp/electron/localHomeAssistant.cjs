const { createHomeAssistantClient } = require("./homeAssistantClient.cjs");
const HOME_ASSISTANT_URL = "http://127.0.0.1:8123/";
const HOME_ASSISTANT_ARGUMENT = "--omat-local-home-assistant";

function localHomeAssistantEnabled(env = process.env) {
  return env.BALENA_KIOSK === "1" && env.ENABLE_HOME_ASSISTANT === "true";
}

function isLocalHomeAssistantUrl(value) {
  try {
    const url = new URL(value);
    return url.origin === new URL(HOME_ASSISTANT_URL).origin && !url.username && !url.password;
  } catch { return false; }
}

// A separate sandboxed session: HA never receives Omat's preload or credentials.
// No renderer can choose the URL, and no requests start until the UI is opened.
function createLocalHomeAssistant({ window, WebContentsView, ipcMain, assertTrustedRenderer, boundedRectangle, beforeInput, raiseOverlay, env = process.env, request = fetch }) {
  const client = createHomeAssistantClient({
    apiUrl: HOME_ASSISTANT_URL,
    accessToken: env.LOCAL_HOME_ASSISTANT_TOKEN || "",
    entityIds: (env.LOCAL_HOME_ASSISTANT_ENTITIES || "").split(","),
  }, request);
  let view = null;
  let state = { phase: "idle", message: "Home Assistant ist bereit zum Starten." };
  const update = (phase, message) => {
    state = { phase, message };
    if (!window.isDestroyed()) window.webContents.send("home-assistant:state", state);
    if (phase === "error") view?.setVisible(false);
  };
  const hide = () => view?.setVisible(false);
  const load = () => {
    update("loading", "Home Assistant wird geladen …");
    void view.webContents.loadURL(HOME_ASSISTANT_URL).catch(() => {
      update("error", "Home Assistant ist noch nicht erreichbar. Bitte etwas warten und erneut versuchen.");
    });
  };
  const ensureView = () => {
    if (view && !view.webContents.isDestroyed()) return view;
    view = new WebContentsView({ webPreferences: {
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      partition: "persist:omat-home-assistant",
    } });
    view.setVisible(false);
    window.contentView.addChildView(view);
    const contents = view.webContents;
    contents.setWindowOpenHandler(() => ({ action: "deny" }));
    const guard = (event, url) => { if (!isLocalHomeAssistantUrl(url)) event.preventDefault(); };
    contents.on("will-navigate", guard);
    contents.on("will-redirect", guard);
    contents.on("will-frame-navigate", (event) => guard(event, event.url));
    contents.on("before-input-event", beforeInput);
    contents.session.setPermissionRequestHandler((_sender, _permission, callback) => callback(false));
    contents.session.setPermissionCheckHandler(() => false);
    contents.session.on("will-download", (event) => event.preventDefault());
    contents.on("did-finish-load", () => update("ready", "Home Assistant ist bereit."));
    contents.on("did-fail-load", (_event, code, _description, _url, isMainFrame) => {
      if (isMainFrame && code !== -3) update("error", "Home Assistant konnte nicht geladen werden. Bitte erneut versuchen.");
    });
    contents.on("render-process-gone", () => update("error", "Home Assistant wurde beendet. Bitte erneut versuchen."));
    load();
    return view;
  };
  const handlers = {
    "get-state": () => state,
    snapshot: () => client.snapshot(),
    execute: input => {
      if (!input || typeof input !== "object" || Array.isArray(input)
        || Object.keys(input).some(key => !["entityId", "action"].includes(key))
        || typeof input.entityId !== "string" || typeof input.action !== "string") {
        throw new Error("Ungültige Home-Assistant-Aktion.");
      }
      return client.execute(input.entityId, input.action);
    },
    hide,
    show: (bounds) => {
      const rectangle = boundedRectangle(bounds);
      if (!rectangle || rectangle.width < 1 || rectangle.height < 1) { hide(); return state; }
      const guest = ensureView();
      guest.setBounds(rectangle);
      guest.setVisible(state.phase !== "error");
      raiseOverlay?.();
      return state;
    },
    reload: () => { if (!view || view.webContents.isDestroyed()) ensureView(); else load(); return state; },
  };
  for (const [action, handler] of Object.entries(handlers)) {
    ipcMain.handle(`home-assistant:${action}`, (event, input) => {
      assertTrustedRenderer(event);
      return handler(input);
    });
  }
  return { hide, dispose() {
    for (const action of Object.keys(handlers)) ipcMain.removeHandler(`home-assistant:${action}`);
    if (view && !view.webContents.isDestroyed()) view.webContents.close();
    view = null;
  } };
}

module.exports = { HOME_ASSISTANT_ARGUMENT, localHomeAssistantEnabled, isLocalHomeAssistantUrl, createLocalHomeAssistant };
