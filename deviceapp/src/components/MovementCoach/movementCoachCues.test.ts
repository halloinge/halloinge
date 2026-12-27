import assert from "node:assert/strict";
import test from "node:test";
import { createCoachState, getCoachExercise } from "./movementCoachEngine";
import { coachGuidanceDelayMs, coachGuidanceSpeech, coachStartSpeech, coachSuccessSpeech, exerciseSpeechTexts } from "./movementCoachCues";

test("star celebrations vary and explain lowering the hands only on the first hit", () => {
  const cues = Array.from({ length: 8 }, (_, index) => coachSuccessSpeech("star-reach", index + 1));
  assert.match(cues[0], /Hände.*sinken/);
  for (const cue of cues.slice(1)) assert.doesNotMatch(cue, /senk|sink|unten/);
  const praise = cues.slice(0, 7).map((cue) => cue.replace(/^\d+! /, "").split("!")[0]);
  assert.equal(new Set(praise).size, 7);
  assert.match(cues[7], /Alle Sterne gesammelt/);
  const preloaded = exerciseSpeechTexts("star-reach");
  for (const cue of [...cues, coachStartSpeech("star-reach")]) assert.ok(preloaded.includes(cue));
});

test("lowering reminders wait for a sustained reset and offer different wording", () => {
  const initial = createCoachState("star-reach");
  const feedback = getCoachExercise("star-reach").resetInstruction;
  const waiting = { ...initial, repetitions: 2 };
  assert.equal(coachGuidanceDelayMs(initial, feedback), 1400);
  assert.equal(coachGuidanceDelayMs(waiting, feedback), 5000);
  assert.equal(coachGuidanceDelayMs(waiting, "Oberkörper und beide Hände ganz zeigen"), 1400);
  assert.equal(coachGuidanceDelayMs({ ...waiting, stage: "active" }, "Eine Hand zum Stern"), 1400);
  const reminders = [0, 1, 2].map((variation) => coachGuidanceSpeech(waiting, feedback, variation));
  assert.equal(new Set(reminders).size, 3);
  for (const reminder of reminders) assert.ok(exerciseSpeechTexts("star-reach").includes(reminder));
});

test("varied guidance preserves the requested hand and precise corrections", () => {
  const state = { ...createCoachState("star-reach"), stage: "active" as const };
  for (const [feedback, expected] of [
    ["Linke Hand zum Stern", /linken Hand/],
    ["Rechte Hand zum Stern", /rechten Hand/],
    ["Eine Hand zum Stern", /Hand deiner Wahl/],
  ] as const) {
    const cues = [0, 1, 2].map((variation) => coachGuidanceSpeech(state, feedback, variation));
    assert.equal(new Set(cues).size, 3);
    for (const cue of cues) assert.match(cue, expected);
  }
  assert.equal(coachGuidanceSpeech(state, "Linke Hand höher", 2), "Linke Hand höher");
  assert.equal(coachSuccessSpeech("wing-lift", 2), "2. Sehr gut. Arme wieder nach unten.");
  assert.equal(coachGuidanceSpeech(createCoachState("chair-march"), "Linkes Knie heben", 2), "Linkes Knie heben");
});
