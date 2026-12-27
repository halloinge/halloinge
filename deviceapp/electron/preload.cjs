const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("avatarmedikiShell", {
  platform: process.platform,
  ...(process.argv?.includes("--omat-tv") ? {
    tv: { setCallActive: active => ipcRenderer.invoke("tv:call-active", active) },
  } : {}),
  onNavigationKey: listener => {
    const handler = (_event, key) => {
      if (["Escape", "ArrowLeft", "ArrowRight", "Enter"].includes(key)) listener(key);
    };
    ipcRenderer.on("device-navigation:key", handler);
    return () => ipcRenderer.removeListener("device-navigation:key", handler);
  },
  deviceControl: {
    subscribe: listener => {
      const handler = (_event, command) => listener(command);
      ipcRenderer.on("device-control:command", handler);
      void ipcRenderer.invoke("device-control:ready", true).catch(() => {});
      return () => {
        ipcRenderer.removeListener("device-control:command", handler);
        void ipcRenderer.invoke("device-control:ready", false).catch(() => {});
      };
    },
    reply: (id, result) => ipcRenderer.invoke("device-control:result", id, result),
    publishState: state => ipcRenderer.invoke("device-control:state", state),
  },
  ...(process.argv?.includes("--omat-system-keyboard") ? {
    keyboard: {
      getPreference: () => ipcRenderer.invoke("keyboard:get-preference"),
      setPreference: value => ipcRenderer.invoke("keyboard:set-preference", value),
    },
  } : {}),
  volume: {
    get: () => ipcRenderer.invoke("volume:get"),
    apply: input => ipcRenderer.invoke("volume:apply", input),
  },
  audioInput: {
    get: () => ipcRenderer.invoke("audio-input:get"),
    setBoost: (input) => ipcRenderer.invoke("audio-input:set-boost", input),
  },
  power: {
    get: () => ipcRenderer.invoke("power:get"),
    setMode: mode => ipcRenderer.invoke("power:set-mode", mode),
    setScreenOff: off => ipcRenderer.invoke("power:set-screen-off", off),
  },
  brightness: {
    get: () => ipcRenderer.invoke("brightness:get"),
    set: (percent) => ipcRenderer.invoke("brightness:set", percent),
  },
  bluetooth: {
    get: () => ipcRenderer.invoke("bluetooth:get"),
    command: (action, input) => ipcRenderer.invoke("bluetooth:command", action, input),
    onSignal: listener => {
      const handler = (_event, signal) => listener(signal);
      ipcRenderer.on("bluetooth:signal", handler);
      return () => ipcRenderer.removeListener("bluetooth:signal", handler);
    },
  },
  audioOutput: {
    get: () => ipcRenderer.invoke("audio-output:get"),
    scan: () => ipcRenderer.invoke("audio-output:scan"),
    select: (target) => ipcRenderer.invoke("audio-output:select", target),
    disconnect: (address) =>
      ipcRenderer.invoke("audio-output:disconnect", address),
  },
  ...(process.platform === "linux" ? { sms: { get: () => ipcRenderer.invoke("sms:get") } } : {}),
  diagnostics: {
    get: () => ipcRenderer.invoke("diagnostics:get"),
  },
  ...(process.platform === "linux" ? {
    cards: {
      subscribe: listener => {
        const handler = (_event, uid) => listener(uid);
        ipcRenderer.on("cards:presence", handler);
        void ipcRenderer.invoke("cards:enabled", true).catch(() => {});
        return () => {
          ipcRenderer.removeListener("cards:presence", handler);
          void ipcRenderer.invoke("cards:enabled", false).catch(() => {});
        };
      },
    },
  } : {}),
  controller: {
    getState: () => ipcRenderer.invoke("controller:get-state"),
    setEnabled: (enabled) =>
      ipcRenderer.invoke("controller:set-enabled", enabled),
    requestAccessibility: () =>
      ipcRenderer.invoke("controller:request-accessibility"),
    refresh: () => ipcRenderer.invoke("controller:refresh"),
    onControl: (listener) => {
      const handler = (_event, input) => listener(input);
      ipcRenderer.on("controller:control", handler);
      return () => ipcRenderer.removeListener("controller:control", handler);
    },
    onState: (listener) => {
      const handler = (_event, state) => listener(state);
      ipcRenderer.on("controller:state", handler);
      return () => ipcRenderer.removeListener("controller:state", handler);
    },
  },
  ...(process.platform === "win32" || process.platform === "linux"
    ? {
        wifi: {
          ...(process.platform === "linux" && process.argv?.includes("--omat-wifi-transfer")
            ? { transfer: action => ipcRenderer.invoke("wifi:transfer", action) } : {}),
          mode: process.platform === "linux" ? () => ipcRenderer.invoke("wifi:mode") : undefined,
          setMode: process.platform === "linux" ? (input) => ipcRenderer.invoke("wifi:set-mode", input) : undefined,
          remoteConnect: process.platform === "linux" ? (input) => ipcRenderer.invoke("wifi:remote-connect", input) : undefined,
          scan: () => ipcRenderer.invoke("wifi:scan"),
          status: () => ipcRenderer.invoke("wifi:status"),
          check: () => ipcRenderer.invoke("wifi:check"),
          portal: () => ipcRenderer.invoke("wifi:portal"),
          connect: (input) => ipcRenderer.invoke("wifi:connect", input),
        },
      }
    : {}),
  kiosk: {
    retry: () => ipcRenderer.invoke("kiosk:retry"),
    holdRecovery: hold => ipcRenderer.invoke("kiosk:hold-recovery", hold),
  },
  ...(process.argv?.includes("--omat-local-home-assistant") ? {
    homeAssistant: {
      snapshot: () => ipcRenderer.invoke("home-assistant:snapshot"),
      execute: input => ipcRenderer.invoke("home-assistant:execute", input),
      getState: () => ipcRenderer.invoke("home-assistant:get-state"),
      hide: () => ipcRenderer.invoke("home-assistant:hide"),
      reload: () => ipcRenderer.invoke("home-assistant:reload"),
      show: bounds => ipcRenderer.invoke("home-assistant:show", bounds),
      onState: listener => {
        const handler = (_event, state) => listener(state);
        ipcRenderer.on("home-assistant:state", handler);
        return () => ipcRenderer.removeListener("home-assistant:state", handler);
      },
    },
  } : {}),
  newsReader: {
    onBack: listener => {
      const handler = () => listener();
      ipcRenderer.on("news-reader:back", handler);
      return () => ipcRenderer.removeListener("news-reader:back", handler);
    },
    show: input => ipcRenderer.invoke("news-reader:show", input),
    hide: () => ipcRenderer.invoke("news-reader:hide"),
    close: () => ipcRenderer.invoke("news-reader:close"),
    scroll: direction => ipcRenderer.invoke("news-reader:scroll", direction),
    onState: listener => {
      const handler = (_event, state) => listener(state);
      ipcRenderer.on("news-reader:state", handler);
      return () => ipcRenderer.removeListener("news-reader:state", handler);
    },
  },
  whatsapp: {
    getState: () => ipcRenderer.invoke("whatsapp:get-state"),
    hide: () => ipcRenderer.invoke("whatsapp:hide"),
    reload: () => ipcRenderer.invoke("whatsapp:reload"),
    show: (bounds) => ipcRenderer.invoke("whatsapp:show", bounds),
    onState: (listener) => {
      const handler = (_event, state) => listener(state);
      ipcRenderer.on("whatsapp:state", handler);
      return () => ipcRenderer.removeListener("whatsapp:state", handler);
    },
  },
});
