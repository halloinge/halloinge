import assert from "node:assert/strict";
import test from "node:test";
import {
  getVoiceChatPlaybackGain,
  SCENARIO_VOICE_CHAT_GAIN_MULTIPLIER,
} from "./playbackGain";

test("boosts scenario voice chat while preserving normal playback gain", () => {
  assert.equal(getVoiceChatPlaybackGain(100, false), 1);
  assert.equal(
    getVoiceChatPlaybackGain(100, true),
    SCENARIO_VOICE_CHAT_GAIN_MULTIPLIER,
  );
  assert.equal(getVoiceChatPlaybackGain(40, true), 1.6);
});

test("keeps mute silent and clamps invalid volume values", () => {
  assert.equal(getVoiceChatPlaybackGain(0, true), 0);
  assert.equal(getVoiceChatPlaybackGain(-10, true), 0);
  assert.equal(
    getVoiceChatPlaybackGain(150, true),
    SCENARIO_VOICE_CHAT_GAIN_MULTIPLIER,
  );
  assert.equal(getVoiceChatPlaybackGain(Number.NaN, true), 0);
});
