const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const HELPER_FILENAME = "OMAT-Wifi-Helper.ps1";
const HELPER_BASE_URL = "http://127.0.0.1:17837/v1";
const ALLOWED_PATHS = new Set(["/networks", "/connect"]);

function createWindowsDeviceHelper(options = {}) {
  const platform = options.platform || process.platform;
  const appPath = options.appPath || "";
  const resourcesPath = options.resourcesPath || process.resourcesPath || "";
  const packaged = options.packaged === true;
  const allowedOrigin = options.allowedOrigin || "";
  const fileExists = options.fileExists || fs.existsSync;
  const spawnProcess = options.spawnProcess || spawn;
  const requestFetch = options.requestFetch || globalThis.fetch;
  const wait =
    options.wait ||
    ((milliseconds) =>
      new Promise((resolve) => setTimeout(resolve, milliseconds)));
  let childProcess = null;

  function scriptPath() {
    return packaged
      ? path.join(resourcesPath, "helpers", HELPER_FILENAME)
      : path.resolve(appPath, "..", "windows-kiosk", HELPER_FILENAME);
  }

  function start() {
    if (platform !== "win32") return false;
    if (childProcess && childProcess.exitCode === null) return true;
    if (!/^https:\/\/[^/]+$/i.test(allowedOrigin)) {
      throw new Error(
        "Der Windows-Geräte-Helper benötigt eine sichere HTTPS-App-Adresse."
      );
    }

    const helperPath = scriptPath();
    if (!fileExists(helperPath)) {
      throw new Error(`Der Windows-Geräte-Helper fehlt: ${helperPath}`);
    }

    childProcess = spawnProcess(
      "powershell.exe",
      [
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-WindowStyle",
        "Hidden",
        "-File",
        helperPath,
        "-AllowedOrigin",
        allowedOrigin,
      ],
      {
        stdio: "ignore",
        windowsHide: true,
      }
    );
    childProcess.once("error", (error) => {
      console.error("Could not start the Windows device helper:", error);
    });
    childProcess.once("exit", () => {
      childProcess = null;
    });
    return true;
  }

  function stop() {
    const runningProcess = childProcess;
    childProcess = null;
    if (runningProcess && runningProcess.exitCode === null) {
      runningProcess.kill();
    }
  }

  async function request(pathname, init = {}) {
    if (platform !== "win32") {
      throw new Error("Native WLAN-Steuerung ist nur unter Windows verfügbar.");
    }
    if (!ALLOWED_PATHS.has(pathname)) {
      throw new Error("Diese Geräte-Helper-Funktion ist nicht erlaubt.");
    }
    start();

    let lastError = null;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2_500);
      let responseReceived = false;
      try {
        const response = await requestFetch(`${HELPER_BASE_URL}${pathname}`, {
          ...init,
          headers: {
            ...init.headers,
            Origin: allowedOrigin,
          },
          signal: controller.signal,
        });
        responseReceived = true;
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          const message = payload?.message || payload?.error;
          throw new Error(
            typeof message === "string" && message
              ? message
              : "Der Windows-Geräte-Helper konnte die Anfrage nicht ausführen."
          );
        }
        return payload;
      } catch (error) {
        lastError = error;
        if (responseReceived) throw error;
        if (attempt < 4) await wait(250);
      } finally {
        clearTimeout(timeout);
      }
    }
    const detail =
      lastError instanceof Error && lastError.name !== "AbortError"
        ? ` (${lastError.message})`
        : "";
    throw new Error(
      `Der integrierte Windows-WLAN-Helfer ist nicht erreichbar${detail}.`
    );
  }

  return { request, scriptPath, start, stop };
}

module.exports = {
  HELPER_BASE_URL,
  HELPER_FILENAME,
  createWindowsDeviceHelper,
};
