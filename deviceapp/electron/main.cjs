const { createNewsReader } = require("./newsReader.cjs");
const { createNativeVolumeController } = require("./nativeVolume.cjs");
const nativeVolume = createNativeVolumeController();
const { parseControlConfig, createDeviceControl, createRendererControl, createStateStore } = require("./deviceControl.cjs");
const { createKeyboardViewport, registerKeyboardPreload } = require("./keyboardViewport.cjs");
const { createSystemKeyboard } = require("./systemKeyboard.cjs");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const http = require("node:http");
const {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  powerMonitor,
  screen,
  session,
  shell,
  systemPreferences,
  WebContentsView,
} = require("electron");
const { nativeBrightness } = require("./nativeBrightness.cjs");
const { createNativePowerController } = require("./nativePower.cjs");
const { createNativeTvController, TV_ARGUMENT } = require("./nativeTv.cjs");
const nativePower = createNativePowerController();
const { createNativeAudioInputController } = require("./nativeAudioInput.cjs");
const {
  createNativeAudioOutputController,
} = require("./nativeAudioOutput.cjs");
const {
  createNativeDiagnosticsController,
} = require("./nativeDiagnostics.cjs");
const { createCardReader } = require("./nativeCards.cjs");
const { createD100HBridge } = require("./d100hBridge.cjs");
const { createWindowsDeviceHelper } = require("./windowsDeviceHelper.cjs");
const { createCaptivePortal } = require("./captivePortal.cjs");
const { createNativeWifiController } = require("./nativeWifi.cjs");
const { getShellConfig, isTrustedAppUrl, isTrustedShellSender } = require("./shellConfig.cjs");
const { createKioskLoader } = require("./kioskRecovery.cjs");
const { HOME_ASSISTANT_ARGUMENT, localHomeAssistantEnabled, createLocalHomeAssistant } = require("./localHomeAssistant.cjs");
const { createDebugOverlay } = require("./debugOverlay.cjs");
const { configureRemoteDebugging } = require("./remoteDebug.cjs");
const {
  createAutomaticUpdateController,
} = require("./automaticUpdates.cjs");
const {
  createFlexibleWindowOptions,
  deviceNavigationKey,
  isBlockedKioskInput,
  isMacQuitInput,
  isRecoveryCameraAllowed,
  isStartupWindowModeInput,
  shouldStartFullscreen,
} = require("./kioskPolicy.cjs");
const {
  initializeYouTubeAdBlocking,
} = require("./youtubeAdBlocking.cjs");

const shellConfig = getShellConfig({ isPackaged: app.isPackaged });
const APP_URL = shellConfig.url;
const APP_ORIGIN = new URL(APP_URL).origin;
const WHATSAPP_URL = "https://web.whatsapp.com/";
const WHATSAPP_ORIGIN = new URL(WHATSAPP_URL).origin;
const WHATSAPP_PARTITION = "persist:avatarmediki-whatsapp";
const STARTUP_MODE_TIMEOUT_MS = 1_500;
const ELECTRON_DIRECTORY = app.getAppPath();
const RECOVERY_FILE = path.join(ELECTRON_DIRECTORY, "recovery", "index.html");
const RECOVERY_URL = pathToFileURL(RECOVERY_FILE).href;
const WHATSAPP_CSS = fs.readFileSync(
  path.join(ELECTRON_DIRECTORY, "whatsapp.css"),
  "utf8",
);
const WHATSAPP_ALLOWED_PERMISSIONS = new Set([
  "clipboard-read",
  "clipboard-sanitized-write",
  "fullscreen",
  "media",
  "notifications",
]);

const userDataDirectory = process.env.ELECTRON_USER_DATA_DIR?.trim();
if (userDataDirectory) {
  app.setPath("userData", userDataDirectory);
} else if (app.isPackaged && !app.commandLine.hasSwitch("user-data-dir")) {
  // Keep the existing device pairing and sessions across the product rename.
  const legacyProfile = path.join(app.getPath("appData"), "AvatarMediKi");
  if (fs.existsSync(legacyProfile)) app.setPath("userData", legacyProfile);
}

const { createNativeBluetoothController } = require("./nativeBluetooth.cjs");
const nativeBluetooth = createNativeBluetoothController({
  storagePath: path.join(app.getPath("userData"), "bluetooth.json"),
  helperPath: app.isPackaged ? path.join(process.resourcesPath, "helpers", "puck-bluetooth.py") : path.join(ELECTRON_DIRECTORY, "balena", "puck-bluetooth.py"),
});
nativeBluetooth.subscribe(signal => {
  if (mainWindow && !mainWindow.isDestroyed() && isTrustedAppUrl(mainWindow.webContents.getURL(), shellConfig.origins))
    mainWindow.webContents.send("bluetooth:signal", signal);
});

