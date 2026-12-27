import test from "node:test";
import assert from "node:assert/strict";
import { GaitFeedbackTracker, gaitWalkingText } from "./gaitFeedback";
import { DEFAULT_GAIT_SETTINGS, gaitSample } from "./gaitEngine";

const sample = (t: number, issue: string | null = null) => ({
  t,
  issue,
  signal: 0,
  root: 0.5,
  size: 0.5,
});

test("occasional low-confidence feet do not keep resetting preparation", () => {
  const tracker = new GaitFeedbackTracker();
  const landmarks = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.8,
    visibility: 0.95,
  }));
  landmarks[11].y = landmarks[12].y = 0.2;
  let rejectedRawFrames = 0;
  for (let i = 0; i <= 300; i++) {
    landmarks[31].visibility = i % 30 === 15 ? 0.64 : 0.95;
    const raw = gaitSample(
      (i * 1000) / 30,
      landmarks,
      1,
      DEFAULT_GAIT_SETTINGS,
    );
    if (raw.issue) rejectedRawFrames++;
    const feedback = tracker.push(raw);
    if (i >= 75) assert.equal(feedback.ready, true);
    assert.equal(feedback.issue, null);
  }
  assert.equal(rejectedRawFrames, 10, "uncertain measurements remain invalid");
});

test("a hint must persist before display and remain readable through brief recovery", () => {
  const tracker = new GaitFeedbackTracker();
  for (let t = 0; t <= 3000; t += 50) tracker.push(sample(t));
  for (let t = 3050; t <= 3600; t += 50)
    assert.equal(tracker.push(sample(t, "Füße verdeckt")).issue, null);
  let feedback;
  for (let t = 3650; t <= 4000; t += 50)
    feedback = tracker.push(sample(t, "Füße verdeckt"));
  assert.equal(feedback!.ready, false);
  assert.equal(feedback!.issue, "Füße verdeckt");
  for (let t = 4050; t <= 4300; t += 50)
    assert.equal(tracker.push(sample(t)).issue, "Füße verdeckt");
  for (let t = 4350; t <= 4600; t += 50)
    assert.equal(
      tracker.push(sample(t, "Außerhalb des Rahmens")).issue,
      "Füße verdeckt",
    );
  for (let t = 4650; t <= 7300; t += 50) feedback = tracker.push(sample(t));
  assert.deepEqual(feedback, { ready: true, issue: null });
});

test("persistent loss and multiple people lock Start despite prior readiness", () => {
  for (const issue of ["Keine Person", "Mehrere Personen", "Füße verdeckt"]) {
    const tracker = new GaitFeedbackTracker();
    for (let t = 0; t <= 3000; t += 50) tracker.push(sample(t));
    let feedback;
    for (let t = 3050; t <= 4000; t += 50)
      feedback = tracker.push(sample(t, issue));
    assert.equal(feedback!.ready, false);
    assert.equal(feedback!.issue, issue);
  }
});

test("alternating recognition failures produce one steady instruction, never ready", () => {
  const tracker = new GaitFeedbackTracker();
  const shown = new Set<string | null>();
  for (let t = 0; t <= 6000; t += 50) {
    const feedback = tracker.push(sample(t, t % 100 ? "Rand" : "Füße"));
    assert.equal(feedback.ready, false);
    if (t >= 2500) shown.add(feedback.issue);
  }
  assert.equal(shown.size, 1);
  assert.ok([...shown][0]);
});

test("readiness needs two seconds and an adequate rate at different frame rates", () => {
  for (const fps of [10, 15, 30]) {
    const tracker = new GaitFeedbackTracker();
    let feedback;
    for (let i = 0; i <= fps * 5; i++) {
      feedback = tracker.push(sample((i * 1000) / fps));
      if ((i * 1000) / fps < 2000) assert.equal(feedback.ready, false);
    }
    assert.equal(feedback!.ready, fps >= 15);
    if (fps < 15) assert.match(feedback!.issue!, /langsam/);
  }
});

test("camera gaps and restarted timestamps require a fresh preparation window", () => {
  for (const next of [3400, 0]) {
    const tracker = new GaitFeedbackTracker();
    for (let t = 0; t <= 3000; t += 50) tracker.push(sample(t));
    for (let t = next; t < next + 2000; t += 50)
      assert.equal(tracker.push(sample(t)).ready, false);
    assert.equal(tracker.push(sample(next + 2000)).ready, true);
  }
});

test("a restarted camera does not retain an old warning's display timer", () => {
  const tracker = new GaitFeedbackTracker();
  for (let t = 5000; t <= 8000; t += 50) tracker.push(sample(t, "Verdeckt"));
  for (let t = 0; t < 2000; t += 50)
    assert.equal(tracker.push(sample(t)).ready, false);
  assert.deepEqual(tracker.push(sample(2000)), { ready: true, issue: null });
});

test("walking directions match the selected camera view", () => {
  assert.match(gaitWalkingText("side"), /seitlich/);
  assert.match(gaitWalkingText("front"), /auf die Kamera zu/);
});
