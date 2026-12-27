const test = require("node:test");
const assert = require("node:assert/strict");
const { configureAudioRouting } = require("./balena/audio-routing.cjs");

function fixture(product = "Latitude 7320 Detachable", fail = false) {
  const values = { "rt714 ADC 22 Mux": "0", "rt714 ADC 23 Mux": "1" };
  const writes = [];
  return {
    values, writes,
    readFile: async path => path.endsWith("sys_vendor") ? "Dell Inc." : path.endsWith("product_name") ? product : " 2 [sofsoundwire   ]: sof-soundwire",
    run: async (command, args) => {
      assert.equal(command, "amixer"); assert.equal(args[1], "2");
      const name = args[3].slice(5);
      if (args[2] === "cset") {
        writes.push([name, args[4]]);
        if (fail && name.endsWith("23 Mux") && args[4] === "7") throw new Error("write failed");
        values[name] = args[4];
      }
      return { stdout: `Item #6 'DMIC3'\nItem #7 'DMIC4'\n: values=${values[name]}` };
    },
  };
}
test("only the verified Latitude model gets a routing override", async () => {
  const io = fixture("Another laptop");
  assert.equal(await configureAudioRouting(io), false); assert.deepEqual(io.writes, []);
});
test("selects digital inputs by control name on the discovered card, idempotently", async () => {
  const io = fixture();
  assert.equal(await configureAudioRouting(io), true);
  assert.deepEqual(Object.values(io.values), ["6", "7"]);
  await configureAudioRouting(io); assert.equal(io.writes.length, 2);
});
test("restores both previous selections when the second write fails", async () => {
  const io = fixture(undefined, true);
  await assert.rejects(configureAudioRouting(io), /write failed/);
  assert.deepEqual(Object.values(io.values), ["0", "1"]);
});
test("meter distinguishes quiet float audio from silence and bounds overloads", async () => {
  const { microphoneLevel } = await import("./debug/audioLevel.mjs");
  assert.equal(microphoneLevel(new Float32Array(2048)).value, 0);
  const quiet = microphoneLevel(new Float32Array([0.001, -0.001]));
  assert.ok(quiet.value > 0.3 && quiet.value < 0.4);
  assert.match(quiet.text, /Sehr leises Signal.*-60 dBFS/);
  assert.equal(microphoneLevel(new Float32Array([2, -2])).value, 1);
});
