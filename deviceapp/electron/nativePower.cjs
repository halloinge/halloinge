const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

function createNativePowerController(options = {}) {
  const enabled = options.enabled ?? (process.platform === "linux" && process.env.BALENA_KIOSK === "1");
  const directory = options.directory || process.env.ELECTRON_USER_DATA_DIR || "/data/electron";
  const runtime = options.runtime || process.env.XDG_RUNTIME_DIR || "/tmp/avatarmediki-electron-runtime";
  const unavailable = { available: false, mode: "suspend", screenOffAvailable: false, screenOff: false };
  const commandFile = path.join(runtime, "display-command.json");
  const commandTimeout = options.commandTimeout ?? 3000;
  let commandQueue = Promise.resolve();
  async function readState() {
    const state = JSON.parse(await fs.readFile(path.join(runtime, "power-state.json"), "utf8"));
    if (!Number.isFinite(state.updatedAt) || Math.abs(Date.now() - state.updatedAt) > 10_000) throw new Error("Stale power helper");
    return state;
  }
  async function get() {
    if (!enabled) return unavailable;
    try {
      const state = await readState();
      let mode = "suspend";
      try { mode = JSON.parse(await fs.readFile(path.join(directory, "power-settings.json"), "utf8")).mode; }
      catch (error) { if (error.code !== "ENOENT") throw error; }
      if (!["suspend", "screen-off"].includes(mode)) return unavailable;
      return { available: state.available === true, mode, screenOffAvailable: state.screenOffAvailable === true,
        touchWakeAvailable: state.touchWakeAvailable === true, screenOff: state.screenOff === true };
    } catch { return unavailable; }
  }
  async function setMode(mode) {
    if (!["suspend", "screen-off"].includes(mode)) throw new Error("Ungültige Einstellung für den Ein/Aus-Taster.");
    const state = await get();
    if (!state.available) throw new Error("Die Steuerung des Ein/Aus-Tasters ist gerade nicht erreichbar.");
    if (mode === "screen-off" && !state.screenOffAvailable) throw new Error("Dieser Bildschirm kann nicht separat ausgeschaltet werden.");
    await fs.mkdir(directory, { recursive: true });
    const target = path.join(directory, "power-settings.json");
    const temporary = `${target}.${randomUUID()}.tmp`;
    try {
      await fs.writeFile(temporary, `${JSON.stringify({ mode })}\n`, { mode: 0o600 });
      await fs.rename(temporary, target);
    } finally { await fs.rm(temporary, { force: true }); }
    return { ...state, mode };
  }
  function setScreenOff(off) {
    if (typeof off !== "boolean") return Promise.reject(new Error("Ungültiger Bildschirmzustand."));
    const apply = async () => {
      const state = await get();
      if (!state.touchWakeAvailable || (off && !state.screenOffAvailable))
        throw new Error("Die Bildschirmsteuerung ist gerade nicht verfügbar.");
      const id = randomUUID();
      const temporary = `${commandFile}.${id}.tmp`;
      const deadline = Date.now() + commandTimeout;
      await fs.mkdir(runtime, { recursive: true });
      try {
        await fs.writeFile(temporary, JSON.stringify({ id, off, deadline }), { mode: 0o600 });
        await fs.rename(temporary, commandFile);
        while (Date.now() < deadline) {
          const current = await readState();
          if (current.displayCommand?.id === id) {
            if (!current.displayCommand.ok) throw new Error("Der Bildschirm konnte nicht umgeschaltet werden.");
            return get();
          }
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        throw new Error("Die Bildschirmsteuerung antwortet nicht.");
      } finally {
        await fs.rm(temporary, { force: true });
        // Commands are serialized; never leave a timed-out request for a
        // restarting helper to execute later.
        await fs.rm(commandFile, { force: true });
      }
    };
    const result = commandQueue.then(apply, apply);
    commandQueue = result.catch(() => {});
    return result;
  }
  return { get, setMode, setScreenOff };
}
module.exports = { createNativePowerController };
