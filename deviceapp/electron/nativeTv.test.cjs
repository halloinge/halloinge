const assert = require("node:assert/strict");
const test = require("node:test");
const { createNativeTvController } = require("./nativeTv.cjs");

const powerOn = "\tPhysical Address           : 1.0.0.0\n    Received from TV (0):\n\tRaw: 0x04 0x90 0x00 (   )\n";
const standby = "Physical Address : 1.0.0.0\n\tRaw: 0x04 0x90 0x01";
const hdmi2 = "\tRaw: 0x8f 0x82 0x20 0x00";
const activate = "--active-source phys-addr=1.0.0.0";
const restore = "--set-stream-path phys-addr=2.0.0.0";

function fixture({ mode = "switch", power = powerOn, source = hdmi2, fail, env, platform = "linux" } = {}) {
  const commands = [], keys = [], logs = [];
  let send, stopped = false;
  const tv = createNativeTvController({
    env: { BALENA_KIOSK: "1", KIOSK_TV_MODE: mode, ...env }, platform,
    run: async args => {
      assert.deepEqual(args.slice(0, 3), ["--device", "/dev/cec0", "--show-raw"]);
      commands.push(args.slice(3).join(" "));
      if (fail && args.includes(fail)) throw new Error("test failure");
      if (args.includes("--give-device-power-status")) return power;
      if (args.includes("--request-active-source")) return source;
      return "";
    },
    watch: (_, onLine) => { send = onLine; return () => { stopped = true; }; },
    onKey: key => keys.push(key), pause: async () => {}, log: msg => logs.push(msg),
  });
  return { tv, commands, keys, logs, remote: line => send(line), stopped: () => stopped };
}

test("CEC is opt-in, Balena-only, restricted to configured adapters and boolean input", async () => {
  for (const options of [{ mode: "off" }, { mode: "true" }, { platform: "darwin" },
    { env: { BALENA_KIOSK: "0" } }, { env: { KIOSK_TV_ADAPTER: "--standby" } }]) {
    const { tv, commands } = fixture(options);
    await tv.setCallActive(true);
    await tv.setCallActive(false);
    assert.deepEqual(commands, []);
  }
  assert.throws(() => fixture().tv.setCallActive("--standby"), TypeError);
});

test("one snapshot per call, even when the call changes from ringing to active", async () => {
  const { tv, commands, stopped } = fixture();
  await tv.setCallActive(true);
  await tv.setCallActive(true);
  await tv.setCallActive(false);
  await tv.setCallActive(false);
  assert.equal(stopped(), true);
  assert.deepEqual(commands, ["--playback --no-rc-passthrough --to 0 --give-device-power-status",
    "--request-active-source", activate, restore]);
});

test("standby is directed only to the TV we woke explicitly", async () => {
  const { tv, commands } = fixture({ power: standby, mode: "wake" });
  await tv.setCallActive(true);
  await tv.setCallActive(false);
  assert.deepEqual(commands.slice(1), ["--to 0 --image-view-on", activate, "--to 0 --standby"]);
});

test("broadcast power reports retain the Pi logical address, manual standby cancels return", async () => {
  const power = powerOn.replace("0x04", "0x0f") + "\nTransmit from Playback Device 2 to TV (8 to 0):";
  const { tv, commands, remote, keys } = fixture({ power });
  await tv.setCallActive(true);
  remote("Raw: 0x08 0x44 0x00");
  remote("Raw: 0x0f 0x36");
  await tv.setCallActive(false);
  assert.deepEqual(keys, ["Enter"]);
  assert.equal(commands.at(-1), activate);
});

test("no switch during standby in switch mode or on unknown or transitional state", async () => {
  for (const power of [standby, powerOn.replace("0x00", "0x02"), "", powerOn.replace("1.0.0.0", "f.f.f.f")]) {
    const { tv, commands } = fixture({ power });
    await tv.setCallActive(true);
    await tv.setCallActive(false);
    assert.equal(commands.length, 1);
  }
});

test("TV tuner and unreported inputs use Inactive Source, own port stays selected", async () => {
  for (const source of ["", "Raw: 0x0f 0x82 0x00 0x00", "Raw: 0x4f 0x82 0x10 0x00"]) {
    const { tv, commands } = fixture({ source });
    await tv.setCallActive(true);
    await tv.setCallActive(false);
    assert.deepEqual(commands.slice(2), source.includes("0x10") ? [] :
      [activate, "--to 0 --inactive-source phys-addr=1.0.0.0"]);
  }
});

test("honors manual input changes, filters keys and suppresses held OK across acceptance", async () => {
  const { tv, remote, commands, keys } = fixture({ mode: "wake", power: standby });
  await tv.setCallActive(true);
  for (const bytes of ["14 44 00", "04 44 00", "04 44 00", "04 45", "04 44 03", "04 44 04",
    "04 44 0d", "04 44 40", "0f 86 30 00", "04 44 00"]) {
    remote("Raw: 0x" + bytes.split(" ").join(" 0x"));
  }
  await tv.setCallActive(false);
  remote("Raw: 0x04 0x44 0x00");
  assert.deepEqual(keys, ["Enter", "ArrowLeft", "ArrowRight", "Escape"]);
  assert.equal(commands.at(-1), activate);
});

test("a missed call during the probe and a failed switch leave no active session", async () => {
  const cancelled = fixture();
  const probe = cancelled.tv.setCallActive(true);
  await Promise.resolve();
  await cancelled.tv.setCallActive(false);
  await probe;
  assert.equal(cancelled.commands.includes(activate), false);
  const failed = fixture({ mode: "wake", power: standby, fail: "--active-source" });
  await failed.tv.setCallActive(true);
  assert.equal(failed.commands.at(-1), "--to 0 --standby");
  assert.equal(failed.logs.length, 1);
  assert.equal(failed.tv.active, false);
});
