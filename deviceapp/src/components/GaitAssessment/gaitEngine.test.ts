import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeGait,
  DEFAULT_GAIT_SETTINGS,
  gaitSample,
  parseGaitSettings,
  type GaitSample,
} from "./gaitEngine";
const meta = { id: "test", recordedAt: "2026-09-05T12:00:00Z" };
function walk(fps = 30, seconds = 10): GaitSample[] {
  return Array.from({ length: fps * seconds }, (_, i) => ({
    t: (i * 1000) / fps,
    signal: 0.18 * Math.sin((i / fps) * Math.PI * 2),
    root: 0.2 + (i / fps) * 0.03,
    size: 0.5,
    issue: null,
  }));
}
test("recovers 120 steps/min from a known 1 Hz left-right cycle", () => {
  const result = analyzeGait(walk(), DEFAULT_GAIT_SETTINGS, meta);
  assert.equal(result.status, "estimated");
  assert.ok(Math.abs(result.cadence! - 120) < 3);
  assert.ok(Math.abs(result.stepIntervalSeconds! - 0.5) < 0.02);
  assert.equal(result.intervalVariationPercent, null);
});
test("variable frame timestamps preserve cadence", () => {
  const result = analyzeGait(
    walk().filter((_, i) => i % 7 !== 0),
    DEFAULT_GAIT_SETTINGS,
    meta,
  );
  assert.equal(result.status, "estimated");
  assert.ok(Math.abs(result.cadence! - 120) < 3);
});
test("stationary person, stepping in place and tracking noise do not produce gait", () => {
  for (const samples of [
    walk().map((s) => ({ ...s, root: 0.5 })),
    walk().map((s) => ({ ...s, signal: s.signal / 30 })),
  ])
    assert.equal(
      analyzeGait(samples, DEFAULT_GAIT_SETTINGS, meta).cadence,
      null,
    );
});
test("turns and inadequate frame rates are rejected", () => {
  assert.equal(
    analyzeGait(walk(10), DEFAULT_GAIT_SETTINGS, meta).status,
    "insufficient",
  );
  const turning = walk().map((s) => ({
    ...s,
    root: 0.2 + (Math.min(s.t, 10000 - s.t) / 1000) * 0.03,
  }));
  assert.equal(
    analyzeGait(turning, DEFAULT_GAIT_SETTINGS, meta).status,
    "insufficient",
  );
});
test("occlusion and gaps cannot be interpolated into valid gait", () => {
  assert.equal(
    analyzeGait(
      walk().map((s, i) => ({ ...s, issue: i % 3 === 0 ? "hidden" : null })),
      DEFAULT_GAIT_SETTINGS,
      meta,
    ).cadence,
    null,
  );
  assert.equal(
    analyzeGait(
      walk().filter((s) => s.t < 2000 || s.t > 8000),
      DEFAULT_GAIT_SETTINGS,
      meta,
    ).cadence,
    null,
  );
});
test("duplicate or non-monotonic timestamps are rejected", () => {
  const frames = walk();
  frames[30].t = frames[29].t;
  assert.equal(analyzeGait(frames, DEFAULT_GAIT_SETTINGS, meta).cadence, null);
});
test("physical speed requires explicit manually timed reference distance", () => {
  assert.equal(analyzeGait(walk(), DEFAULT_GAIT_SETTINGS, meta).speed, null);
  const result = analyzeGait(
    walk(),
    { ...DEFAULT_GAIT_SETTINGS, distanceMeters: 4 },
    meta,
    { start: 1000, end: 6000 },
  );
  assert.equal(result.speed?.metersPerSecond, 0.8);
  assert.equal(result.speed?.method, "manual-markers");
});
test("validates remote settings strictly", () => {
  assert.deepEqual(
    parseGaitSettings(DEFAULT_GAIT_SETTINGS),
    DEFAULT_GAIT_SETTINGS,
  );
  for (const patch of [
    { durationSeconds: Infinity },
    { durationSeconds: 0 },
    { view: "3d" },
    { distanceMeters: -3 },
    { rawVideo: true },
  ])
    assert.throws(() =>
      parseGaitSettings({ ...DEFAULT_GAIT_SETTINGS, ...patch }),
    );
});
test("rejects missing feet, multiple people, nonfinite coordinates and image edges", () => {
  const landmarks = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.8,
    visibility: 0.95,
  }));
  landmarks[11].y = landmarks[12].y = 0.2;
  assert.equal(gaitSample(1, landmarks, 1, DEFAULT_GAIT_SETTINGS).issue, null);
  assert.ok(gaitSample(1, landmarks, 2, DEFAULT_GAIT_SETTINGS).issue);
  landmarks[31].visibility = 0.1;
  assert.ok(gaitSample(1, landmarks, 1, DEFAULT_GAIT_SETTINGS).issue);
  landmarks[31].visibility = 1;
  landmarks[31].x = 0.96;
  assert.ok(gaitSample(1, landmarks, 1, DEFAULT_GAIT_SETTINGS).issue);
  landmarks[31].x = NaN;
  assert.ok(gaitSample(1, landmarks, 1, DEFAULT_GAIT_SETTINGS).issue);
});