const nativeAudioOutput = createNativeAudioOutputController({
  storagePath: path.join(app.getPath("userData"), "audio-output.json"),
});
const nativeAudioInput = createNativeAudioInputController({
  storagePath: path.join(app.getPath("userData"), "audio-input.json"),
});
const windowsDeviceHelper = createWindowsDeviceHelper({
  appPath: ELECTRON_DIRECTORY,
  resourcesPath: process.resourcesPath,
  packaged: app.isPackaged,
  allowedOrigin: APP_ORIGIN,
});
const { createMemoryMonitor } = require("./memoryMonitor.cjs");
const memoryMonitor = createMemoryMonitor({
  storagePath: path.join(app.getPath("userData"), "memory-history.json"),
  metrics: () => app.getAppMetrics(),
});
const { createNativeSmsController } = require("./nativeSms.cjs");
const nativeSms = createNativeSmsController({
  storagePath: path.join(app.getPath("userData"), "sms-inbox.json"),
  helperPath: app.isPackaged ? path.join(process.resourcesPath, "helpers", "sms.py") : path.join(ELECTRON_DIRECTORY, "balena", "sms.py"),
});
const nativeDiagnostics = createNativeDiagnosticsController({
  sms: nativeSms.summary,
  windowsWifi: () => windowsDeviceHelper.request("/networks"),
});
const nativeWifi = createNativeWifiController();
let captivePortal;

app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
app.commandLine.appendSwitch("disable-session-crashed-bubble");

configureRemoteDebugging(app);

let mainWindow = null;
let whatsappView = null;
let whatsappCssKey = null;
let whatsappLoadStarted = false;
const usesFlexibleNativeFullscreen = process.platform === "darwin";
const isBalenaKiosk = process.env.BALENA_KIOSK === "1";
const wifiTransfer = isBalenaKiosk && process.platform === "linux" && APP_URL.startsWith("https://")
  ? require("./nativeWifiTransfer.cjs").createWifiTransfer({ url: APP_URL, connect: nativeWifi.recoveryConnect })
  : null;
const nativeTv = createNativeTvController({
  onKey(key) {
    if (kioskLocked && mainWindow && !mainWindow.isDestroyed() &&
        isTrustedAppUrl(mainWindow.webContents.getURL(), shellConfig.origins)) {
      mainWindow.webContents.send("device-navigation:key", key);
    }
  },
});
const releaseTv = () => nativeTv.setCallActive(false);
if (isBalenaKiosk) {
  // Linux AT-SPI must include text fields in every embedded WebContentsView.
  app.commandLine.appendSwitch("force-renderer-accessibility");
}
let keyboardViewport;
const systemKeyboard = createSystemKeyboard({ enabled: isBalenaKiosk, onGeometry: () => keyboardViewport?.fit() });
if (isBalenaKiosk) {
  registerKeyboardPreload(app);
  ipcMain.on('omat-keyboard:context', (event, metadata) => {
    // The sender must belong to the visible kiosk's native view tree.
    if (mainWindow?.contentView.children.some(view => view.webContents === event.sender)
        && event.sender.isFocused()) systemKeyboard.setContext(metadata);
  });
}
const startFullscreen = isBalenaKiosk || shouldStartFullscreen();
let kioskLocked = isBalenaKiosk;
let startupModePending = startFullscreen && !isBalenaKiosk;
let startupModeTimer = null;
let applicationQuitAllowed = false;
let automaticUpdates = null;
let kioskLoader = null;
let healthServer = null;
let controlServer = null;
let rendererControl = null;
let debugOverlay = null;
let localHomeAssistant = null;
let newsReader = null;
let lastD100HStateLog = "";
let whatsappState = {
  phase: "idle",
  message: "WhatsApp ist bereit zum Starten.",
};
const cardReader = createCardReader(uid => {
  if (mainWindow && !mainWindow.isDestroyed() && isTrustedAppUrl(mainWindow.webContents.getURL(), shellConfig.origins)) {
    mainWindow.webContents.send("cards:presence", uid);
  }
});
const d100hBridge = createD100HBridge({
  globalShortcut,
  accessibility:
    process.platform === "darwin"
      ? {
          isTrusted: (prompt) =>
            systemPreferences.isTrustedAccessibilityClient(prompt),
        }
      : undefined,
  onControl: (control) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.webContents.send("controller:control", {
      control,
      source: "d100h",
      timestamp: Date.now(),
    });
  },
  onState: (state) => {
    const diagnosticState = JSON.stringify({
      enabled: state.enabled,
      focused: state.focused,
      devicePresent: state.devicePresent,
      detection: state.detection,
      permission: state.permission,
      active: state.active,
      complete: state.complete,
      registeredControls: state.registeredControls,
    });
    if (diagnosticState !== lastD100HStateLog) {
      lastD100HStateLog = diagnosticState;
      console.info("D100H bridge state:", diagnosticState);
    }
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.webContents.send("controller:state", state);
  },
});

function isWhatsAppUrl(value) {
  try {
    return new URL(value).origin === WHATSAPP_ORIGIN;
  } catch {
    return false;
  }
}

function isSafeExternalUrl(value) {
  try {
    const protocol = new URL(value).protocol;
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}

function chromeUserAgent() {
  const chromeVersion = process.versions.chrome;
  const platformToken =
    process.platform === "darwin"
      ? "Macintosh; Intel Mac OS X 10_15_7"
      : process.platform === "win32"
        ? "Windows NT 10.0; Win64; x64"
        : "X11; Linux x86_64";
  return `Mozilla/5.0 (${platformToken}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`;
}

function setWhatsAppState(phase, message) {
  whatsappState = { phase, message };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("whatsapp:state", whatsappState);
  }
}

