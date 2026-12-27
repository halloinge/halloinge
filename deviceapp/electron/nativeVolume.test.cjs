const assert = require("node:assert/strict");
const test = require("node:test");
const { createNativeVolumeController } = require("./nativeVolume.cjs");
function fixture() {
  const state = { percent: 40, muted: false, sink: "speakers", fail: false };
  const writes = [];
  const controller = createNativeVolumeController({ platform: "linux", run: async (file, args) => {
    assert.equal(file, "pactl");
    if (state.fail) throw new Error("PulseAudio offline");
    if (args.join(" ") === "-f json info") return { stdout: JSON.stringify({ default_sink_name: state.sink }) };
    if (args.join(" ") === "-f json list sinks") return { stdout: JSON.stringify([{ name: state.sink, mute: state.muted, volume: { left: { value: state.percent / 100 * 65536 } } }]) };
    writes.push(args);
    assert.equal(args[1], state.sink);
    if (args[0] === "set-sink-volume") state.percent = Number.parseFloat(args[2]);
    else if (args[0] === "set-sink-mute") state.muted = args[2] === "1";
    else assert.fail(`Unexpected command: ${args}`);
    return { stdout: "" };
  } });
  return { controller, state, writes };
}
test("system state wins, hardware changes and output switches are read back", async () => {
  const { controller, state } = fixture();
  assert.equal((await controller.get()).percent, 40);
  state.percent = 75; state.sink = "bluetooth";
  assert.equal((await controller.apply({ action: "change", value: 10 })).percent, 85);
  state.muted = true;
  assert.equal((await controller.get()).muted, true);
  assert.equal((await controller.apply({ action: "unmute" })).muted, false);
});
test("rapid relative commands serialize and clamp; zero/unmute restores last audible level", async () => {
  const { controller, state } = fixture();
  await Promise.all(Array.from({ length: 8 }, () => controller.apply({ action: "change", value: 10 })));
  assert.equal(state.percent, 100);
  await controller.apply({ action: "set", value: 35 });
  await controller.apply({ action: "mute" });
  assert.equal(state.percent, 35);
  assert.equal(state.muted, true);
  await controller.apply({ action: "set", value: 0 });
  const restored = await controller.apply({ action: "unmute" });
  assert.equal(restored.percent, 35); assert.equal(restored.muted, false);
  await controller.apply({ action: "change", value: -100 });
  assert.equal(state.percent, 0); assert.equal(state.muted, true);
});
test("invalid or unavailable writes fail and later requests recover", async () => {
  const { controller, state, writes } = fixture();
  for (const input of [null, { action: "set", value: 101 }, { action: "set", value: "50" }, { action: "change", value: NaN }, { action: "shell" }, { action: "set", value: 50, sink: "other" }]) {
    await assert.rejects(controller.apply(input));
  }
  assert.equal(writes.length, 0);
  state.fail = true;
  await assert.rejects(controller.apply({ action: "set", value: 80 }));
  assert.equal(writes.length, 0);
  state.fail = false;
  assert.equal((await controller.apply({ action: "set", value: 80 })).percent, 80);
});
test("unsupported platforms do not execute commands", async () => {
  const controller = createNativeVolumeController({ platform: "darwin", run: () => assert.fail("Must not run") });
  assert.deepEqual(await controller.get(), { available: false });
  await assert.rejects(controller.apply({ action: "mute" }));
});
