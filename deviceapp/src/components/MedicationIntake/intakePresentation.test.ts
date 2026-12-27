import assert from "node:assert/strict";
import test from "node:test";
import { intakeTiming, intakeWaitingStage, intakeAlarmVolume, intakePresentation, intakeHomePresentation, intakeResultStage,
  latestIntakeDisplay, readIntakeResult, type IntakeDisplayState } from "./intakePresentation";

const due = "2026-11-09T07:00:00.000Z";
const start = Date.parse(due);
const result: IntakeDisplayState = { patientId: "patient-a", key: "dose-a", scheduledAt: due, isTest: false, stage: "recognized" };

test("all four stages use the configured total duration, including exact boundaries", () => {
  for (const minutes of [5, 60, 120, 180]) {
    const timing = intakeTiming(due, minutes);
    assert.equal(timing.questionAt, start + minutes * 60_000);
    assert.equal(intakeWaitingStage(due, start, minutes), "observing");
    assert.equal(intakeWaitingStage(due, timing.reminderAt - 1, minutes), "observing");
    assert.equal(intakeWaitingStage(due, timing.reminderAt, minutes), "reminder");
    assert.equal(intakeWaitingStage(due, timing.soundAt - 1, minutes), "reminder");
    assert.equal(intakeWaitingStage(due, timing.soundAt, minutes), "alarm");
    assert.equal(intakeWaitingStage(due, timing.questionAt - 1, minutes), "alarm");
    assert.equal(intakeWaitingStage(due, timing.questionAt, minutes), "question");
  }
  assert.deepEqual(intakeTiming(due, NaN), intakeTiming(due, 60));
  assert.deepEqual(intakeTiming(due, 0), intakeTiming(due, 60));
});

test("quiet introduction shows the scheduled time in the configured timezone", () => {
  const state = { ...result, scheduledAt: "2026-11-10T08:00:00Z", stage: "observing" as const };
  assert.equal(intakeHomePresentation(state, "Europe/Berlin").title, "Ihre nächste Einnahmezeit: 9:00 Uhr");
  assert.equal(intakePresentation(state, "Europe/Berlin").title, intakeHomePresentation(state).title);
  assert.equal(intakePresentation(state).description, "");
  assert.equal(intakeHomePresentation(state, "UTC").title, "Ihre nächste Einnahmezeit: 8:00 Uhr");
  assert.equal(intakeHomePresentation(state, "invalid").title, intakeHomePresentation(state).title);
});

test("successful recognition identifies the scheduled dose and has no question wording", () => {
  const state = { ...result, scheduledAt: "2026-11-10T08:00:00Z" };
  assert.equal(intakeHomePresentation(state).title, "Einnahme von 9:00 Uhr erkannt");
  assert.equal(intakePresentation(state).title, "Einnahme von 9:00 Uhr erkannt");
  assert.equal(intakeHomePresentation(state, "UTC").title, "Einnahme von 8:00 Uhr erkannt");
  assert.equal(intakeResultStage({ analysis: { tookMedication: true } }), "recognized");
});

test("sound becomes louder with elapsed time and stays within configured volume", () => {
  const { soundAt, questionAt } = intakeTiming(due, 120);
  const volume = (percent: number, now: number, fade = 1000) => intakeAlarmVolume(percent, fade, now, soundAt, questionAt);
  assert.equal(volume(100, soundAt - 1), 0);
  assert.equal(volume(100, soundAt, 0), 0.1);
  assert.equal(volume(100, soundAt), 0.2);
  assert.ok(volume(100, (soundAt + questionAt) / 2) > volume(100, soundAt));
  assert.ok(volume(100, questionAt - 1) > 0.99);
  assert.equal(volume(100, questionAt), 0);
  for (const percent of [0, 20, 50, 100]) {
    assert.ok(volume(percent, questionAt - 1) <= percent / 100);
  }
  assert.equal(volume(-10, soundAt), 0);
  assert.equal(volume(NaN, soundAt), 0);
});

test("conversation completion, negative recognition and camera failures never confirm an intake", () => {
  assert.equal(intakeResultStage({ feedback: { status: "completed" } }), "unclear");
  assert.equal(intakeResultStage({ feedback: { status: "interrupted", reportedIntake: "taken" } }), null);
  assert.equal(intakeResultStage({ analysis: { tookMedication: false } }), "unclear");
  assert.equal(intakeResultStage({ problem: "camera_unavailable" }), "unclear");
  assert.equal(intakeResultStage({ analysis: { tookMedication: true } }), "recognized");
  assert.equal(intakeResultStage({ feedback: { status: "completed", reportedIntake: "taken" } }), "reported_taken");
  assert.equal(intakeResultStage({ analysis: { tookMedication: true }, feedback: { status: "completed", reportedIntake: "not_taken" } }), "reported_not_taken");
  assert.match(intakePresentation({ ...result, stage: "reported_not_taken", cameraResult: "recognized" }).description, /Kameraauswertung: Einnahme erkannt/);
  const home = intakeHomePresentation({ ...result, stage: "reported_not_taken", cameraResult: "recognized" });
  assert.match(home.source, /Gespräch/);
  assert.equal(home.cameraNote, "Kamera: Einnahme erkannt");
  assert.equal(home.kind, "warning");
});

test("a new due observation replaces the old result, future doses do not", () => {
  const next: IntakeDisplayState = { ...result, key: "dose-b", scheduledAt: new Date(start + 3600_000).toISOString(), stage: "observing" };
  assert.deepEqual(latestIntakeDisplay([next, result], start + 3599_000), result);
  assert.deepEqual(latestIntakeDisplay([next, result], start + 3600_000), next);
  assert.deepEqual(latestIntakeDisplay([result, { ...next, scheduledAt: "invalid" }], start), result);
});

test("only a result for the assigned patient survives reload; tests and active capture never do", () => {
  assert.deepEqual(readIntakeResult(JSON.stringify(result), "patient-a"), result);
  for (const patch of [{ patientId: "patient-b" }, { isTest: true }, { stage: "recording" }, { stage: "queued" }, { stage: "analyzing" }, { stage: "invented" }, { scheduledAt: "invalid" }]) {
    assert.equal(readIntakeResult(JSON.stringify({ ...result, ...patch }), "patient-a"), null);
  }
  assert.equal(readIntakeResult("broken JSON", "patient-a"), null);
  assert.equal(readIntakeResult(null, "patient-a"), null);
});
