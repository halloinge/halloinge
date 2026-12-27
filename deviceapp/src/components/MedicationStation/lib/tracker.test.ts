import test from "node:test";
import assert from "node:assert/strict";
import { PillTracker, zoneFor } from "./tracker";
import { detectObjects, type Detection, type PixelFrame } from "./detector";
import { reconcile, suggestMedicine } from "./plan";
import { FrameClock } from "./frameClock";
import {
  configSchema,
  emptyConfig,
  type Zone,
} from "../../../lib/medicationStationSchema";
const zone: Zone = {
  id: "morning",
  label: "Morgens",
  rect: { x: 0.6, y: 0.3, w: 0.2, h: 0.4 },
};
test("frozen decoded video is not counted as a fresh observation", () => {
  const clock = new FrameClock();
  assert.equal(clock.sample(0, 1000), "fresh");
  assert.equal(clock.sample(0, 1400), "waiting");
  assert.equal(clock.sample(0, 1600), "stalled");
  assert.equal(clock.isRecent(1600), false);
  assert.equal(clock.sample(0.1, 1700), "fresh");
  assert.equal(clock.isRecent(1700), true);
});
test("missing video frames stall and changing source resets freshness", () => {
  const clock = new FrameClock();
  assert.equal(clock.sample(null, 1000), "waiting");
  assert.equal(clock.sample(null, 1600), "stalled");
  assert.equal(clock.sample(4, 1700), "fresh");
  clock.reset();
  assert.equal(clock.isRecent(1800), false);
  assert.equal(clock.sample(4, 1800), "fresh");
});
function pill(
  x: number,
  y = 0.5,
  color: [number, number, number] = [1, 1, 1]
): Detection {
  return {
    x,
    y,
    rect: { x: x - 0.012, y: y - 0.012, w: 0.024, h: 0.024 },
    area: 0.0005,
    color,
  };
}
function visible(tracker: PillTracker, x = 0.2) {
  for (let at = 1000; at <= 1400; at += 100)
    tracker.update([pill(x)], at, [zone]);
  return tracker.tracks[0];
}
function frame(points: number[] = [], brightness = 70): PixelFrame {
  const width = 320,
    height = 200,
    data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i + 1] = data[i + 2] = brightness;
    data[i + 3] = 255;
  }
  for (const x of points)
    for (let dy = -3; dy <= 3; dy++)
      for (let dx = -4; dx <= 4; dx++)
        if ((dx * dx) / 16 + (dy * dy) / 9 <= 1) {
          const p = ((100 + dy) * width + x + dx) * 4;
          data[p] = data[p + 1] = data[p + 2] = 240;
        }
  return { width, height, data };
}
const plan = () => ({
  ...emptyConfig(),
  medicines: [{ id: "med", name: "A", strength: "1 mg", form: "Tablette" }],
  zones: [zone],
  doses: [{ medicineId: "med", zoneId: zone.id, units: 1 }],
});
test("real pixels retain stationary objects against a fixed reference", () => {
  const baseline = frame(),
    result = detectObjects(frame([60, 140]), baseline);
  assert.equal(result.detections.length, 2);
  assert.ok(Math.abs(result.detections[0].x - 60 / 320) < 0.005);
  assert.equal(detectObjects(frame([60, 140]), baseline).detections.length, 2);
});
test("exposure changes are compensated; size changes invalidate calibration", () => {
  assert.equal(detectObjects(frame([], 90), frame()).detections.length, 0);
  assert.equal(
    detectObjects({ ...frame(), width: 319 }, frame()).unstable,
    true
  );
});
test("hand-sized regions are rejected as pill candidates", () => {
  const f = frame();
  for (let y = 60; y < 140; y++)
    for (let x = 70; x < 170; x++) {
      const p = (y * 320 + x) * 4;
      f.data[p] = 230;
      f.data[p + 1] = 160;
    }
  const result = detectObjects(f, frame());
  assert.equal(result.detections.length, 0);
  assert.equal(result.occluders.length, 1);
});
test("pixel-to-track pipeline keeps ID and trajectory across movement", () => {
  const baseline = frame(),
    tracker = new PillTracker();
  for (let i = 0; i < 30; i++)
    tracker.update(
      detectObjects(frame([60 + i * 2]), baseline).detections,
      1000 + i * 100,
      []
    );
  assert.equal(tracker.tracks.length, 1);
  assert.equal(tracker.tracks[0].id, "T001");
  assert.ok(tracker.tracks[0].trail.length > 25);
  assert.ok(tracker.tracks[0].x > 0.36);
});
test("reordered detections do not swap distinct tracks", () => {
  const tracker = new PillTracker();
  for (let i = 0; i < 8; i++)
    tracker.update(
      i % 2
        ? [pill(0.5, 0.6, [0.8, 0.4, 0.3]), pill(0.2)]
        : [pill(0.2), pill(0.5, 0.6, [0.8, 0.4, 0.3])],
      1000 + i * 100,
      []
    );
  assert.equal(tracker.tracks.length, 2);
  assert.equal(tracker.tracks[0].x, 0.2);
  assert.equal(tracker.tracks[1].x, 0.5);
});
test("one missed frame revokes trust; reacquisition retains ID but not confirmation", () => {
  const tracker = new PillTracker(),
    t = visible(tracker);
  tracker.assign(t.id, "med", 1, 1400);
  tracker.update([], 1500, []);
  assert.equal(t.needsReview, true);
  assert.equal(t.state, "occluded");
  tracker.update([pill(0.21)], 1600, []);
  assert.equal(tracker.tracks.length, 1);
  assert.equal(t.state, "visible");
  assert.equal(t.needsReview, true);
  assert.equal(t.trail.at(-1)?.breakBefore, true);
});
test("stationary observations preserve the previously observed path", () => {
  const tracker = new PillTracker();
  const t = visible(tracker);
  tracker.update([pill(0.22)], 1500, []);
  const previousPath = structuredClone(t.trail);
  for (let at = 1600; at < 20000; at += 100)
    tracker.update([pill(0.22)], at, []);
  assert.deepEqual(t.trail, previousPath);
});
test("frame outage requires recheck even at the same coordinate", () => {
  const tracker = new PillTracker(),
    t = visible(tracker);
  tracker.assign(t.id, "med", 1, 1400);
  tracker.update([pill(0.2)], 2100, []);
  assert.equal(t.needsReview, true);
});
test("lost objects cannot be reassigned and IDs are not recycled", () => {
  const tracker = new PillTracker(),
    t = visible(tracker);
  tracker.update([], 3800, []);
  assert.equal(tracker.assign(t.id, "med", 1, 3800), false);
  tracker.update([pill(0.2)], 4000, []);
  assert.notEqual(
    tracker.tracks.find((t) => t.state === "tentative")?.id,
    t.id
  );
  tracker.reset(5000);
  tracker.update([pill(0.2)], 5100, []);
  assert.equal(tracker.tracks[0].id, "T003");
});
test("ambiguous crossing revokes medication identity confirmation", () => {
  const tracker = new PillTracker();
  for (let at = 1000; at <= 1300; at += 100)
    tracker.update([pill(0.3), pill(0.36)], at, []);
  tracker.tracks.forEach((t) => tracker.assign(t.id, t.id, 1, 1300));
  tracker.update([pill(0.328), pill(0.332)], 1400, []);
  assert.ok(tracker.tracks.filter((t) => t.needsReview).length >= 2);
});
test("stable placement and removal change the observed compartment count", () => {
  const tracker = new PillTracker(),
    t = visible(tracker, 0.69);
  tracker.assign(t.id, "med", 1, 1400);
  for (let at = 1500; at <= 2500; at += 100)
    tracker.update([pill(0.69)], at, [zone]);
  assert.equal(t.zoneId, zone.id);
  assert.equal(reconcile(plan(), tracker.tracks)[0].status, "matches");
  for (let i = 1; i <= 8; i++)
    tracker.update([pill(0.69 - 0.015 * i)], 2500 + i * 100, [zone]);
  assert.equal(t.zoneId, null);
  assert.equal(reconcile(plan(), tracker.tracks)[0].rows[0].observed, 0);
  assert.ok(tracker.events.some((e) => e.type === "left"));
});
test("boundary straddling and overlapping zones never choose an arbitrary target", () => {
  assert.equal(zoneFor(pill(0.6), [zone]), null);
  assert.equal(zoneFor(pill(0.7), [zone, { ...zone, id: "second" }]), null);
});
test("unknown objects and fractional mismatches never satisfy the plan", () => {
  const tracker = new PillTracker(),
    t = visible(tracker, 0.69);
  for (let at = 1500; at <= 2400; at += 100)
    tracker.update([pill(0.69)], at, [zone]);
  assert.equal(reconcile(plan(), tracker.tracks)[0].status, "unclear");
  tracker.assign(t.id, "med", 0.5, 2400);
  assert.equal(reconcile(plan(), tracker.tracks)[0].status, "mismatch");
});
test("import rejects broken links, duplicate IDs and invalid fractions", () => {
  assert.equal(
    configSchema.safeParse({
      ...emptyConfig(),
      doses: [{ medicineId: "missing", zoneId: "missing", units: 1 }],
    }).success,
    false
  );
  assert.equal(
    configSchema.safeParse({ ...emptyConfig(), zones: [zone, zone] }).success,
    false
  );
  assert.equal(
    configSchema.safeParse({
      ...plan(),
      doses: [{ medicineId: "med", zoneId: "morning", units: 0.3 }],
    }).success,
    false
  );
});
test("packaging suggestions require exact readable name, strength and form", () => {
  const config = {
    ...emptyConfig(),
    medicines: [
      { id: "med", name: "Beispiel", strength: "10 mg", form: "Tablette" },
    ],
  };
  const pack = {
    name: "Beispiel",
    strength: "10mg",
    form: "Tablette",
    manufacturer: "",
    visibleText: "Beispiel 10 mg Tablette",
    readable: true,
    confidence: 0.95,
  };
  assert.equal(suggestMedicine(pack, config), "med");
  assert.equal(suggestMedicine({ ...pack, strength: "20 mg" }, config), null);
  assert.equal(suggestMedicine({ ...pack, readable: false }, config), null);
  assert.equal(
    suggestMedicine(pack, {
      ...config,
      medicines: [
        ...config.medicines,
        { ...config.medicines[0], id: "duplicate" },
      ],
    }),
    null
  );
});

