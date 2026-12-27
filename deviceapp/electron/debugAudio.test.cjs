const test = require("node:test");
const assert = require("node:assert/strict");
const { createDebugAudio, tonePcm } = require("./debugAudio.cjs");
const { createDebugCamera } = require("./debugCamera.cjs");
const raw = { name: "alsa_output.test", description: "Test-Lautsprecher", channel_map: "front-left,front-right", volume: { "front-left": { value_percent: "45%" }, "front-right": { value_percent: "45%" } }, ports: [{ name: "analog-output-speaker", description: "Lautsprecher", availability: "available" }], active_port: "analog-output-speaker" };
test("test signal is finite and isolates left/right channels", () => {
  for (const channel of [0, 1]) {
    const pcm = tonePcm(2, channel);
    assert.equal(pcm.length, 48000 * 2 * 2);
    let nonzero = false;
    for (let frame = 0; frame < 48000; frame++) {
      assert.equal(pcm.readInt16LE((frame * 2 + (1 - channel)) * 2), 0);
      const sample = pcm.readInt16LE((frame * 2 + channel) * 2);
      if (sample) nonzero = true;
      assert.ok(Math.abs(sample) <= 3933);
    }
    assert.equal(nonzero, true);
  }
});
test("audio control validates current devices, ports and volume before changing hardware", async () => {
  const calls = [];
  const audio = createDebugAudio({ readFile: async () => "", run: async (file, args) => {
    calls.push([file, args]);
    if (args.includes("info")) return { stdout: JSON.stringify({ default_sink_name: raw.name }) };
    return { stdout: JSON.stringify(args.includes("sinks") ? [raw] : []) };
  } });
  const result = await audio.get();
  assert.equal(result.sinks[0].percent, 45);
  assert.deepEqual(result.sinks[0].channels, ["front-left", "front-right"]);
  await assert.rejects(audio.volume({ kind: "sink", id: raw.name, percent: 101 }), /zwischen/);
  await assert.rejects(audio.volume({ kind: "sink", id: "$(reboot)", percent: 50 }), /nicht mehr verfügbar/);
  await assert.rejects(audio.port({ id: raw.name, port: "unknown" }), /nicht verfügbar/);
  assert.equal(calls.some(([, args]) => args[0].startsWith("set-")), false);
  await audio.volume({ kind: "sink", id: raw.name, percent: 0 });
  assert.ok(calls.some(([, args]) => args.join(" ") === `set-sink-mute ${raw.name} 1`));
});
test("camera driver repair supports only detected USB module and never forces unload", async () => {
  const calls = [];
  const camera = createDebugCamera({ readdir: async () => ["video0"], readlink: async () => "/sys/module/uvcvideo", run: async (...args) => calls.push(args) });
  assert.equal((await camera.get()).reloadAvailable, true);
  await camera.reload();
  assert.deepEqual(calls.map(call => call.slice(0, 2)), [["modprobe", ["-r", "uvcvideo"]], ["modprobe", ["uvcvideo"]]]);
  const unsupported = createDebugCamera({ readdir: async () => ["video0"], readlink: async () => "/sys/module/intel_ipu6", run: () => assert.fail("must not call") });
  assert.equal((await unsupported.get()).reloadAvailable, false);
  await assert.rejects(unsupported.reload(), /nicht verfügbar/);
});

test("SoundWire microphone boost is detected without a Mic word in the ALSA label", async () => {
  const writes = [];
  const audio = createDebugAudio({ readFile: async () => " 0 [sofsoundwire ]: sof-soundwire\n", run: async (file, args) => {
    if (file === "pactl") return { stdout: args.includes("info") ? "{}" : "[]" };
    if (args.includes("controls")) return { stdout: "numid=25,iface=MIXER,name='rt714 FU0C Boost'\nnumid=30,iface=MIXER,name='Speaker Boost'" };
    if (args.includes("cget")) return { stdout: "; type=INTEGER,access=rw---R--,values=8,min=0,max=3,step=0\n : values=2,2,2,2,2,2,2,2" };
    writes.push(args); return { stdout: "" };
  } });
  assert.deepEqual((await audio.get()).boosts, [{ card: 0, id: 25, label: "Karte 0: rt714 FU0C Boost", min: 0, max: 3, value: 2 }]);
  await assert.rejects(audio.boost({ card: 0, id: 25, value: 4 }), /zwischen/);
  await audio.boost({ card: 0, id: 25, value: 1 });
  assert.deepEqual(writes, [["-c", "0", "cset", "numid=25", "1"]]);
});
