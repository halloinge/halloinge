import assert from "node:assert/strict";
import test from "node:test";
import {
  audioLevel,
  applyAudioOutput,
  getAudioDevices,
  validateAudioSelection,
} from "./audioDevices";

test("meter distinguishes silence and signal, clamping loud input", () => {
  assert.equal(audioLevel(new Float32Array()), 0);
  assert.equal(audioLevel(new Float32Array(16)), 0);
  assert(audioLevel(new Float32Array([0.001, -0.001])) > 0);
  assert(
    audioLevel(new Float32Array([0.1])) > audioLevel(new Float32Array([0.01]))
  );
  assert.equal(audioLevel(new Float32Array([2, -2])), 1);
});

test("selected output is applied, unsupported explicit selections fail", async () => {
  const selected: string[] = [];
  await applyAudioOutput(
    {
      setSinkId: async (id) => {
        selected.push(id);
      },
    },
    "usb"
  );
  await applyAudioOutput({
    setSinkId: async (id) => {
      selected.push(id);
    },
  });
  assert.deepEqual(selected, ["usb", ""]);
  await applyAudioOutput({});
  await assert.rejects(applyAudioOutput({}, "usb"));
});

test("remote device IDs must exist on the device and missing selections are reported", async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      mediaDevices: {
        enumerateDevices: async () => [
          { kind: "audioinput", deviceId: "mic", label: "USB-Mikrofon" },
          { kind: "videoinput", deviceId: "camera", label: "Kamera" },
        ],
      },
    },
  });
  try {
    const state = await getAudioDevices("missing");
    assert.deepEqual(state.inputs, [
      { deviceId: "mic", label: "USB-Mikrofon" },
    ]);
    assert.match(state.message || "", /nicht verfügbar/);
    await validateAudioSelection("input", "mic");
    await validateAudioSelection("input", "");
    await assert.rejects(validateAudioSelection("input", "camera"));
    await assert.rejects(validateAudioSelection("input", "missing"));
  } finally {
    if (original) Object.defineProperty(globalThis, "navigator", original);
    else Reflect.deleteProperty(globalThis, "navigator");
  }
});
