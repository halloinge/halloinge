const fs = require("node:fs/promises");
const { execFile } = require("node:child_process");

const D100H_CONTROLS = Object.freeze({
  topLeft: "MediaPreviousTrack",
  topRight: "MediaNextTrack",
  rotateClockwise: "VolumeUp",
  rotateCounterClockwise: "VolumeDown",
  knobPress: "VolumeMute",
});

const D100H_CONTROL_NAMES = Object.freeze(Object.keys(D100H_CONTROLS));
const DEFAULT_POLL_INTERVAL_MS = 5_000;

function execFileText(file, args) {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      {
        encoding: "utf8",
        maxBuffer: 8 * 1024 * 1024,
        timeout: 4_000,
        windowsHide: true,
      },
      (error, stdout) => {
        if (error) reject(error);
        else resolve(stdout || "");
      },
    );
  });
}

function outputIdentifiesD100H(output) {
  const normalized = String(output || "").toLowerCase();
  const hasName =
    normalized.includes("ulanzi dial") ||
    normalized.includes("dial_lite") ||
    normalized.includes("dial lite") ||
    normalized.includes("d100h");
  const hasIds =
    (normalized.includes("vendorid\" = 65521") ||
      normalized.includes("vid_fff1") ||
      normalized.includes("0000fff1")) &&
    (normalized.includes("productid\" = 130") ||
      normalized.includes("pid_0082") ||
      normalized.includes("00000082"));
  return hasName || hasIds;
}

async function detectLinuxD100H({
  readdir = fs.readdir,
  readFile = fs.readFile,
  sysfsDirectory = "/sys/bus/hid/devices",
} = {}) {
  try {
    const entries = await readdir(sysfsDirectory, { withFileTypes: true });
    for (const entry of entries) {
      const name = typeof entry === "string" ? entry : entry.name;
      if (!name) continue;
      try {
        const description = await readFile(
          `${sysfsDirectory}/${name}/uevent`,
          "utf8",
        );
        if (outputIdentifiesD100H(description)) return true;
      } catch {
        // Bluetooth HID entries can disappear while they are being scanned.
      }
    }
  } catch {
    // /sys may be unavailable in a container or another restricted runtime.
  }

  try {
    return outputIdentifiesD100H(
      await readFile("/proc/bus/input/devices", "utf8"),
    );
  } catch {
    return false;
  }
}

async function detectD100H({
  platform = process.platform,
  env = process.env,
  run = execFileText,
  readdir = fs.readdir,
  readFile = fs.readFile,
} = {}) {
  const forced = String(env.AVATARMEDIKI_D100H_PRESENT || "")
    .trim()
    .toLowerCase();
  if (["1", "true", "yes"].includes(forced)) return true;
  if (["0", "false", "no"].includes(forced)) return false;

  if (platform === "darwin") {
    try {
      return outputIdentifiesD100H(
        await run("/usr/sbin/ioreg", ["-r", "-c", "IOHIDDevice", "-l"]),
      );
    } catch {
      return false;
    }
  }

  if (platform === "win32") {
    try {
      const output = await run("powershell.exe", [
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "$device = Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.FriendlyName -match 'Ulanzi Dial|Dial[_ ]Lite|D100H' -or $_.InstanceId -match 'VID_FFF1.*PID_0082' } | Select-Object -First 1; if ($device) { $device.InstanceId }",
      ]);
      return Boolean(output.trim());
    } catch {
      return false;
    }
  }

  if (platform === "linux") {
    return detectLinuxD100H({ readdir, readFile });
  }

  return false;
}

