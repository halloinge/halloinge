import assert from "node:assert/strict";
import test from "node:test";
import { longExposureFrames, previewOverlays } from "./intakePreviews";
const start = Date.parse("2026-09-30T12:00:00Z");
const frames = Array.from({ length: 300 }, (_, i) => ({ image: `frame-${i}`, capturedAt: new Date(start + i * 200).toISOString() }));

test("samples at most ten distinct frames from only the final five seconds at 5 FPS", () => {
  const selected = longExposureFrames(frames);
  assert.equal(selected.length, 10);
  assert.equal(new Set(selected.map((f) => f.image)).size, 10);
  assert.ok(selected.every((f) => Date.parse(f.capturedAt) > start + 54_800));
  assert.equal(selected.at(-1)?.image, "frame-299");
  assert.ok(Date.parse(selected[9].capturedAt) - Date.parse(selected[0].capturedAt) >= 4_000);
});
test("does not synthesize missing frames for short or interrupted captures", () => {
  assert.equal(longExposureFrames([]).length, 0);
  assert.ok(longExposureFrames(frames.slice(0, 20)).length < 10);
  const withGap = frames.filter((_, i) => i < 285 || i > 290);
  assert.ok(longExposureFrames(withGap).length < 10);
});
test("scales each pose to the JPEG, preserves missing keypoint indexes and records actual selection", () => {
  const result = previewOverlays({
    frames: frames.slice(0, 2), sourceWidth: 1000, sourceHeight: 600, width: 500, height: 300,
    analysis: [{ detections: [{ class_name: "person", keypoints: [{ x: 800, y: 400, confidence: 0.8 }, null, { x: NaN, y: 1, confidence: 1 }] }] }],
    selections: [{ frameIndex: 1, relevance: 0, quality: 0.7, selectionReason: "Zeitlicher Kontext" }],
  });
  assert.deepEqual(result[0].detections[0].keypoints, [{ x: 400, y: 200, confidence: 0.8 }, null, null]);
  assert.equal(result[0].selectedForDeepAi, false);
  assert.equal(result[1].selectedForDeepAi, true);
  assert.equal(result[1].selectionReason, "Zeitlicher Kontext");
  assert.equal(result[1].relevance, 0);
  assert.deepEqual(result[1].detections, []);
  assert.ok(!JSON.stringify(result).includes("frame-"));
});
