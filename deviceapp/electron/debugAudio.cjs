const fs = require("node:fs/promises");
const { execFile, spawn } = require("node:child_process");
const { promisify } = require("node:util");
const execFileAsync = promisify(execFile);

function bounded(value, min, max) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`Wert muss zwischen ${min} und ${max} liegen.`);
  }
  return Math.round(value);
}

function describeDevice(device) {
  const volumes = Object.values(device.volume || {}).map(v => Number.parseFloat(v.value_percent));
  const channels = Array.isArray(device.channel_map) ? device.channel_map : String(device.channel_map || "mono").split(",");
  return {
    id: device.name, label: device.description || device.name, channels,
    percent: volumes.length ? Math.round(volumes.reduce((a, b) => a + b, 0) / volumes.length) : null,
    muted: device.mute === true, port: device.active_port,
    ports: (device.ports || []).map(p => ({ id: p.name, label: p.description || p.name, available: p.availability !== "not available" })),
  };
}

// A quiet, finite test signal. Only the selected channel receives samples.
function tonePcm(channels, channel, seconds = 1) {
  bounded(channels, 1, 32);
  bounded(channel, 0, channels - 1);
  const frames = Math.round(48_000 * seconds);
  const buffer = Buffer.alloc(frames * channels * 2);
  for (let frame = 0; frame < frames; frame++) {
    const envelope = Math.min(1, frame / 480, (frames - frame - 1) / 480);
    const sample = Math.round(32767 * 0.12 * envelope * Math.sin(2 * Math.PI * (channel % 2 ? 600 : 400) * frame / 48_000));
    buffer.writeInt16LE(sample, (frame * channels + channel) * 2);
  }
  return buffer;
}

function createDebugAudio(options = {}) {
  const run = options.run || ((file, args) => execFileAsync(file, args, { timeout: 8_000, maxBuffer: 2 * 1024 * 1024, env: { ...process.env, LC_ALL: "C" } }));
  const launch = options.spawn || spawn;
  const readFile = options.readFile || fs.readFile;
  let generation = 0;
  let playing = null;
  async function list(kind) {
    const { stdout } = await run("pactl", ["-f", "json", "list", kind]);
    return JSON.parse(stdout).map(describeDevice);
  }
  async function boosts() {
    try {
      const cards = String(await readFile("/proc/asound/cards", "utf8")).matchAll(/^\s*(\d+)\s+\[/gm);
      const found = [];
      for (const match of cards) {
        const card = Number(match[1]);
        const { stdout } = await run("amixer", ["-c", String(card), "controls"]);
        for (const control of String(stdout).matchAll(/numid=(\d+),iface=MIXER,name='([^']*(?:Mic|Capture)[^']*Boost[^']*|rt7\d{2} FU[0-9A-F]{2} Boost)'/gi)) {
          const id = Number(control[1]);
          const result = await run("amixer", ["-c", String(card), "cget", `numid=${id}`]);
          const range = /min=(\d+),max=(\d+)/.exec(result.stdout);
          const value = /: values=(\d+)/.exec(result.stdout);
          if (range && value) found.push({ card, id, label: `Karte ${card}: ${control[2]}`, min: Number(range[1]), max: Number(range[2]), value: Number(value[1]) });
        }
      }
      return found;
    } catch { return []; }
  }
  async function get() {
    const [sinks, sources, info, micBoosts] = await Promise.all([
      list("sinks"), list("sources"), run("pactl", ["-f", "json", "info"]), boosts(),
    ]);
    return { sinks, sources: sources.filter(s => !s.id.endsWith(".monitor")), defaultSink: JSON.parse(info.stdout).default_sink_name, boosts: micBoosts };
  }
  async function device(kind, id) {
    if (!["sink", "source"].includes(kind) || typeof id !== "string") throw new Error("Ungültiges Audiogerät.");
    const result = (await list(`${kind}s`)).find(d => d.id === id);
    if (!result || id.startsWith("-")) throw new Error("Audiogerät ist nicht mehr verfügbar.");
    return result;
  }
  async function volume({ kind, id, percent }) {
    const value = bounded(percent, 0, 100);
    await device(kind, id);
    await run("pactl", [`set-${kind}-volume`, id, `${value}%`]);
    await run("pactl", [`set-${kind}-mute`, id, value === 0 ? "1" : "0"]);
    return get();
  }
  async function port({ id, port }) {
    const target = await device("sink", id);
    if (!target.ports.some(p => p.id === port && p.available)) throw new Error("Audioanschluss ist nicht verfügbar.");
    await run("pactl", ["set-sink-port", id, port]);
    return get();
  }
  async function boost({ card, id, value }) {
    const control = (await boosts()).find(b => b.card === card && b.id === id);
    if (!control) throw new Error("Dieses Mikrofon bietet keinen regelbaren Hardware-Boost.");
    await run("amixer", ["-c", String(card), "cset", `numid=${id}`, String(bounded(value, control.min, control.max))]);
    return get();
  }
  function stop() {
    generation++;
    playing?.kill("SIGTERM");
    playing = null;
  }
  async function play({ id, channel }) {
    stop();
    const current = generation;
    const sink = await device("sink", id);
    if (current !== generation) return;
    const channelCount = bounded(sink.channels.length, 1, 32);
    let tests;
    if (channel === "all") tests = Array.from({ length: channelCount }, (_, i) => i);
    else if (channel === "stereo") tests = ["stereo"];
    else tests = [bounded(channel, 0, channelCount - 1)];
    for (const index of tests) {
      if (current !== generation) return;
      let pcm;
      if (index === "stereo") {
        pcm = tonePcm(channelCount, 0);
        if (channelCount > 1) {
          const right = tonePcm(channelCount, 1);
          for (let offset = 0; offset < pcm.length; offset += 2) pcm.writeInt16LE(pcm.readInt16LE(offset) + right.readInt16LE(offset), offset);
        }
      } else pcm = tonePcm(channelCount, index);
      await new Promise((resolve, reject) => {
        const child = launch("paplay", ["--raw", "--format=s16le", "--rate=48000", `--channels=${channelCount}`, `--channel-map=${sink.channels.join(",")}`, `--device=${sink.id}`, "--client-name=OMAT-Diagnose"], { stdio: ["pipe", "ignore", "ignore"] });
        playing = child;
        const timer = setTimeout(() => child.kill("SIGTERM"), 5_000);
        child.once("error", () => { clearTimeout(timer); reject(new Error("Testton konnte nicht gestartet werden.")); });
        child.once("close", code => {
          clearTimeout(timer);
          if (playing === child) playing = null;
          if (code === 0 || current !== generation) resolve();
          else reject(new Error("Audioausgabe konnte den Testton nicht abspielen."));
        });
        child.stdin.on("error", () => {});
        child.stdin.end(pcm);
      });
    }
  }
  return { get, volume, port, boost, play, stop };
}
module.exports = { createDebugAudio, describeDevice, tonePcm, bounded };
