import assert from "node:assert/strict";
import test from "node:test";
import {
  createVoiceChatAudioConstraints,
  normalizeMicrophoneAutoGainControl,
  normalizeMicrophoneDeviceId,
  normalizeMicrophoneEchoCancellation,
  normalizeMicrophoneNoiseSuppression,
  normalizeRealtimeInputNoiseReduction,
  normalizeVadThreshold,
} from "./audioInputSettings";

test("normalizes voice input defaults and supported values", () => {
  assert.equal(normalizeMicrophoneEchoCancellation(undefined), true);
  assert.equal(normalizeMicrophoneNoiseSuppression(undefined), true);
  assert.equal(normalizeMicrophoneAutoGainControl(undefined), true);
  assert.equal(normalizeMicrophoneAutoGainControl(false), false);
  assert.equal(normalizeRealtimeInputNoiseReduction(undefined), "far_field");
  assert.equal(
    normalizeRealtimeInputNoiseReduction("near_field"),
    "near_field",
  );
  assert.equal(normalizeRealtimeInputNoiseReduction("invalid"), "far_field");
});

test("normalizes the VAD threshold to supported steps and bounds", () => {
  assert.equal(normalizeVadThreshold(undefined), 0.5);
  assert.equal(normalizeVadThreshold(0.63), 0.65);
  assert.equal(normalizeVadThreshold(0), 0.1);
  assert.equal(normalizeVadThreshold(1), 0.9);
});

test("creates browser audio constraints with an optional exact device", () => {
  assert.deepEqual(
    createVoiceChatAudioConstraints({
      microphoneDeviceId: " microphone-1 ",
      microphoneEchoCancellation: false,
      microphoneNoiseSuppression: true,
      microphoneAutoGainControl: true,
    }),
    {
      channelCount: 1,
      sampleRate: 16000,
      echoCancellation: false,
      noiseSuppression: true,
      autoGainControl: true,
      deviceId: { exact: "microphone-1" },
    },
  );

  assert.equal(normalizeMicrophoneDeviceId("  "), "");
  assert.equal(
    Object.hasOwn(
      createVoiceChatAudioConstraints(
        { microphoneDeviceId: "microphone-1" },
        false,
      ),
      "deviceId",
    ),
    false,
  );
});
