/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import {
  configuredMovementCoachSpeechSettings,
  DEFAULT_MOVEMENT_COACH_SPEECH_SETTINGS,
} from "./movementCoachSpeechSettings";

test("uses the offline system voice by default", () => {
  assert.deepEqual(
    configuredMovementCoachSpeechSettings(null),
    DEFAULT_MOVEMENT_COACH_SPEECH_SETTINGS
  );
});

test("audio switches are independent of speech and survive disabled settings", () => {
  const settings = configuredMovementCoachSpeechSettings({
    speechEnabled: false,
    backgroundBeatEnabled: false,
    successSoundEnabled: true,
  });
  assert.equal(settings.backgroundBeatEnabled, false);
  assert.equal(settings.successSoundEnabled, true);
  assert.equal(settings.speechEnabled, false);
  assert.equal(configuredMovementCoachSpeechSettings({ successSoundEnabled: false }).successSoundEnabled, false);
});

test("keeps supported OpenAI movement coach speech settings", () => {
  assert.deepEqual(
    configuredMovementCoachSpeechSettings({
      speechEnabled: false,
      speechModel: "gpt-4o-mini-tts",
      speechVoice: "cedar",
      speakingSpeed: 1.1,
    }),
    {
      speechEnabled: false,
      backgroundBeatEnabled: true,
      successSoundEnabled: true,
      speechModel: "gpt-4o-mini-tts",
      speechVoice: "cedar",
      speakingSpeed: 1.1,
    }
  );
});

test("supports the low-latency and HD speech models", () => {
  assert.deepEqual(
    configuredMovementCoachSpeechSettings({
      speechModel: "tts-1-hd",
      speechVoice: "shimmer",
      speakingSpeed: 0.9,
    }),
    {
      speechEnabled: true,
      backgroundBeatEnabled: true,
      successSoundEnabled: true,
      speechModel: "tts-1-hd",
      speechVoice: "shimmer",
      speakingSpeed: 0.9,
    }
  );

  assert.equal(
    configuredMovementCoachSpeechSettings({
      speechModel: "tts-1",
      speechVoice: "marin",
    }).speechVoice,
    "nova"
  );
});

test("replaces unsupported values with safe defaults", () => {
  assert.deepEqual(
    configuredMovementCoachSpeechSettings({
      speechModel: "unknown",
      speechVoice: "unknown",
      speakingSpeed: 4,
    }),
    DEFAULT_MOVEMENT_COACH_SPEECH_SETTINGS
  );
});
