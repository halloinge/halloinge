const fs = require("node:fs/promises");
const { spawn } = require("node:child_process");

function createSystemKeyboard({ enabled, onGeometry = () => {}, file = "/data/keyboard-preference.json", spawnKeyboard = () => spawn("python3", ["-u", "/app/balena/onscreen-keyboard.py"], { stdio: ["pipe", "pipe", "inherit"] }) }) {
  let geometry = { visible: false, top: 0 };
  let context = {};
  function resetGeometry() { geometry = { visible: false, top: 0 }; onGeometry(geometry); }
  let preference = "auto";
  let child = null;
  let retry = null;
  let disposed = false;
  let changing = false;
  let stopping = false;
  const wantsSystem = () => enabled && !disposed && !stopping && preference !== "web";
  function start() {
    if (!wantsSystem() || child) return;
    const process = spawnKeyboard();
    child = process;
    let buffer = '';
    process.stdout?.on('data', chunk => {
      if (child !== process || disposed) return;
      buffer += chunk.toString();
      if (buffer.length > 16384) { buffer = ''; return; }
      let end;
      while ((end = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, end); buffer = buffer.slice(end + 1);
        try {
          const message = JSON.parse(line);
          if (message.event === 'geometry' && typeof message.visible === 'boolean'
              && Number.isFinite(message.top) && message.top >= 0 && message.top <= 32768) {
            geometry = { visible: message.visible, top: message.top }; onGeometry(geometry);
          }
        } catch { /* Onboard diagnostics are not protocol messages. */ }
      }
    });
    process.stdin?.on('error', () => {}); // Process may exit while a field changes.
    process.stdin?.write(JSON.stringify(context) + '\n');
    const exited = () => {
      if (child !== process) return;
      child = null;
      resetGeometry();
      if (wantsSystem()) retry = setTimeout(start, 2000);
    };
    process.once("exit", exited);
    process.once("error", error => { console.error("System keyboard:", error); exited(); });
  }
  async function stop() {
    clearTimeout(retry);
    if (!child) return;
    const process = child;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        process.kill("SIGKILL");
      }, 3000);
      const deadline = setTimeout(() => { clearTimeout(timer); reject(new Error("Tastatur konnte nicht beendet werden.")); }, 6000);
      process.once("exit", () => { clearTimeout(timer); clearTimeout(deadline); resolve(); });
      process.kill("SIGTERM");
    });
  }
  return {
    async initialize() {
      if (!enabled) return;
      try {
        const value = JSON.parse(await fs.readFile(file, "utf8"));
        if (["auto", "web", "system"].includes(value)) preference = value;
      } catch (error) { if (error.code !== "ENOENT") console.warn("Keyboard preference reset to automatic."); }
      start();
    },
    getPreference: () => preference,
    getGeometry: () => geometry,
    setContext(value) {
      // Fixed metadata allowlists; no text, URLs, selectors or executable code.
      const allowed = (value, options, fallback = '') => options.includes(value) ? value : fallback;
      context = {
        type: allowed(value?.type, ['text', 'search', 'email', 'url', 'tel', 'number', 'password'], 'text'),
        inputMode: allowed(value?.inputMode, ['text', 'search', 'email', 'url', 'tel', 'numeric', 'decimal']),
        action: allowed(value?.action, ['enter', 'done', 'go', 'next', 'previous', 'search', 'send']),
        multiline: value?.multiline === true,
      };
      if (child?.stdin?.writable) child.stdin.write(JSON.stringify(context) + '\n');
    },
    async setPreference(value) {
      if (!enabled || !["auto", "web", "system"].includes(value) || changing) throw new Error("Ungültige Tastaturauswahl.");
      changing = true;
      const previous = preference;
      stopping = value === "web";
      try {
        if (value === "web") await stop();
        await fs.writeFile(file + ".tmp", JSON.stringify(value), { mode: 0o600 });
        await fs.rename(file + ".tmp", file);
        preference = value;
      } catch (error) {
        preference = previous;
        throw error;
      } finally { changing = false; stopping = false; start(); }
    },
    dispose() { resetGeometry(); disposed = true; clearTimeout(retry); child?.kill("SIGTERM"); },
  };
}
module.exports = { createSystemKeyboard };
