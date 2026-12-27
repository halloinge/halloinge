const { execFile } = require("node:child_process");
const { promisify } = require("node:util");

function createNativeVolumeController({ platform = process.platform, run = promisify(execFile) } = {}) {
  let queue = Promise.resolve();
  let lastAudible = 60;
  const call = async args => (await run("pactl", args, { encoding: "utf8", timeout: 3000, maxBuffer: 1024 * 1024 })).stdout;
  async function read() {
    if (platform !== "linux") return { available: false };
    const info = JSON.parse(await call(["-f", "json", "info"]));
    const sinks = JSON.parse(await call(["-f", "json", "list", "sinks"]));
    const sink = sinks.find(item => item.name === info.default_sink_name);
    const values = Object.values(sink?.volume || {}).map(item => item.value / 65536 * 100);
    if (!sink || !values.length || values.some(value => !Number.isFinite(value))) throw new Error("Audioausgabe nicht erreichbar.");
    const percent = Math.max(0, Math.min(100, Math.round(values.reduce((a, b) => a + b, 0) / values.length)));
    if (percent > 0) lastAudible = percent;
    return { available: true, percent, muted: sink.mute === true, sink: sink.name };
  }
  function serialized(action) {
    const result = queue.then(action);
    queue = result.catch(() => {});
    return result;
  }
  return {
    get: () => serialized(read),
    apply: input => serialized(async () => {
      if (!input || !["set", "change", "mute", "unmute"].includes(input.action) ||
          Object.keys(input).some(key => !["action", "value"].includes(key)) ||
          (["mute", "unmute"].includes(input.action) && "value" in input) ||
          (["set", "change"].includes(input.action) && (typeof input.value !== "number" || !Number.isFinite(input.value) ||
            input.value > 100 || input.value < (input.action === "set" ? 0 : -100)))) {
        throw new Error("Ungültige Lautstärke.");
      }
      const current = await read();
      if (!current.available) throw new Error("Systemlautstärke nicht verfügbar.");
      const percent = input.action === "set" ? input.value : input.action === "change" ? current.percent + input.value
        : input.action === "unmute" ? current.percent || lastAudible : current.percent;
      const bounded = Math.max(0, Math.min(100, Math.round(percent)));
      await call(["set-sink-volume", current.sink, `${bounded}%`]);
      await call(["set-sink-mute", current.sink, input.action === "mute" || bounded === 0 ? "1" : "0"]);
      return read();
    }),
  };
}
module.exports = { createNativeVolumeController };
