/* global __dirname, setInterval, clearInterval */
const fs = require("node:fs/promises");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");

function createNativeSmsController({ storagePath, platform = process.platform, helperPath = path.join(__dirname, "balena", "sms.py"), run = promisify(execFile), now = Date.now } = {}) {
  let messages = [];
  let loaded = false;
  let pending;
  let timer;
  let status = "unavailable";
  let checkedAt = null;
  let lastPoll = -Infinity;
  const valid = value => value && /^[a-f0-9]{64}$/.test(value.id) && typeof value.sender === "string" && value.sender.length <= 160 &&
    typeof value.text === "string" && value.text.length <= 8192 && (value.receivedAt === null || typeof value.receivedAt === "string");
  const snapshot = () => ({ status, checkedAt, messages });

  async function refresh() {
    if (platform !== "linux") return snapshot();
    if (pending) return pending;
    if (loaded && now() - lastPoll < 10_000) return snapshot();
    pending = (async () => {
      if (!loaded) {
        try { messages = JSON.parse(await fs.readFile(storagePath, "utf8")).filter(valid).slice(0, 100); }
        catch { /* First start or unreadable archive: the modem remains authoritative. */ }
        loaded = true;
      }
      try {
        const { stdout } = await run("python3", [helperPath], { timeout: 15_000, maxBuffer: 4 * 1024 * 1024 });
        const value = JSON.parse(stdout);
        if (!["available", "unavailable", "error"].includes(value.status) || !Array.isArray(value.messages)) throw new Error();
        status = value.status;
        checkedAt = new Date(now()).toISOString();
        const merged = new Map(messages.map(entry => [entry.id, entry]));
        for (const entry of value.messages.filter(valid)) {
          merged.set(entry.id, { ...entry, receivedAt: entry.receivedAt && Number.isFinite(Date.parse(entry.receivedAt)) ? entry.receivedAt : null,
            firstSeenAt: merged.get(entry.id)?.firstSeenAt || checkedAt });
        }
        const next = [...merged.values()].sort((a, b) => Date.parse(b.receivedAt || b.firstSeenAt) - Date.parse(a.receivedAt || a.firstSeenAt)).slice(0, 100);
        if (JSON.stringify(next) !== JSON.stringify(messages)) {
          await fs.mkdir(path.dirname(storagePath), { recursive: true });
          const temporary = `${storagePath}.tmp`;
          await fs.writeFile(temporary, JSON.stringify(next), { mode: 0o600 });
          await fs.rename(temporary, storagePath);
          messages = next;
        }
      } catch {
        // No command errors or SMS content in logs/IPC errors; keep the archive.
        status = "error";
      }
      lastPoll = now();
      return snapshot();
    })().finally(() => { pending = null; });
    return pending;
  }

  // Keep telemetry comfortably below the existing 128 KiB WebSocket limit.
  async function summary() {
    const value = await refresh();
    const selected = [];
    let bytes = 0;
    for (const original of value.messages) {
      const entry = Buffer.byteLength(JSON.stringify(original)) > 20_000
        ? { ...original, text: original.text.slice(0, 3000), truncated: true } : original;
      const size = Buffer.byteLength(JSON.stringify(entry));
      if (selected.length >= 20 || bytes + size > 24_000) break;
      selected.push(entry); bytes += size;
    }
    return { ...value, messages: selected, total: value.messages.length };
  }
  return {
    get: refresh, summary,
    start() { if (platform !== "linux" || timer) return; void refresh(); timer = setInterval(() => void refresh(), 15_000); timer.unref?.(); },
    stop() { clearInterval(timer); timer = null; },
  };
}
module.exports = { createNativeSmsController };
