import test from "node:test";
import assert from "node:assert/strict";
import { VisualTracker } from "./visualTracking";
import type { PixelFrame } from "./detector";
const rect = { x: 0.3, y: 0.4, w: 0.04, h: 0.08 };
function frame(offset = 0, duplicate = false, hidden = false): PixelFrame {
  const width = 320,
    height = 240;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i + 1] = data[i + 2] = 60;
    data[i + 3] = 255;
  }
  if (!hidden)
    for (const delta of duplicate ? [0, 14] : [0]) {
      for (let y = 96; y < 115; y++)
        for (let x = 96; x < 109; x++) {
          const i = (y * width + x + offset + delta) * 4;
          data[i] = 170 + ((x * 19 + y * 7) % 70);
          data[i + 1] = 30 + ((x * 5 + y * 11) % 60);
          data[i + 2] = 40;
        }
    }
  return { width, height, data };
}
test("starts on an occupied frame and follows a visible translation without empty calibration", () => {
  const tracker = new VisualTracker();
  assert.equal(tracker.add(frame(), rect, 0), true);
  for (let i = 0; i < 8; i++) tracker.update(frame(i), i * 100);
  const t = tracker.tracks[0];
  assert.equal(t.state, "visible");
  assert.ok(Math.abs(t.rect.x - (rect.x + 7 / 320)) < 0.008);
  assert.equal(t.lastSeenAt, 700);
  assert.ok(t.trail.length > 1);
  assert.equal("medicineId" in t, false);
});
test("occlusion ends the segment permanently, even if an identical object reappears", () => {
  const tracker = new VisualTracker();
  tracker.add(frame(), rect, 0);
  tracker.update(frame(), 0);
  tracker.update(frame(0, false, true), 100);
  assert.equal(tracker.tracks[0].state, "lost");
  tracker.update(frame(), 200);
  assert.equal(tracker.tracks[0].state, "lost");
  assert.equal(tracker.tracks[0].lastSeenAt, 0);
});
test("same-looking neighbours do not silently steal a selected track", () => {
  const tracker = new VisualTracker();
  tracker.add(frame(), rect, 0);
  tracker.update(frame(0, true), 100);
  // Duplicate is deliberately within the search neighbourhood. Flow alone can
  // jump to it even when the round-trip error is small; the rival guard must stop.
  assert.equal(tracker.tracks[0].state, "lost");
});
test("a seek, frame outage, changed format, or explicit pause cannot bridge an unobserved path", () => {
  for (const end of ["gap", "backward", "format", "pause"]) {
    const tracker = new VisualTracker();
    tracker.add(frame(), rect, 1000);
    tracker.update(frame(), 1000);
    if (end === "gap") tracker.update(frame(), 1600);
    if (end === "backward") tracker.update(frame(), 900);
    if (end === "format") tracker.update({ ...frame(), width: 319 }, 1100);
    if (end === "pause") tracker.stop(1100, "Pause");
    assert.equal(tracker.tracks[0].state, "lost", end);
  }
});
test("invalid, textureless and excessive selections are refused", () => {
  const tracker = new VisualTracker();
  assert.equal(tracker.add(frame(), { ...rect, x: 0.99 }, 0), false);
  assert.equal(tracker.add(frame(), { ...rect, w: 0.001 }, 0), false);
  assert.equal(tracker.add(frame(), { ...rect, w: 0.3 }, 0), false);
  assert.equal(tracker.add(frame(0, false, true), rect, 0), false);
  for (let i = 0; i < 8; i++) assert.equal(tracker.add(frame(), rect, 0), true);
  assert.equal(tracker.add(frame(), rect, 0), false);
});

test("a visible identical neighbour cannot replace an occluded original", () => {
  const tracker = new VisualTracker();
  tracker.add(frame(0, true), rect, 0);
  tracker.update(frame(14), 100);
  assert.equal(tracker.tracks[0].state, "lost");
});

test("repeated media times do not adapt the appearance or advance a track", () => {
  const tracker = new VisualTracker();
  tracker.add(frame(), rect, 0);
  const initial = structuredClone(tracker.tracks);
  for (let i = 0; i < 5; i++) tracker.update(frame(i * 3), 0);
  assert.deepEqual(tracker.tracks, initial);
});

