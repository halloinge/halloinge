import assert from "node:assert/strict";
import test from "node:test";
import { buildIntakeChatContext } from "./intakeChatContext";

const occurrence = { scheduledAt: "2026-09-13T05:30:00Z", names: ["Morgenmedikament"] };

test("includes the full plan beyond the observation window without treating test runs as planned doses", () => {
  const context = buildIntakeChatContext(occurrence, {
    timeZone: "Europe/Berlin",
    medicationPlan: [{
      name: "Wochenmedikament", amount: 2, unit: "St", date: "2026-09-20T17:45:00Z",
      timeCategory: "evening", emptyStomach: false, instruction: "Zum Essen",
      recurrence: { freq: "WEEKLY", until: "2026-12-31T23:00:00Z" },
    }],
    entries: [occurrence, { ...occurrence, names: ["Testmedikament"], isTest: true }],
  }, new Date("2026-09-13T05:33:00Z"));
  assert.match(context, /Rückfrage zur Einnahme am 13\.9\.2026, 07:30:00: Morgenmedikament/);
  assert.match(context, /Aktuelle Ortszeit: 13\.9\.2026, 07:33:00/);
  assert.match(context, /Wochenmedikament/);
  assert.match(context, /20\.9\.2026, 19:45:00/);
  assert.match(context, /"Menge":2/);
  assert.match(context, /Zum Essen/);
  assert.match(context, /WEEKLY/);
  assert.doesNotMatch(context, /Testmedikament/);
  assert.match(context, /kein Nachweis/);
});

test("marks missing plans explicitly and retains the no-medication instruction for test chats", () => {
  const context = buildIntakeChatContext({ ...occurrence, isTest: true }, null);
  assert.match(context, /keine Medikamente eingenommen werden/);
  assert.match(context, /Nicht verfügbar/);
  assert.match(context, /Europe\/Berlin/);
});

test("passes probability and local removal time into the question, not analysis completion time", () => {
  const context = buildIntakeChatContext(
    { ...occurrence, cupRemovedAt: "2026-09-13T05:50:00Z" },
    { entries: [occurrence], timeZone: "Europe/Berlin" },
    new Date("2026-09-13T06:00:00Z"),
    { analysis: { probability: 80, tookMedication: false } },
  );
  assert.match(context, /Startfrage: „Haben Sie Ihre Medikamente etwas später als geplant genommen\?“/);
  assert.match(context, /80 Prozent/);
  assert.match(context, /Becherentnahme: 13\.9\.2026, 07:50:00/);
  assert.match(context, /Minuten: 20/);
  assert.match(context, /nicht der nachgewiesene Einnahmezeitpunkt/);
  assert.doesNotMatch(context, /Die Einnahme ist nicht bestätigt/);
});

test("restored error evidence does not become a non-intake or a probable intake", () => {
  const context = buildIntakeChatContext(occurrence, null, new Date("2026-09-13T06:00:00Z"), {
    analysis: { probability: 90, tookMedication: false }, problem: "interrupted",
  });
  assert.match(context, /Startfrage: „Haben Sie Ihre Medikamente genommen\?“/);
  assert.match(context, /Erkennungswahrscheinlichkeit.*nicht verfügbar/);
});