function assertTrustedRenderer(event) {
  if (!isTrustedShellSender(event, mainWindow, shellConfig.origins, RECOVERY_URL)) {
    throw new Error("Untrusted Hallo Inge shell IPC sender.");
  }
}

function boundedRectangle(bounds) {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  const values = [bounds?.x, bounds?.y, bounds?.width, bounds?.height];
  if (!values.every((value) => Number.isFinite(value))) return null;

  const [contentWidth, contentHeight] = mainWindow.getContentSize();
  const x = Math.max(0, Math.min(contentWidth, Math.round(bounds.x)));
  const y = Math.max(0, Math.min(contentHeight, Math.round(bounds.y)));
  const width = Math.max(
    0,
    Math.min(contentWidth - x, Math.round(bounds.width)),
  );
  const height = Math.max(
    0,
    Math.min(contentHeight - y, Math.round(bounds.height)),
  );

  return { x, y, width, height };
}

function hideWhatsAppView() {
  if (whatsappView) whatsappView.setVisible(false);
}

function openExternalUrl(url) {
  if (
    mainWindow &&
    !mainWindow.isDestroyed() &&
    !mainWindow.isFullScreen() &&
    !startupModePending &&
    isSafeExternalUrl(url)
  ) {
    void shell.openExternal(url).catch(() => undefined);
  }
}

function enableFlexibleWindowControls() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.setMenuBarVisibility(false);
  mainWindow.setAutoHideMenuBar(true);
  mainWindow.setKiosk(false);
  mainWindow.setClosable(true);
  mainWindow.setMinimizable(true);
  mainWindow.setMaximizable(true);
  mainWindow.setResizable(true);
}

function enforceKioskMode() {
  if (!mainWindow || mainWindow.isDestroyed() || !kioskLocked) return;
  mainWindow.setMenuBarVisibility(false);
  mainWindow.setAutoHideMenuBar(true);
  mainWindow.setClosable(false);
  mainWindow.setMinimizable(false);
  mainWindow.setMaximizable(false);
  mainWindow.setResizable(false);
  if (!mainWindow.isKiosk()) mainWindow.setKiosk(true);
  if (!mainWindow.isFullScreen()) mainWindow.setFullScreen(true);
}

function switchToWindowMode() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  kioskLocked = false;
  enableFlexibleWindowControls();
  mainWindow.setFullScreen(false);
  mainWindow.show();
  mainWindow.focus();
}

function switchToKioskMode() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  kioskLocked = true;
  enforceKioskMode();
  mainWindow.show();
  mainWindow.focus();
}

function finishStartupMode(windowedRequested) {
  if (!startupModePending) return;
  startupModePending = false;
  if (startupModeTimer) {
    clearTimeout(startupModeTimer);
    startupModeTimer = null;
  }

  if (windowedRequested) switchToWindowMode();
  else if (!usesFlexibleNativeFullscreen) switchToKioskMode();

  const window = mainWindow;
  if (
    !usesFlexibleNativeFullscreen &&
    window &&
    !window.isDestroyed()
  ) {
    void loadDeviceApp(window);
  }
}

function handleDeviceInput(event, input, source) {
  const key = deviceNavigationKey(input, source);
  const window = mainWindow;
  if (key && (source !== "app" || kioskLocked) && !startupModePending &&
      window && !window.isDestroyed() &&
      isTrustedAppUrl(window.webContents.getURL(), shellConfig.origins)) {
    event.preventDefault();
    if (input.isAutoRepeat && (key === "Escape" || key === "Enter")) return;
    if (source !== "app") window.webContents.focus();
    window.webContents.send("device-navigation:key", key);
    return;
  }
  handleBeforeInputEvent(event, input);
}

function handleBeforeInputEvent(event, input) {
  if (startupModePending && isStartupWindowModeInput(input)) {
    event.preventDefault();
    finishStartupMode(true);
    return;
  }

  if (process.platform === "darwin" && isMacQuitInput(input)) {
    event.preventDefault();
    app.quit();
    return;
  }

  if (
    (kioskLocked ||
      (!usesFlexibleNativeFullscreen && startupModePending)) &&
    isBlockedKioskInput(input)
  ) {
    event.preventDefault();
    return;
  }

  if (
    mainWindow &&
    !mainWindow.isDestroyed() &&
    !mainWindow.isFullScreen() &&
    !startupModePending &&
    input.type === "keyDown" &&
    input.key === "F12"
  ) {
    event.preventDefault();
    mainWindow?.webContents.toggleDevTools();
  }
}

async function injectWhatsAppCss() {
  if (!whatsappView || whatsappView.webContents.isDestroyed()) return;

  if (whatsappCssKey) {
    await whatsappView.webContents
      .removeInsertedCSS(whatsappCssKey)
      .catch(() => undefined);
    whatsappCssKey = null;
  }

  whatsappCssKey = await whatsappView.webContents.insertCSS(WHATSAPP_CSS, {
    cssOrigin: "user",
  });
}

