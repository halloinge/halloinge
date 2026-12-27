import assert from "node:assert/strict";
import test from "node:test";
import { buildMedicationInstructions } from "./medicationInstructions";

test("medication rules override a previously saved fixed non-intake opening", () => {
  const saved = "Startfrage immer gleich: Warum hast du dein Medikament nicht eingenommen?";
  const context = "Startfrage: „Haben Sie Ihre Medikamente etwas später als geplant genommen?“";
  const instructions = buildMedicationInstructions(saved, context);
  assert.ok(instructions.startsWith(saved));
  assert.ok(instructions.indexOf("Verbindliche Regeln") > instructions.indexOf(context));
  assert.match(instructions, /Vorrang vor widersprechenden Gesprächsvorgaben/);
  assert.match(instructions, /Nur bei bestätigter späterer Einnahme/);
  assert.match(instructions, /Erst wenn die Person ausdrücklich sagt/);
  assert.match(instructions, /Akzeptiere auch Korrekturen/);
});

test("missing evidence still overrides the old opening with a neutral question", () => {
  const instructions = buildMedicationInstructions("Individuelle Gesprächsvorgaben");
  assert.match(instructions, /Fehlt sie, frage neutral: „Haben Sie Ihre Medikamente genommen\?“/);
  assert.match(instructions, /keine zusätzliche, doppelte oder nachgeholte Einnahme/);
  assert.match(instructions, /aktuelle Gesprächszeit ist kein Einnahmezeitpunkt/);
});
