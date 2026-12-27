const assert = require("node:assert/strict");
const test = require("node:test");
const {
  bluetoothAddressFromPulseName,
  createNativeAudioOutputController,
  normalizeBluetoothAddress,
  parseBluetoothDeviceList,
  parseBluetoothInfo,
  parseShortPulseObjects,
  preferredInternalSink,
} = require("./nativeAudioOutput.cjs");

test("normalizes and validates Bluetooth addresses", () => {
  assert.equal(
    normalizeBluetoothAddress("aa:bb:cc:dd:ee:ff"),
    "AA:BB:CC:DD:EE:FF",
  );
  assert.throws(() => normalizeBluetoothAddress("speaker; reboot"), /ungültig/);
});

test("parses discovered Bluetooth devices and their audio state", () => {
  const devices = parseBluetoothDeviceList(`
Device AA:BB:CC:DD:EE:FF Wohnzimmer Box
Device 11:22:33:44:55:66 Fitness Watch
`);
  assert.deepEqual(devices, [
    { address: "AA:BB:CC:DD:EE:FF", name: "Wohnzimmer Box" },
    { address: "11:22:33:44:55:66", name: "Fitness Watch" },
  ]);

  assert.deepEqual(
    parseBluetoothInfo(
      `
Device AA:BB:CC:DD:EE:FF (public)
  Name: Box
  Alias: Wohnzimmer Box
  Icon: audio-card
  Paired: yes
  Bonded: yes
  Trusted: yes
  Connected: yes
  UUID: Audio Sink (0000110b-0000-1000-8000-00805f9b34fb)
`,
      devices[0],
    ),
    {
      address: "AA:BB:CC:DD:EE:FF",
      name: "Wohnzimmer Box",
      paired: true,
      trusted: true,
      connected: true,
      audioCapable: true,
    },
  );
});

test("maps PulseAudio sinks to Bluetooth addresses and prefers an internal speaker", () => {
  const sinks = parseShortPulseObjects(`
0\talsa_output.platform-bcm2835_audio.analog-stereo\tmodule-alsa-card.c\ts16le 2ch 44100Hz\tSUSPENDED
1\tbluez_output.AA_BB_CC_DD_EE_FF.1\tmodule-bluez5-device.c\ts16le 2ch 48000Hz\tRUNNING
`);
  assert.equal(
    bluetoothAddressFromPulseName(sinks[1].name),
    "AA:BB:CC:DD:EE:FF",
  );
  assert.equal(
    preferredInternalSink(sinks, null),
    "alsa_output.platform-bcm2835_audio.analog-stereo",
  );
});

test("selects a paired Bluetooth sink and moves existing playback", async () => {
  const invocations = [];
  let defaultSink = "alsa_output.platform-bcm2835_audio.analog-stereo";
  const sinks = `
0\talsa_output.platform-bcm2835_audio.analog-stereo\tmodule-alsa-card.c\ts16le 2ch 44100Hz\tSUSPENDED
1\tbluez_output.AA_BB_CC_DD_EE_FF.1\tmodule-bluez5-device.c\ts16le 2ch 48000Hz\tRUNNING
`;
  const info = `
Device AA:BB:CC:DD:EE:FF (public)
  Alias: Wohnzimmer Box
  Icon: audio-card
  Paired: yes
  Trusted: yes
  Connected: yes
`;
  const controller = createNativeAudioOutputController({
    platform: "linux",
    run: async (file, args) => {
      invocations.push({ file, args });
      if (file === "pactl" && args[0] === "get-default-sink") {
        return { stdout: defaultSink };
      }
      if (file === "pactl" && args.join(" ") === "list short sinks") {
        return { stdout: sinks };
      }
      if (file === "pactl" && args[0] === "set-default-sink") {
        defaultSink = args[1];
        return { stdout: "" };
      }
      if (file === "pactl" && args.join(" ") === "list short sink-inputs") {
        return { stdout: "7\t0\t12\tprotocol-native.c\tfloat32le 2ch 48000Hz\n" };
      }
      if (file === "bluetoothctl" && args.includes("devices")) {
        return { stdout: "Device AA:BB:CC:DD:EE:FF Wohnzimmer Box\n" };
      }
      if (file === "bluetoothctl" && args.includes("info")) {
        return { stdout: info };
      }
      return { stdout: "" };
    },
  });

  const state = await controller.select("AA:BB:CC:DD:EE:FF");

  assert.equal(state.activeDeviceAddress, "AA:BB:CC:DD:EE:FF");
  assert.equal(state.selectedDeviceAddress, "AA:BB:CC:DD:EE:FF");
  assert.ok(
    invocations.some(
      ({ file, args }) =>
        file === "pactl" &&
        args.join(" ") ===
          "set-default-sink bluez_output.AA_BB_CC_DD_EE_FF.1",
    ),
  );
  assert.ok(
    invocations.some(
      ({ file, args }) =>
        file === "pactl" &&
        args.join(" ") ===
          "move-sink-input 7 bluez_output.AA_BB_CC_DD_EE_FF.1",
    ),
  );
});

test("prefers a real device name over a MAC-address alias", () => {
  const fallback = { address: "AA:BB:CC:DD:EE:FF", name: "AA-BB-CC-DD-EE-FF" };
  assert.equal(parseBluetoothInfo("Alias: AA-BB-CC-DD-EE-FF\nName: Sonos Roam 2", fallback).name, "Sonos Roam 2");
  assert.equal(parseBluetoothInfo("Alias: Wohnzimmer\nName: Sonos Roam 2", fallback).name, "Wohnzimmer");
  assert.equal(parseBluetoothInfo("Alias: AA:BB:CC:DD:EE:FF", { ...fallback, name: "Sonos Roam 2" }).name, "Sonos Roam 2");
});