function configureWhatsAppPermissions(guestSession, guestContents) {
  const permissionAllowed = (permission, requestingUrl) =>
    WHATSAPP_ALLOWED_PERMISSIONS.has(permission) &&
    isWhatsAppUrl(requestingUrl);

  guestSession.setPermissionRequestHandler(
    (webContents, permission, callback, details) => {
      const requestingUrl =
        details?.requestingUrl || webContents?.getURL() || "";
      callback(
        webContents === guestContents &&
          permissionAllowed(permission, requestingUrl),
      );
    },
  );

  guestSession.setPermissionCheckHandler(
    (webContents, permission, requestingOrigin, details) => {
      const requestingUrl =
        details?.requestingUrl || requestingOrigin || webContents?.getURL() || "";
      const belongsToWhatsApp =
        webContents === guestContents || webContents === null;
      return belongsToWhatsApp && permissionAllowed(permission, requestingUrl);
    },
  );
}

function configureDeviceAppPermissions(deviceSession, deviceContents) {
  const allowedPermissions = new Set([
    "clipboard-read",
    "clipboard-sanitized-write",
    "display-capture",
    "fullscreen",
    "media",
    "notifications",
    "speaker-selection",
  ]);
  const belongsToDeviceApp = (webContents, requestingUrl) => {
    if (webContents && webContents !== deviceContents) return false;
    try {
      return isTrustedAppUrl(requestingUrl, shellConfig.origins);
    } catch {
      return false;
    }
  };

  deviceSession.setPermissionRequestHandler(
    (webContents, permission, callback, details) => {
      const requestingUrl =
        details?.requestingUrl ||
        details?.securityOrigin ||
        webContents?.getURL() ||
        "";
      callback(
        isRecoveryCameraAllowed({ permission, details, sender: webContents, contents: deviceContents, recoveryUrl: RECOVERY_URL }) ||
        allowedPermissions.has(permission) &&
          belongsToDeviceApp(webContents, requestingUrl),
      );
    },
  );
  deviceSession.setPermissionCheckHandler(
    (webContents, permission, requestingOrigin, details) => {
      const requestingUrl =
        details?.requestingUrl ||
        details?.securityOrigin ||
        requestingOrigin ||
        webContents?.getURL() ||
        "";
      return (
        isRecoveryCameraAllowed({ permission, details, sender: webContents, contents: deviceContents, recoveryUrl: RECOVERY_URL }) ||
        allowedPermissions.has(permission) &&
        belongsToDeviceApp(webContents, requestingUrl)
      );
    },
  );
  deviceSession.setDisplayMediaRequestHandler((request, callback) => {
    if (!belongsToDeviceApp(null, request.securityOrigin) || !request.frame) {
      callback({});
      return;
    }
    callback({
      ...(request.videoRequested ? { video: request.frame } : {}),
      ...(request.audioRequested
        ? { audio: request.frame, enableLocalEcho: true }
        : {}),
    });
  });
}

function ensureWhatsAppView() {
  if (whatsappView && !whatsappView.webContents.isDestroyed()) {
    return whatsappView;
  }
  if (!mainWindow || mainWindow.isDestroyed()) {
    throw new Error("The Hallo Inge window is not available.");
  }

  whatsappView = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      partition: WHATSAPP_PARTITION,
      sandbox: true,
      spellcheck: true,
    },
  });
  whatsappView.setBackgroundColor("#0b141a");
  whatsappView.setVisible(false);
  mainWindow.contentView.addChildView(whatsappView);

  const guestContents = whatsappView.webContents;
  const userAgent = chromeUserAgent();
  guestContents.session.setUserAgent(userAgent, "de-DE,de;q=0.9,en;q=0.8");
  guestContents.setUserAgent(userAgent);
  configureWhatsAppPermissions(guestContents.session, guestContents);
  guestContents.on("before-input-event", (event, input) => handleDeviceInput(event, input, "guest"));
  guestContents.on("context-menu", (event) => {
    if (kioskLocked || mainWindow?.isFullScreen() || startupModePending) {
      event.preventDefault();
    }
  });

  guestContents.setWindowOpenHandler(({ url }) => {
    openExternalUrl(url);
    return { action: "deny" };
  });
  guestContents.on("will-navigate", (event, url) => {
    if (isWhatsAppUrl(url)) return;
    event.preventDefault();
    openExternalUrl(url);
  });
  guestContents.on("did-start-loading", () => {
    setWhatsAppState("loading", "WhatsApp wird geladen …");
  });
  guestContents.on("dom-ready", () => {
    void injectWhatsAppCss().catch((error) => {
      console.error("Could not inject the WhatsApp stylesheet:", error);
    });
  });
  guestContents.on("did-stop-loading", () => {
    setWhatsAppState("ready", "WhatsApp ist bereit.");
  });
  guestContents.on(
    "did-fail-load",
    (_event, errorCode, errorDescription, validatedUrl, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) return;
      console.error("WhatsApp failed to load:", {
        errorCode,
        errorDescription,
        validatedUrl,
      });
      setWhatsAppState(
        "error",
        "WhatsApp konnte nicht geladen werden. Bitte erneut versuchen.",
      );
    },
  );
  guestContents.on("render-process-gone", (_event, details) => {
    console.error("The WhatsApp renderer stopped:", details);
    setWhatsAppState(
      "error",
      "WhatsApp wurde unerwartet beendet. Bitte neu laden.",
    );
  });
  guestContents.on("unresponsive", () => {
    setWhatsAppState("error", "WhatsApp reagiert gerade nicht.");
  });
  guestContents.on("responsive", () => {
    setWhatsAppState("ready", "WhatsApp ist wieder bereit.");
  });

  if (!whatsappLoadStarted) {
    whatsappLoadStarted = true;
    setWhatsAppState("loading", "WhatsApp wird geladen …");
    void guestContents.loadURL(WHATSAPP_URL).catch((error) => {
      console.error("Could not open WhatsApp:", error);
      setWhatsAppState(
        "error",
        "WhatsApp konnte nicht geladen werden. Bitte erneut versuchen.",
      );
    });
  }

  return whatsappView;
}

