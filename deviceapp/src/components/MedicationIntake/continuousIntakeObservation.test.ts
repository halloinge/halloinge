import assert from "node:assert/strict";
import test from "node:test";
import { ContinuousIntakeObservation, CONTINUOUS_BATCH_SIZE, continuousEvidenceLimit, usesContinuousIntake, type IntakePose } from "./continuousIntakeObservation";
import { deepAiEvidenceLimitForAttempt } from "../../lib/backgroundDetection";

const frame = (time: number) => ({ image: `frame-${time}`, capturedAt: new Date(time).toISOString() });
function pose(closeness: number): IntakePose {
  const keypoints = Array.from({ length: 17 }, () => undefined) as Array<{ x: number; y: number; confidence: number } | undefined>;
  [[0,100,80],[1,90,75],[2,110,75],[3,80,80],[4,120,80],[5,75,200],[6,125,200],[9,100,125.6+75*(1-closeness)]]
    .forEach(([i,x,y]) => { keypoints[i] = { x, y, confidence: 1 }; });
  return { detections: [{ class_name: "person", confidence: 1, box: { x1: 0, y1: 0, x2: 200, y2: 300 }, keypoints }] };
}

test("only the explicit ANABOX opt-in enables continuous observation; Puck and simulations keep their triggers", () => {
  assert.equal(usesContinuousIntake({}), false);
  assert.equal(usesContinuousIntake({ withoutAnaboxTrigger: true }), true);
  assert.equal(usesContinuousIntake({ withoutAnaboxTrigger: true, triggerSource: "puck" }), false);
  assert.equal(usesContinuousIntake({ withoutAnaboxTrigger: true }, true), false);
});

test("the best early movement retains preparation and aftermath after hours of empty footage", () => {
  const observer = new ContinuousIntakeObservation(false);
  for (let time = 0; time < 180_000; time += 200) {
    observer.capture(frame(time));
    const batch = observer.takeBatch();
    if (batch.length) observer.accept(batch, batch.map(f => {
      const t = Date.parse(f.capturedAt);
      return t >= 59_000 && t <= 61_000 ? pose(1 - Math.abs(60_000 - t) / 1000) : { detections: [] };
    }));
  }
  // Continue across the full supported three-hour period with sparse timer ticks.
  for (let time = 180_000; time < 10_800_000; time += 10_000) {
    observer.capture(frame(time));
    const batch = observer.takeBatch(true);
    observer.accept(batch, batch.map(() => ({ detections: [] })));
    assert.ok(observer.retainedCount <= 812);
  }
  const result = observer.finish();
  assert.ok(result.some(f => f.image === "frame-60000"));
  assert.ok(Date.parse(result[0].capturedAt) <= 32_000, "preparation before the contact is retained");
  assert.ok(Date.parse(result.at(-1)!.capturedAt) >= 108_000, "aftermath is retained");
  assert.ok(result.length <= 401);
  assert.equal(observer.retainedCount, 0);
});

test("slow inference drops stale pending frames, flushes the last partial batch, and clears on cancellation", () => {
  const observer = new ContinuousIntakeObservation();
  for (let time = 0; time < 60_000; time += 50) observer.capture(frame(time));
  assert.equal(observer.sampledFrames, 300);
  assert.equal(observer.pendingCount, CONTINUOUS_BATCH_SIZE);
  assert.equal(observer.droppedFrames, 290);
  const pending = observer.takeBatch();
  assert.equal(pending.length, 10);
  observer.accept(pending, []);
  assert.equal(observer.failedFrames, 10);
  observer.capture(frame(60_000));
  assert.deepEqual(observer.takeBatch(), []);
  assert.equal(observer.takeBatch(true).length, 1);
  observer.clear();
  observer.accept(pending, pending.map(() => pose(1)));
  observer.capture(frame(80_000));
  assert.equal(observer.retainedCount, 0);
});

test("verification consumes at most three initial image budgets and never starts a third pass", () => {
  for (const initial of [1, 3, 6, 12, 18, 30]) {
    const limits = [1, 2, 3].map(attempt => continuousEvidenceLimit(initial, attempt, deepAiEvidenceLimitForAttempt(initial, attempt)));
    assert.ok(limits.reduce((sum, n) => sum + n, 0) <= initial * 3);
    assert.equal(limits[2], 0);
  }
});

test("a late person with occluded hands outranks empty footage and is still sent for verification", () => {
  const observer = new ContinuousIntakeObservation(false);
  const empty = [frame(0), frame(200)];
  observer.accept(empty, empty.map(() => ({ detections: [] })));
  observer.accept([frame(120_000)], [{ detections: [{ class_name: "person", confidence: 1, box: { x1: 0, y1: 0, x2: 200, y2: 300 } }] }]);
  assert.ok(observer.finish().some(f => f.image === "frame-120000"));
});