function createD100HBridge({
  platform = process.platform,
  globalShortcut,
  detectDevice = () => detectD100H({ platform }),
  accessibility,
  onControl = () => undefined,
  onState = () => undefined,
  logger = console,
  pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
  setIntervalFn = globalThis.setInterval,
  clearIntervalFn = globalThis.clearInterval,
  autoRequestAccessibility = true,
} = {}) {
  if (!globalShortcut) {
    throw new TypeError("A globalShortcut implementation is required.");
  }

  let started = false;
  // The packaged shell can briefly load an older deployed Device-App that does
  // not know about the controller IPC yet. Keep the safe factory mapping active
  // by default; current Device-App builds can still disable it remotely.
  let enabled = true;
  let focused = false;
  let devicePresent = false;
  let detection = "unknown";
  let permission = platform === "darwin" ? "unknown" : "not-required";
  let permissionRequested = false;
  let pollTimer = null;
  let refreshPromise = null;
  const registered = new Set();

  const registeredControls = () =>
    Object.fromEntries(
      D100H_CONTROL_NAMES.map((control) => [
        control,
        registered.has(control),
      ]),
    );

  const getState = () => {
    const registrations = registeredControls();
    const registeredCount = Object.values(registrations).filter(Boolean).length;
    const shouldBeActive = started && enabled && focused && devicePresent;
    let message;
    if (!enabled) message = "Die D100H-Steuerung ist deaktiviert.";
    else if (detection === "unknown") message = "Der D100H wird gesucht.";
    else if (!devicePresent) message = "Kein verbundener D100H erkannt.";
    else if (!focused) message = "Die D100H-Steuerung wartet auf das App-Fenster.";
    else if (permission === "required") {
      message = "macOS benötigt die Bedienungshilfen-Berechtigung.";
    } else if (registeredCount < D100H_CONTROL_NAMES.length) {
      message = "Einige D100H-Tasten konnten nicht exklusiv registriert werden.";
    } else message = "Der D100H steuert Hallo Inge.";

    return {
      supported: ["darwin", "win32", "linux"].includes(platform),
      enabled,
      focused,
      devicePresent,
      detection,
      permission,
      active: shouldBeActive && registeredCount > 0,
      complete:
        shouldBeActive && registeredCount === D100H_CONTROL_NAMES.length,
      registeredControls: registrations,
      message,
    };
  };

  const publishState = () => {
    try {
      onState(getState());
    } catch (error) {
      logger.error?.("Could not publish the D100H bridge state:", error);
    }
  };

  const unregisterControl = (control) => {
    if (!registered.has(control)) return;
    try {
      globalShortcut.unregister(D100H_CONTROLS[control]);
    } catch (error) {
      logger.error?.(`Could not unregister D100H control ${control}:`, error);
    }
    registered.delete(control);
  };

  const unregisterAll = () => {
    for (const control of [...registered]) unregisterControl(control);
  };

  const syncRegistrations = () => {
    if (!(started && enabled && focused && devicePresent)) {
      unregisterAll();
      publishState();
      return;
    }

    for (const control of D100H_CONTROL_NAMES) {
      if (registered.has(control)) continue;
      const accelerator = D100H_CONTROLS[control];
      try {
        const didRegister = globalShortcut.register(accelerator, () => {
          try {
            onControl(control);
          } catch (error) {
            logger.error?.(`Could not dispatch D100H control ${control}:`, error);
          }
        });
        if (didRegister) registered.add(control);
      } catch (error) {
        logger.error?.(`Could not register D100H control ${control}:`, error);
      }
    }
    publishState();
  };

  const readAccessibilityPermission = (prompt) => {
    if (platform !== "darwin" || !accessibility?.isTrusted) {
      permission = platform === "darwin" ? "unknown" : "not-required";
      return permission !== "required";
    }
    try {
      const trusted = accessibility.isTrusted(Boolean(prompt));
      permission = trusted ? "granted" : "required";
      return trusted;
    } catch (error) {
      permission = "unknown";
      logger.error?.("Could not read the macOS accessibility permission:", error);
      return false;
    }
  };

  const refresh = ({ requestAccessibility = false } = {}) => {
    if (refreshPromise) return refreshPromise;
    refreshPromise = (async () => {
      try {
        devicePresent = Boolean(await detectDevice());
        detection = devicePresent ? "present" : "absent";
      } catch (error) {
        devicePresent = false;
        detection = "error";
        logger.error?.("Could not detect the D100H:", error);
      }

      if (platform === "darwin") {
        const shouldPrompt =
          devicePresent &&
          enabled &&
          focused &&
          (requestAccessibility ||
            (autoRequestAccessibility && !permissionRequested));
        if (shouldPrompt) permissionRequested = true;
        readAccessibilityPermission(shouldPrompt);
      }
      syncRegistrations();
      return getState();
    })().finally(() => {
      refreshPromise = null;
    });
    return refreshPromise;
  };

  const start = () => {
    if (started) return false;
    started = true;
    pollTimer = setIntervalFn(() => void refresh(), pollIntervalMs);
    pollTimer?.unref?.();
    void refresh();
    publishState();
    return true;
  };

  const stop = () => {
    if (!started) return;
    started = false;
    if (pollTimer) clearIntervalFn(pollTimer);
    pollTimer = null;
    unregisterAll();
    publishState();
  };

  const setEnabled = async (value) => {
    enabled = value === true;
    if (!enabled) {
      unregisterAll();
      publishState();
      return getState();
    }
    return refresh();
  };

  const setFocused = (value) => {
    focused = value === true;
    syncRegistrations();
    if (focused && enabled) void refresh();
    return getState();
  };

  return {
    getState,
    refresh,
    requestAccessibility: () => refresh({ requestAccessibility: true }),
    setEnabled,
    setFocused,
    start,
    stop,
  };
}

module.exports = {
  D100H_CONTROLS,
  createD100HBridge,
  detectD100H,
  detectLinuxD100H,
  outputIdentifiesD100H,
};