function destroyWhatsAppView() {
  if (!whatsappView) return;
  const view = whatsappView;
  whatsappView = null;
  whatsappCssKey = null;
  whatsappLoadStarted = false;
  if (!view.webContents.isDestroyed()) view.webContents.close();
}

function registerIpcHandlers() {
  ipcMain.handle("tv:call-active", (event, active) => {
    assertTrustedRenderer(event);
    return nativeTv.setCallActive(active);
  });
  ipcMain.handle("keyboard:get-preference", event => {
    assertTrustedRenderer(event);
    return systemKeyboard.getPreference();
  });
  ipcMain.handle("keyboard:set-preference", (event, value) => {
    assertTrustedRenderer(event);
    return systemKeyboard.setPreference(value);
  });
  ipcMain.handle("power:get", event => {
    assertTrustedRenderer(event);
    return nativePower.get();
  });
  ipcMain.handle("power:set-mode", (event, mode) => {
    assertTrustedRenderer(event);
    return nativePower.setMode(mode);
  });
  ipcMain.handle("power:set-screen-off", (event, off) => {
    assertTrustedRenderer(event);
    return nativePower.setScreenOff(off);
  });
  ipcMain.handle("brightness:get", (event) => {
    assertTrustedRenderer(event);
    return nativeBrightness.get();
  });

  ipcMain.handle("brightness:set", (event, percent) => {
    assertTrustedRenderer(event);
    return nativeBrightness.set(percent);
  });

  if (wifiTransfer) ipcMain.handle("wifi:transfer", (event, action) => {
    assertTrustedRenderer(event);
    if (event.senderFrame?.url !== RECOVERY_URL) throw new Error("Lokale WLAN-Einrichtung erforderlich.");
    switch (action) {
      case "start": return wifiTransfer.start();
      case "status": return wifiTransfer.status();
      case "cancel": return wifiTransfer.cancel();
      case "confirm": return wifiTransfer.confirm();
      default: throw new Error("Unbekannte Aktion.");
    }
  });
  ipcMain.handle("wifi:mode", event => { assertTrustedRenderer(event); return nativeWifi.mode(); });
  ipcMain.handle("wifi:set-mode", (event, input) => {
    assertTrustedRenderer(event);
    if (process.platform !== "linux") throw new Error("Verbindungsmodi erfordern ein Linux-Gerät.");
    return nativeWifi.setMode(input);
  });
  ipcMain.handle("wifi:scan", (event) => {
    assertTrustedRenderer(event);
    return process.platform === "linux" ? nativeWifi.scan(event.senderFrame?.url === RECOVERY_URL) : windowsDeviceHelper.request("/networks");
  });

  ipcMain.handle("wifi:status", (event) => {
    assertTrustedRenderer(event);
    return nativeWifi.status();
  });

  ipcMain.handle("wifi:check", event => { assertTrustedRenderer(event); return nativeWifi.check(); });
  ipcMain.handle("wifi:portal", event => {
    assertTrustedRenderer(event);
    if (event.senderFrame.url !== RECOVERY_URL) throw new Error("Lokale WLAN-Einrichtung erforderlich.");
    return captivePortal.open();
  });

  ipcMain.handle("wifi:remote-connect", (event, input) => {
    assertTrustedRenderer(event);
    if (process.platform !== "linux") throw new Error("WLAN-Fernsteuerung erfordert ein aktualisiertes Linux-Gerät.");
    return nativeWifi.remoteConnect(input);
  });

  ipcMain.handle("wifi:connect", (event, input) => {
    assertTrustedRenderer(event);
    if (process.platform === "linux") return event.senderFrame?.url === RECOVERY_URL ? nativeWifi.recoveryConnect(input) : nativeWifi.connect(input);
    return windowsDeviceHelper.request("/connect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  });

  ipcMain.handle("kiosk:retry", (event) => {
    assertTrustedRenderer(event);
    if (event.senderFrame.url !== RECOVERY_URL) throw new Error("Recovery page required.");
    return kioskLoader?.retry();
  });

  ipcMain.handle("kiosk:hold-recovery", (event, hold) => {
    assertTrustedRenderer(event);
    if (event.senderFrame.url !== RECOVERY_URL || typeof hold !== "boolean") throw new Error("Recovery page required.");
    kioskLoader?.holdRecovery(hold);
  });

  ipcMain.handle("volume:get", event => {
    assertTrustedRenderer(event);
    return nativeVolume.get();
  });
  ipcMain.handle("volume:apply", (event, input) => {
    assertTrustedRenderer(event);
    return nativeVolume.apply(input);
  });

  ipcMain.handle("bluetooth:get", event => {
    assertTrustedRenderer(event);
    return nativeBluetooth.get();
  });
  ipcMain.handle("bluetooth:command", (event, action, input) => {
    assertTrustedRenderer(event);
    return nativeBluetooth.command(action, input);
  });

  ipcMain.handle("audio-output:get", (event) => {
    assertTrustedRenderer(event);
    return nativeAudioOutput.get();
  });

  ipcMain.handle("audio-input:get", (event) => {
    assertTrustedRenderer(event);
    return nativeAudioInput.get();
  });

  ipcMain.handle("audio-input:set-boost", (event, input) => {
    assertTrustedRenderer(event);
    return nativeAudioInput.setBoost(input);
  });

  ipcMain.handle("audio-output:scan", (event) => {
    assertTrustedRenderer(event);
    return nativeAudioOutput.scan();
  });

  ipcMain.handle("audio-output:select", (event, target) => {
    assertTrustedRenderer(event);
    return nativeAudioOutput.select(target);
  });

  ipcMain.handle("audio-output:disconnect", (event, address) => {
    assertTrustedRenderer(event);
    return nativeAudioOutput.disconnect(address);
  });

  ipcMain.handle("sms:get", event => {
    assertTrustedRenderer(event);
    return nativeSms.get();
  });

  ipcMain.handle("diagnostics:get", (event) => {
    assertTrustedRenderer(event);
    return nativeDiagnostics.get().then((value) => ({
      ...value,
      memoryHistory: memoryMonitor.get(),
    }));
  });

  ipcMain.handle("cards:enabled", (event, enabled) => {
    assertTrustedRenderer(event);
    if (process.platform !== "linux" || typeof enabled !== "boolean") return;
    if (enabled) cardReader.start();
    else cardReader.stop();
  });

  ipcMain.handle("controller:get-state", (event) => {
    assertTrustedRenderer(event);
    return d100hBridge.getState();
  });

  ipcMain.handle("controller:set-enabled", (event, enabled) => {
    assertTrustedRenderer(event);
    if (typeof enabled !== "boolean") {
      throw new TypeError("Controller enabled state must be a boolean.");
    }
    return d100hBridge.setEnabled(enabled);
  });

  ipcMain.handle("controller:request-accessibility", (event) => {
    assertTrustedRenderer(event);
    return d100hBridge.requestAccessibility();
  });

  ipcMain.handle("controller:refresh", (event) => {
    assertTrustedRenderer(event);
    return d100hBridge.refresh();
  });

  ipcMain.handle("whatsapp:show", (event, bounds) => {
    assertTrustedRenderer(event);
    const rectangle = boundedRectangle(bounds);
    if (!rectangle || rectangle.width < 1 || rectangle.height < 1) {
      hideWhatsAppView();
      return whatsappState;
    }

    const view = ensureWhatsAppView();
    view.setBounds(rectangle);
    view.setVisible(true);
    debugOverlay?.raise();
    return whatsappState;
  });

  ipcMain.handle("whatsapp:hide", (event) => {
    assertTrustedRenderer(event);
    hideWhatsAppView();
  });

  ipcMain.handle("whatsapp:reload", (event) => {
    assertTrustedRenderer(event);
    const view = ensureWhatsAppView();
    setWhatsAppState("loading", "WhatsApp wird neu geladen …");
    view.webContents.reloadIgnoringCache();
    return whatsappState;
  });

  ipcMain.handle("whatsapp:get-state", (event) => {
    assertTrustedRenderer(event);
    return whatsappState;
  });
}

async function loadDeviceApp(window, url = APP_URL) {
  kioskLoader?.stop();
  kioskLoader = createKioskLoader({ window, url, recoveryFile: RECOVERY_FILE });
  return kioskLoader.load();
}

function attachRendererControlLifecycle() {
  if (!rendererControl || !mainWindow) return;
  mainWindow.webContents.on("did-start-loading", rendererControl.reset);
  mainWindow.webContents.on("render-process-gone", rendererControl.reset);
  mainWindow.on("closed", rendererControl.reset);
}

function createMainWindow() {
  const controlsLocked =
    !usesFlexibleNativeFullscreen && (kioskLocked || startupModePending);
  const windowModeOptions = usesFlexibleNativeFullscreen
    ? createFlexibleWindowOptions(startFullscreen)
    : {
        closable: !controlsLocked,
        fullscreen: kioskLocked,
        kiosk: kioskLocked,
        maximizable: !controlsLocked,
        minimizable: !controlsLocked,
        resizable: !controlsLocked,
      };

  mainWindow = new BrowserWindow({
    title: "Hallo Inge",
    width: usesFlexibleNativeFullscreen ? 1120 : 1440,
    height: usesFlexibleNativeFullscreen ? 720 : 900,
    minWidth: usesFlexibleNativeFullscreen ? 640 : 960,
    minHeight: usesFlexibleNativeFullscreen ? 480 : 640,
    autoHideMenuBar: true,
    backgroundColor: "#080a0f",
    frame: true,
    ...windowModeOptions,
    // Bare Xorg has no window manager to apply/restore fullscreen geometry.
    // Start at the actual display bounds instead of a temporary desktop window.
    ...(isBalenaKiosk ? {
      ...screen.getPrimaryDisplay().bounds,
      minWidth: 1, minHeight: 1, frame: false,
      fullscreen: true, kiosk: true,
    } : {}),
    show: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(ELECTRON_DIRECTORY, "preload.cjs"),
      additionalArguments: [
        ...(localHomeAssistantEnabled() ? [HOME_ASSISTANT_ARGUMENT] : []),
        ...(isBalenaKiosk ? ["--omat-system-keyboard"] : []),
        ...(nativeTv.enabled ? [TV_ARGUMENT] : []),
        ...(wifiTransfer ? ["--omat-wifi-transfer"] : []),
      ],
      sandbox: true,
    },
  });

  if (isBalenaKiosk) {
    keyboardViewport = createKeyboardViewport({
      window: mainWindow, screen, getGeometry: systemKeyboard.getGeometry,
      contents: () => mainWindow.contentView.children.map(view => view.webContents).filter(Boolean),
    });
  }

  if (usesFlexibleNativeFullscreen) enableFlexibleWindowControls();
  if (!startFullscreen) mainWindow.center();

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternalUrl(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("context-menu", (event) => {
    if (kioskLocked || mainWindow?.isFullScreen() || startupModePending) {
      event.preventDefault();
    }
  });
  mainWindow.webContents.on("devtools-opened", () => {
    if (kioskLocked || mainWindow?.isFullScreen() || startupModePending) {
      mainWindow?.webContents.closeDevTools();
    }
  });
  configureDeviceAppPermissions(
    mainWindow.webContents.session,
    mainWindow.webContents,
  );
  mainWindow.webContents.on(
    "did-start-navigation",
    (_event, _url, _isInPlace, isMainFrame) => {
      if (isMainFrame && !_isInPlace) {
        wifiTransfer?.cancel();
        cardReader.stop();
        void releaseTv();
      }
      if (isMainFrame) { hideWhatsAppView(); localHomeAssistant?.hide(); newsReader?.close(); }
    },
  );
  mainWindow.webContents.on("before-input-event", (event, input) => handleDeviceInput(event, input, "app"));
  mainWindow.webContents.on("render-process-gone", () => {
    wifiTransfer?.cancel();
    cardReader.stop();
    void releaseTv();
    if (mainWindow && !mainWindow.isDestroyed()) void loadDeviceApp(mainWindow);
  });
  mainWindow.on("focus", () => d100hBridge.setFocused(true));
  mainWindow.on("blur", () => d100hBridge.setFocused(false));
  mainWindow.on("close", (event) => {
    if (
      (kioskLocked ||
        (!usesFlexibleNativeFullscreen && startupModePending)) &&
      !applicationQuitAllowed
    ) {
      event.preventDefault();
      if (kioskLocked) enforceKioskMode();
      mainWindow?.show();
      mainWindow?.focus();
    }
  });
  mainWindow.on("minimize", (event) => {
    if (
      kioskLocked ||
      (!usesFlexibleNativeFullscreen && startupModePending)
    ) {
      event.preventDefault();
      if (kioskLocked) enforceKioskMode();
      mainWindow?.show();
      mainWindow?.focus();
    }
  });
  mainWindow.on("leave-full-screen", () => {
    if (kioskLocked) setTimeout(enforceKioskMode, 0);
  });
  mainWindow.on("closed", () => {
    wifiTransfer?.cancel();
    cardReader.stop();
    void releaseTv();
    kioskLoader?.stop();
    captivePortal?.dispose();
    debugOverlay?.dispose();
    newsReader?.dispose();
    newsReader = null;
    localHomeAssistant?.dispose();
    localHomeAssistant = null;
    debugOverlay = null;
    if (startupModeTimer) {
      clearTimeout(startupModeTimer);
      startupModeTimer = null;
    }
    destroyWhatsAppView();
    d100hBridge.setFocused(false);
    mainWindow = null;
  });

  captivePortal = createCaptivePortal({ window: mainWindow, WebContentsView, ipcMain, session, wifi: nativeWifi, systemKeyboard: isBalenaKiosk ? systemKeyboard : null, beforeInput: handleBeforeInputEvent });

  newsReader = createNewsReader({
    window: mainWindow, WebContentsView, ipcMain, assertTrustedRenderer, boundedRectangle,
    beforeInput: (event, input) => handleDeviceInput(event, input, "news"), raiseOverlay: () => debugOverlay?.raise(),
  });

  if (localHomeAssistantEnabled()) {
    localHomeAssistant = createLocalHomeAssistant({
      window: mainWindow, WebContentsView, ipcMain, assertTrustedRenderer, boundedRectangle,
      beforeInput: (event, input) => handleDeviceInput(event, input, "guest"), raiseOverlay: () => debugOverlay?.raise(),
    });
  }

  if (isBalenaKiosk && shellConfig.debugOverlayEnabled) {
    debugOverlay = createDebugOverlay({
      window: mainWindow, WebContentsView, ipcMain, app, systemKeyboard,
      brightness: nativeBrightness, power: nativePower, diagnostics: nativeDiagnostics, wifi: { ...nativeWifi, portal: () => captivePortal.open() },
      controller: d100hBridge, kioskUrl: APP_URL, origins: shellConfig.origins,
      beforeClearWebsite: () => kioskLoader?.stop(),
      reloadWebsite: url => loadDeviceApp(mainWindow, url), beforeInput: handleBeforeInputEvent,
    });
  }

  if (startupModePending) {
    mainWindow.show();
    mainWindow.focus();
    mainWindow.webContents.focus();
    startupModeTimer = setTimeout(
      () => finishStartupMode(false),
      STARTUP_MODE_TIMEOUT_MS,
    );
    if (usesFlexibleNativeFullscreen) void loadDeviceApp(mainWindow);
  } else {
    enforceKioskMode();
    void loadDeviceApp(mainWindow);
  }
  d100hBridge.setFocused(mainWindow.isFocused());
}

function canInstallAutomaticUpdate() {
  if (!mainWindow || mainWindow.isDestroyed()) return true;
  if (mainWindow.webContents.isCurrentlyAudible()) return false;
  if (
    whatsappView &&
    !whatsappView.webContents.isDestroyed() &&
    whatsappView.webContents.isCurrentlyAudible()
  ) {
    return false;
  }

  try {
    const pathname = new URL(mainWindow.webContents.getURL()).pathname;
    return pathname !== "/menu/call" && pathname !== "/menu/whatsapp";
  } catch {
    return false;
  }
}

app.whenReady().then(async () => {
  await systemKeyboard.initialize();
  void memoryMonitor.start();
  nativeSms.start();
  Menu.setApplicationMenu(null);
  registerIpcHandlers();
  try {
    await initializeYouTubeAdBlocking({
      cacheDirectory: app.getPath("userData"),
      deviceSession: session.defaultSession,
      ipcMain,
    });
  } catch (error) {
    console.error("YouTube ad blocking is unavailable:", error);
  }
  try {
    windowsDeviceHelper.start();
  } catch (error) {
    console.error("Windows device helper is unavailable:", error);
  }
  try {
    await nativeAudioInput.restore();
  } catch (error) {
    console.error("Could not restore microphone amplification:", error);
  }
  createMainWindow();
  try {
    const configPath = path.join(app.getPath("userData"), "omat-control.json");
    const controlConfig = fs.existsSync(configPath)
      ? parseControlConfig(JSON.parse(fs.readFileSync(configPath, "utf8"))) : null;
    if (controlConfig) {
      const stateStore = createStateStore();
      rendererControl = createRendererControl({ ipcMain, getWindow: () => mainWindow, assertTrustedRenderer, stateStore });
      attachRendererControlLifecycle();
      controlServer = createDeviceControl({ config: controlConfig, execute: rendererControl.execute, stateStore });
      controlServer.on("error", error => console.error("Hallo Inge control API unavailable:", error.message));
      controlServer.listen(controlConfig.port, controlConfig.host);
    }
  } catch (error) { console.error("Hallo Inge control API configuration failed:", error.message); }
  if (process.env.BALENA_KIOSK === "1") {
    // Local liveness only: being offline must not restart the Wi-Fi setup.
    healthServer = http.createServer((request, response) => {
      const healthy = mainWindow && !mainWindow.isDestroyed() &&
        !mainWindow.webContents.isCrashed();
      response.writeHead(request.url === "/healthz" ? (healthy ? 200 : 503) : 404,
        { "Content-Type": "application/json" });
      response.end(JSON.stringify({ ok: !!healthy }));
    }).listen(3007, "127.0.0.1");
    healthServer.on("error", (error) => console.error("Kiosk health check unavailable:", error.message));
  }
  d100hBridge.start();
  try {
    const { autoUpdater } = require("electron-updater");
    const updateLogger = require("electron-log/main");
    updateLogger.transports.file.level = "info";
    automaticUpdates = createAutomaticUpdateController({
      updater: autoUpdater,
      isPackaged: app.isPackaged,
      logger: updateLogger,
      canInstall: canInstallAutomaticUpdate,
      getSystemIdleTime: () => powerMonitor.getSystemIdleTime(),
    });
    automaticUpdates.start();
  } catch (error) {
    console.error("Automatic desktop updates are unavailable:", error);
  }
  void nativeBluetooth.restore().catch(error => console.error("Bluetooth restore failed:", error));
  void nativeAudioOutput.restore().catch((error) => {
    console.error("Could not restore the selected audio output:", error);
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) { createMainWindow(); attachRendererControlLifecycle(); }
  });
});

let tvReleased = false;
app.on("before-quit", event => {
  if (nativeTv.enabled && !tvReleased) {
    event.preventDefault();
    void releaseTv().then(() => { tvReleased = true; app.quit(); });
    return;
  }
  nativeSms.stop();
  nativeBluetooth.stop();
  controlServer?.closeEventStreams();
  controlServer?.close();
  rendererControl?.dispose();
  systemKeyboard.dispose();
  memoryMonitor.stop();
  applicationQuitAllowed = true;
  kioskLoader?.stop();
  healthServer?.close();
  automaticUpdates?.stop();
  cardReader.stop();
  d100hBridge.stop();
  windowsDeviceHelper.stop();
});

app.on("window-all-closed", () => {
  if (applicationQuitAllowed) return;
  if (kioskLocked) {
    createMainWindow();
    return;
  }
  if (process.platform !== "darwin") {
    applicationQuitAllowed = true;
    app.quit();
  }
});
