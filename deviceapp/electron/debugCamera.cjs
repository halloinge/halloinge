const fs = require("node:fs/promises");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const execFileAsync = promisify(execFile);

function createDebugCamera({ readdir = fs.readdir, readlink = fs.readlink, run = execFileAsync } = {}) {
  async function get() {
    const drivers = new Set();
    for (const entry of await readdir("/sys/class/video4linux").catch(() => [])) {
      try {
        drivers.add(path.basename(await readlink(`/sys/class/video4linux/${entry}/device/driver/module`)));
      } catch { /* Some platform cameras do not expose a loadable module. */ }
    }
    return { drivers: [...drivers], reloadAvailable: drivers.has("uvcvideo") };
  }
  async function reload() {
    if (!(await get()).reloadAvailable) {
      throw new Error("Treiber-Neuladen ist für diese Kamera nicht verfügbar. Nutze „Kamera neu starten“ oder starte das Gerät neu.");
    }
    try {
      // No renderer-supplied module name; a busy driver is deliberately not forced.
      await run("modprobe", ["-r", "uvcvideo"], { timeout: 10_000 });
      await run("modprobe", ["uvcvideo"], { timeout: 10_000 });
    } catch {
      throw new Error("Kameratreiber konnte nicht neu geladen werden. Beende laufende Videoanrufe und versuche es erneut.");
    }
    return get();
  }
  return { get, reload };
}
module.exports = { createDebugCamera };