test("three persistent appearance deviations revoke a confirmed track; one lighting change does not", () => {
  const tracker = new PillTracker(),
    t = visible(tracker);
  tracker.assign(t.id, "med", 1, 1400, "pack-1");
  const changed = pill(0.2, 0.5, [0.65, 0.9, 0.9]);
  tracker.update([changed], 1500, []);
  assert.equal(t.needsReview, false);
  tracker.update([pill(0.2)], 1600, []);
  tracker.update([changed], 1700, []);
  tracker.update([changed], 1800, []);
  assert.equal(t.needsReview, false);
  tracker.update([changed], 1900, []);
  assert.equal(t.needsReview, true);
  assert.ok(
    tracker.events.some(
      (e) => e.type === "ambiguous" && e.detail.includes("Farbe")
    )
  );
  assert.equal(t.packageEvidenceId, "pack-1");
  tracker.update([pill(0.2)], 2000, []);
  assert.equal(
    t.needsReview,
    true,
    "matching appearance cannot restore confirmation"
  );
});
test("packaged provenance stays historical through a gap and is cleared by an unlinked recheck", () => {
  const tracker = new PillTracker(),
    t = visible(tracker);
  tracker.assign(t.id, "med", 1, 1400, "pack-1");
  assert.equal(tracker.events.at(-1)?.packageEvidenceId, "pack-1");
  assert.deepEqual(t.appearanceReference?.color, [1, 1, 1]);
  tracker.update([], 1500, []);
  tracker.update([pill(0.2)], 1600, []);
  assert.equal(t.needsReview, true);
  assert.equal(t.packageEvidenceId, "pack-1");
  tracker.assign(t.id, "med", 1, 1600);
  assert.equal(t.packageEvidenceId, null);
  assert.equal(tracker.events.at(-1)?.packageEvidenceId, undefined);
});
