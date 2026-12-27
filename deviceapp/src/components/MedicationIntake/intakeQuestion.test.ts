import assert from "node:assert/strict";
import test from "node:test";
import { getIntakeQuestion } from "./intakeQuestion";

const scheduledAt = "2026-10-12T06:00:00Z";
const now = new Date("2026-10-12T08:00:00Z");
const late = { scheduledAt, cupRemovedAt: "2026-10-12T06:20:00Z" };
const evidence = (probability: number | null) => ({ analysis: { tookMedication: false, probability } });

test("a high score with an unconfirmed result asks about possible timing, without confirming an intake", () => {
  const question = getIntakeQuestion(late, evidence(85), now);
  assert.equal(question.likelyTaken, true);
  assert.equal(question.removalDelayMinutes, 20);
  assert.match(question.openingQuestion, /Haben Sie.*später.*\?/);
  assert.equal(evidence(85).analysis.tookMedication, false);
});

test("wording changes at 50 percent, without treating low scores as proof of non-intake", () => {
  assert.match(getIntakeQuestion(late, evidence(50), now).openingQuestion, /später/);
  for (const probability of [0, 25, 49.9]) {
    const question = getIntakeQuestion(late, evidence(probability), now);
    assert.equal(question.likelyTaken, false);
    assert.match(question.openingQuestion, /schon genommen oder bisher noch nicht\?/);
    assert.doesNotMatch(question.openingQuestion, /Grund|Warum/);
  }
});

test("missing or invalid probabilities and technical failures remain neutral", () => {
  for (const probability of [null, NaN, Infinity, -1, 101]) {
    const question = getIntakeQuestion(late, evidence(probability), now);
    assert.equal(question.probability, null);
    assert.equal(question.openingQuestion, "Haben Sie Ihre Medikamente genommen?");
  }
  for (const problem of ["no_cup", "camera_unavailable", "person_not_detected", "analysis_failed", "interrupted"]) {
    const question = getIntakeQuestion(late, { ...evidence(90), problem }, now);
    assert.equal(question.likelyTaken, false);
    assert.equal(question.probability, null);
    assert.doesNotMatch(question.openingQuestion, /später|Grund/);
  }
});

test("conversation and processing delays never make a timely or unknown intake late", () => {
  for (const cupRemovedAt of [null, "bad", scheduledAt, "2026-10-12T05:40:00Z", "2026-10-12T09:00:00Z", "2026-10-12T06:00:59Z"]) {
    const question = getIntakeQuestion({ scheduledAt, cupRemovedAt }, evidence(80), now);
    assert.doesNotMatch(question.openingQuestion, /später/);
  }
  assert.equal(getIntakeQuestion({ scheduledAt: "bad", cupRemovedAt: late.cupRemovedAt }, evidence(80), now).removalDelayMinutes, null);
});

test("cup removal alone is never sufficient to assume an intake or ask why it was late", () => {
  const question = getIntakeQuestion(late, {}, now);
  assert.equal(question.likelyTaken, false);
  assert.equal(question.openingQuestion, "Haben Sie Ihre Medikamente genommen?");
});