function recoveryController({ profile, connected = true } = {}) {
  const address = "AA:BB:CC:DD:EE:FF";
  const internal = "alsa_output.internal.analog-stereo";
  const sink = "bluez_sink.AA_BB_CC_DD_EE_FF.a2dp_sink";
  let ready = false;
  let defaultSink = internal;
  const calls = [];
  const writes = [];
  const controller = createNativeAudioOutputController({
    platform: "linux",
    storagePath: "/test/audio.json",
    wait: async () => {},
    readFile: async () => JSON.stringify({ selectedAddress: null, internalSink: internal }),
    mkdir: async () => {},
    writeFile: async (_path, value) => writes.push(JSON.parse(value)),
    run: async (file, args) => {
      calls.push({ file, args });
      if (file === "bluetoothctl") {
        if (args.includes("info")) return { stdout: `Alias: Sonos Roam 2\nPaired: yes\nTrusted: yes\nConnected: ${connected ? "yes" : "no"}` };
        if (args.includes("devices")) return { stdout: `Device ${address} Sonos Roam 2` };
        if (args.includes("connect")) return { stdout: "Connection successful" };
        return { stdout: "" };
      }
      if (args.join(" ") === "list short sinks") return { stdout: `0 ${internal}\n${ready ? `1 ${sink}` : ""}` };
      if (args.join(" ") === "list short cards") return { stdout: "1 bluez_card.AA_BB_CC_DD_EE_FF" };
      if (args[0] === "get-default-sink") return { stdout: defaultSink };
      if (args[0] === "set-card-profile") {
        if (args[2] !== profile) throw new Error("No such entity");
        ready = true;
      }
      if (args[0] === "set-default-sink") defaultSink = args[1];
      return { stdout: "" };
    },
  });
  return { controller, calls, writes, address };
}

for (const profile of ["a2dp_sink", "a2dp-sink"]) {
  test(`recovers a connected speaker using ${profile} before saving selection`, async () => {
    const { controller, address, calls, writes } = recoveryController({ profile });
    const state = await controller.select(address);
    assert.equal(state.activeDeviceAddress, address);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].selectedAddress, address);
    const profiles = calls.filter(({ args }) => args[0] === "set-card-profile").map(({ args }) => args[2]);
    assert.deepEqual(profiles, profile === "a2dp_sink" ? ["a2dp_sink"] : ["a2dp_sink", "a2dp-sink"]);
  });
}

for (const connected of [true, false]) {
  test(`failed activation preserves saved output and cleans up only a new connection (${connected})`, async () => {
    const { controller, address, calls, writes } = recoveryController({ connected });
    await assert.rejects(controller.select(address), /Kopplungsmodus/);
    assert.deepEqual(writes, []);
    assert.equal((await controller.get()).selectedDeviceAddress, null);
    assert.equal(calls.some(({ args }) => args.includes("disconnect")), !connected);
    assert.equal(calls.some(({ args }) => args[0] === "set-default-sink"), false);
  });
}

test("pairing failures are reported even when bluetoothctl exits successfully", async () => {
  const calls = [];
  const controller = createNativeAudioOutputController({
    platform: "linux",
    run: async (file, args) => {
      calls.push({ file, args });
      if (file === "bluetoothctl") {
        if (args.includes("pair")) {
          assert.equal(args.includes("--timeout"), true);
          return { stdout: "AdvertisementMonitor path registered\nFailed to pair: org.bluez.Error.AuthenticationFailed" };
        }
        if (args.includes("info")) return { stdout: "Paired: no\nConnected: no" };
      }
      if (args.join(" ") === "list short sinks") return { stdout: "0 alsa_output.internal" };
      return { stdout: "" };
    },
  });
  await assert.rejects(controller.select("AA:BB:CC:DD:EE:FF"), /AuthenticationFailed/);
  assert.equal(calls.some(({ args }) => args.includes("connect") || args[0] === "set-card-profile"), false);
});

test("discovery stays bounded while read commands retain a process deadline", async () => {
  const calls = [];
  const controller = createNativeAudioOutputController({
    platform: "linux",
    run: async (file, args, timeout) => {
      calls.push({ file, args, timeout });
      return { stdout: "" };
    },
  });
  await controller.scan();
  const bluetooth = calls.filter(({ file }) => file === "bluetoothctl");
  assert.ok(bluetooth.length > 1);
  for (const { args, timeout } of bluetooth) {
    assert.ok(timeout > 0);
    assert.equal(args.includes("--timeout"), args.includes("scan"));
  }
});

for (const command of ["pair", "connect"]) {
  test(`${command} requires its own confirmation after advertisement registration`, async () => {
    const calls = [];
    const controller = createNativeAudioOutputController({
      platform: "linux",
      run: async (file, args) => {
        calls.push({ file, args });
        if (file === "bluetoothctl") {
          if (args.includes("info")) return { stdout: `Paired: ${command === "pair" ? "no" : "yes"}\nTrusted: yes\nConnected: no` };
          if (args.includes(command)) return { stdout: "AdvertisementMonitor path registered" };
        }
        if (args.join(" ") === "list short sinks") return { stdout: "0 alsa_output.internal" };
        return { stdout: "" };
      },
    });
    await assert.rejects(controller.select("AA:BB:CC:DD:EE:FF"), /nicht bestätigt/);
    assert.equal(calls.some(({ args }) => args[0] === "set-card-profile" || args[0] === "set-default-sink"), false);
  });
}
