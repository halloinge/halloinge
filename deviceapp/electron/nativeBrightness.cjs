const fs = require("node:fs/promises");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");

const execFileAsync = promisify(execFile);
const DEFAULT_BACKLIGHT_DIRECTORY = "/sys/class/backlight";

function normalizePercent(value) {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue) || numericValue < 0 || numericValue > 100) {
    throw new Error("Die Bildschirmhelligkeit muss zwischen 0 und 100 liegen.");
  }
  return Math.round(numericValue);
}

function availableResult(percent, controller) {
  return {
    available: true,
    percent: normalizePercent(percent),
    controller,
  };
}

function unavailableResult(controller, message) {
  return {
    available: false,
    percent: null,
    controller,
    message,
  };
}

function parseNumber(value, label) {
  const number = Number(String(value).trim());
  if (!Number.isFinite(number)) {
    throw new Error(`${label} konnte nicht gelesen werden.`);
  }
  return number;
}

function createNativeBrightnessController(options = {}) {
  const platform = options.platform || process.platform;
  const backlightDirectory =
    options.backlightDirectory || DEFAULT_BACKLIGHT_DIRECTORY;
  const readFile = options.readFile || fs.readFile.bind(fs);
  const writeFile = options.writeFile || fs.writeFile.bind(fs);
  const readdir = options.readdir || fs.readdir.bind(fs);
  const run =
    options.run ||
    ((file, args) =>
      execFileAsync(file, args, {
        encoding: "utf8",
        timeout: 10_000,
        windowsHide: true,
      }));

  async function linuxBacklight() {
    const entries = (await readdir(backlightDirectory)).sort();
    if (!entries.length) {
      throw new Error("Linux stellt keinen steuerbaren Bildschirm bereit.");
    }

    for (const entry of entries) {
      const directory = path.join(backlightDirectory, entry);
      try {
        const max = parseNumber(
          await readFile(path.join(directory, "max_brightness"), "utf8"),
          "Maximale Bildschirmhelligkeit",
        );
        const brightnessPath = path.join(directory, "brightness");
        let current;
        try {
          current = parseNumber(
            await readFile(path.join(directory, "actual_brightness"), "utf8"),
            "Bildschirmhelligkeit",
          );
        } catch {
          current = parseNumber(
            await readFile(brightnessPath, "utf8"),
            "Bildschirmhelligkeit",
          );
        }
        if (max <= 0) continue;
        return { brightnessPath, current, max };
      } catch {
        // Some drivers expose incomplete backlight entries. Try the next one.
      }
    }
    throw new Error("Linux stellt keinen lesbaren Bildschirmregler bereit.");
  }

  async function getLinuxBrightness() {
    const display = await linuxBacklight();
    return availableResult((display.current / display.max) * 100, "linux-backlight");
  }

  async function setLinuxBrightness(percent) {
    const display = await linuxBacklight();
    const rawValue =
      percent === 0 ? 0 : Math.max(1, Math.round((display.max * percent) / 100));
    await writeFile(display.brightnessPath, `${rawValue}\n`, "utf8");
    return availableResult((rawValue / display.max) * 100, "linux-backlight");
  }

  async function getWindowsBrightness() {
    const script = [
      "$display = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction Stop",
      "$display = $display | Where-Object { $_.Active } | Select-Object -First 1",
      "if ($null -eq $display) { throw 'Windows meldet keinen steuerbaren integrierten Bildschirm.' }",
      "[Console]::Out.Write([int]$display.CurrentBrightness)",
    ].join("; ");
    const { stdout } = await run("powershell.exe", [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      script,
    ]);
    return availableResult(parseNumber(stdout, "Bildschirmhelligkeit"), "windows-wmi");
  }

  async function setWindowsBrightness(percent) {
    const script = [
      `$value = [byte]${percent}`,
      "$method = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop",
      "$method = $method | Where-Object { $_.Active } | Select-Object -First 1",
      "if ($null -eq $method) { throw 'Windows meldet keinen steuerbaren integrierten Bildschirm.' }",
      "Invoke-CimMethod -InputObject $method -MethodName WmiSetBrightness -Arguments @{ Timeout = [uint32]0; Brightness = $value } -ErrorAction Stop | Out-Null",
    ].join("; ");
    await run("powershell.exe", [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      script,
    ]);
    return getWindowsBrightness();
  }

  async function getMacBrightness() {
    const { stdout } = await run("brightness", ["-l"]);
    const matches = Array.from(String(stdout).matchAll(/brightness\s+([0-9.]+)/gi));
    const value = matches.at(-1)?.[1];
    if (value === undefined) {
      throw new Error("Das macOS-Helligkeitswerkzeug lieferte keinen Wert.");
    }
    return availableResult(
      parseNumber(value, "Bildschirmhelligkeit") * 100,
      "macos-brightness",
    );
  }

  async function setMacBrightness(percent) {
    await run("brightness", [String(percent / 100)]);
    return getMacBrightness();
  }

  const controllerName =
    platform === "win32"
      ? "windows-wmi"
      : platform === "linux"
        ? "linux-backlight"
        : platform === "darwin"
          ? "macos-brightness"
          : "unsupported";

  async function get() {
    try {
      if (platform === "win32") return await getWindowsBrightness();
      if (platform === "linux") return await getLinuxBrightness();
      if (platform === "darwin") return await getMacBrightness();
      return unavailableResult(
        controllerName,
        "Dieses Betriebssystem bietet keinen unterstützten Helligkeitsregler.",
      );
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      return unavailableResult(
        controllerName,
        platform === "darwin"
          ? "Native Helligkeit ist nicht verfügbar. Installiere auf macOS optional das Werkzeug „brightness“."
          : detail || "Native Helligkeit ist nicht verfügbar.",
      );
    }
  }

  async function set(value) {
    const percent = normalizePercent(value);
    if (platform === "win32") return setWindowsBrightness(percent);
    if (platform === "linux") return setLinuxBrightness(percent);
    if (platform === "darwin") return setMacBrightness(percent);
    throw new Error(
      "Dieses Betriebssystem bietet keinen unterstützten Helligkeitsregler.",
    );
  }

  return { get, set };
}

const nativeBrightness = createNativeBrightnessController();

module.exports = {
  createNativeBrightnessController,
  nativeBrightness,
  normalizePercent,
};
