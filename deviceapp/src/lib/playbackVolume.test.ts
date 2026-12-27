import assert from "node:assert/strict";
import test from "node:test";
import { playbackVolumePercent } from "./playbackVolume";

test("system audio is attenuated once, including after hardware volume changes", () => {
  for (const percent of [0, 5, 40, 60, 100]) {
    const resultingLevel = (playbackVolumePercent("system", percent, false) / 100) * (percent / 100);
    assert.equal(resultingLevel, percent / 100);
  }
  // OS mute is authoritative; the app must not keep a second mute latch.
  assert.equal(playbackVolumePercent("system", 40, true), 100);
});
test("browser fallback keeps its own volume and mute", () => {
  assert.equal(playbackVolumePercent("app", 40, false), 40);
  assert.equal(playbackVolumePercent("app", 40, true), 0);
  assert.equal(playbackVolumePercent("app", 0, false), 0);
});
test("pending system discovery cannot play at full volume", () => {
  assert.equal(playbackVolumePercent("system", 60, false, false), 0);
});