test("an independently moving object is followed while its background stays still", () => {
  const tracker = new VisualTracker();
  tracker.add(frame(), rect, 0);
  for (let i = 1; i <= 15; i++) tracker.update(frame(i * 2), i * 100);
  assert.equal(tracker.tracks[0].state, "visible");
  assert.ok(Math.abs(tracker.tracks[0].rect.x - rect.x - 30 / 320) * 320 < 2);
});

test("appearance cannot slowly adapt from a pill onto a differently coloured object", () => {
  const tracker = new VisualTracker();
  tracker.add(frame(), rect, 0);
  for (let step = 1; step <= 12; step++) {
    const next = frame();
    for (let y = 96; y < 115; y++)
      for (let x = 96; x < 109; x++) {
        const i = (y * 320 + x) * 4;
        next.data[i] = Math.max(0, next.data[i] - step * 9);
        next.data[i + 2] = Math.min(255, next.data[i + 2] + step * 9);
      }
    tracker.update(next, step * 100);
  }
  assert.equal(tracker.tracks[0].state, "lost");
});

test("a skipped 10 Hz sample ends the path even if the next image looks identical", () => {
  const tracker = new VisualTracker();
  tracker.add(frame(), rect, 0);
  tracker.update(frame(), 100);
  tracker.update(frame(), 300);
  assert.equal(tracker.tracks[0].state, "lost");
  assert.equal(tracker.tracks[0].lastSeenAt, 100);
});

test("non-finite selections and media times cannot create or advance evidence", () => {
  const tracker = new VisualTracker();
  assert.equal(tracker.add(frame(), { ...rect, w: NaN }, 0), false);
  assert.equal(tracker.add(frame(), rect, Infinity), false);
  tracker.add(frame(), rect, 0);
  tracker.update(frame(), NaN);
  assert.equal(tracker.tracks[0].state, "lost");
  assert.equal(tracker.tracks[0].lastSeenAt, 0);
});

test("two selected tracks cannot collapse onto one object", () => {
  const tracker = new VisualTracker();
  tracker.add(frame(), rect, 0);
  tracker.add(frame(), rect, 0);
  tracker.update(frame(1), 100);
  assert.ok(tracker.tracks.every((t) => t.state === "lost"));
});

test("processing delivered frames catches a brief occlusion hidden between 10 Hz polls", () => {
  const sparse = new VisualTracker(),
    dense = new VisualTracker();
  sparse.add(frame(), rect, 0);
  dense.add(frame(), rect, 0);
  // Exactly one hidden image at 50 ms; the next 100 ms poll looks unchanged.
  for (let i = 1; i <= 12; i++) {
    const image = frame(0, false, i === 3),
      time = (i * 1000) / 60;
    dense.update(image, time);
    if (i % 6 === 0) sparse.update(image, time);
  }
  assert.equal(
    sparse.tracks[0].state,
    "visible",
    "demonstrates the old sampling blind spot"
  );
  assert.equal(dense.tracks[0].state, "lost");
  assert.ok(dense.tracks[0].lastSeenAt < 50);
});

for (const fps of [10, 24, 60])
  test(`fractional-pixel movement stays stable at ${fps} fps`, () => {
    const tracker = new VisualTracker();
    const original = frame();
    tracker.add(original, rect, 0);
    for (let step = 1; step <= fps * 3; step++) {
      const offset = (step / (fps * 3)) * 37,
        whole = Math.floor(offset),
        fraction = offset - whole;
      const next = frame(0, false, true);
      for (let y = 0; y < original.height; y++)
        for (let x = whole + 1; x < original.width; x++)
          for (let c = 0; c < 3; c++) {
            const target = (y * original.width + x) * 4 + c;
            const source = (y * original.width + x - whole) * 4 + c;
            next.data[target] =
              original.data[source] * (1 - fraction) +
              original.data[source - 4] * fraction;
          }
      tracker.update(next, (step * 1000) / fps);
    }
    const t = tracker.tracks[0];
    assert.equal(t.state, "visible");
    assert.ok(Math.abs((t.rect.x - rect.x) * 320 - 37) < 2);
    assert.ok(Math.abs(t.rect.w / rect.w - 1) < 0.1);
  });
