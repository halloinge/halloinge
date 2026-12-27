import assert from "node:assert/strict";
import test from "node:test";
import {
  retainRecentFrames,
  observationPhase,
  recognizedIntake,
} from "./intakeObservation";

test("prebuffer retains thirty seconds while staying bounded after delayed timer ticks", () => {
  const frames = [0, 9999, 10000, 15000, 40000].map((time) => ({
    image: String(time),
    capturedAt: new Date(time).toISOString(),
  }));
  assert.deepEqual(
    retainRecentFrames(frames, 40000).map((f) => f.image),
    ["10000", "15000", "40000"]
  );
  assert.deepEqual(retainRecentFrames(frames, 71000), []);
});
test("an 18-second delayed removal preserves preparation and a quick intake", () => {
  const removedAt = 60_000;
  const receivedAt = removedAt + 18_000;
  const frames = [-10_000, 0, 1_000, 3_000, 17_000].map((offset) => ({
    image: String(offset), capturedAt: new Date(removedAt + offset).toISOString(),
  }));
  assert.deepEqual(retainRecentFrames(frames, receivedAt), frames);
});
test("capture ends fifty seconds after receiving the signal, independently of frame rate", () => {
  assert.equal(
    observationPhase({
      now: 59999,
      scheduledAt: 0,
      timeoutMinutes: 60,
      receivedAt: 10000,
    }),
    "recording"
  );
  assert.equal(
    observationPhase({
      now: 60000,
      scheduledAt: 0,
      timeoutMinutes: 60,
      receivedAt: 10000,
    }),
    "queued"
  );
});
test("one-hour timeout asks for feedback but cup receipt takes precedence", () => {
  assert.equal(
    observationPhase({ now: 3599999, scheduledAt: 0, timeoutMinutes: 60 }),
    "waiting"
  );
  assert.equal(
    observationPhase({ now: 3600000, scheduledAt: 0, timeoutMinutes: 60 }),
    "question"
  );
  assert.equal(
    observationPhase({
      now: 3600000,
      scheduledAt: 0,
      timeoutMinutes: 60,
      receivedAt: 3600000,
    }),
    "recording"
  );
});
test("inconclusive or contradictory model output is not confirmation", () => {
  assert.equal(
    recognizedIntake({ probability: 90, tookMedication: false }),
    false
  );
  assert.equal(
    recognizedIntake({ probability: 90, needsMoreImages: true }),
    false
  );
  assert.equal(recognizedIntake({}), false);
  assert.equal(recognizedIntake({ probability: 30 }), false);
  assert.equal(
    recognizedIntake({ probability: 90, tookMedication: true }),
    true
  );
});
