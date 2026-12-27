import assert from "node:assert/strict";
import test from "node:test";
import { addressInstructions, configuredAddressMode, deviceSpeechText, deviceText } from "./deviceAddress";
import { configuredDeviceUiSettings } from "./deviceUi";
import { deviceSettingsFromSnapshot } from "../store/deviceSettingsApi";
import { getIntakeQuestion } from "../components/MedicationIntake/intakeQuestion";
import { buildMedicationInstructions } from "../components/LiveMedicationAudioChat/medicationInstructions";
import { GUIDE_SPEECH } from "./deviceGuide";
import { coachStartSpeech, coachSuccessSpeech } from "../components/MovementCoach/movementCoachCues";

test("only an explicit informal preference enables Du, including live settings snapshots", () => {
  for (const value of [undefined, null, "", "du", true, 1, "formal"]) {
    assert.equal(configuredAddressMode(value), "formal");
    assert.equal(configuredDeviceUiSettings({ addressMode: value }).addressMode, "formal");
  }
  for (const addressMode of ["formal", "informal"] as const) {
    assert.equal(deviceSettingsFromSnapshot({ weather: { location: null }, deviceUi: { addressMode } })?.deviceUi?.addressMode, addressMode);
  }
});

test("authored text uses grammatical address forms and leaves unknown content unchanged", () => {
  assert.equal(deviceText("Was möchtest du machen?"), "Was möchten Sie machen?");
  assert.equal(deviceText("Was möchtest du machen?", "informal"), "Was möchtest du machen?");
  assert.equal(deviceText("constructor"), "constructor");
  assert.equal(deviceText("Nimm dir ruhig Zeit."), "Nehmen Sie sich ruhig Zeit.");
  assert.equal(deviceText("Hallo Oma, wir freuen uns auf dich!"), "Hallo Oma, wir freuen uns auf dich!");
  assert.match(deviceText(GUIDE_SPEECH.welcome), /Ihnen.*Sie können/);
  assert.equal(deviceText(GUIDE_SPEECH.welcome, "informal"), GUIDE_SPEECH.welcome);
});

test("movement speech translates composed counts and sentences in both speech sources", () => {
  assert.equal(deviceSpeechText(coachStartSpeech("chair-march")), "Los geht's. Heben Sie das markierte Knie.");
  assert.match(deviceSpeechText(coachSuccessSpeech("star-reach", 1)), /Lassen Sie die Hände/);
  assert.equal(deviceSpeechText(coachStartSpeech("star-reach"), "informal"), coachStartSpeech("star-reach"));
});

test("medication questions and overriding prompt instructions follow the preference", () => {
  const occurrence = { scheduledAt: "2026-10-13T08:00:00Z", cupRemovedAt: "2026-10-13T08:10:00Z" };
  const now = new Date("2026-10-13T08:20:00Z");
  const formal = getIntakeQuestion(occurrence, { analysis: { tookMedication: false, probability: 80 } }, now);
  const informal = getIntakeQuestion(occurrence, { analysis: { tookMedication: false, probability: 80 } }, now, "informal");
  assert.equal(formal.openingQuestion, "Haben Sie Ihre Medikamente etwas später als geplant genommen?");
  assert.equal(informal.openingQuestion, "Hast du deine Medikamente etwas später als geplant genommen?");
  assert.equal(formal.probability, informal.probability);
  assert.equal(formal.removalDelayMinutes, informal.removalDelayMinutes);
  for (const mode of ["formal", "informal"] as const) {
    const savedPrompt = "Sprich die Person immer mit du an.";
    const result = buildMedicationInstructions(savedPrompt, undefined, mode);
    assert.ok(result.startsWith(savedPrompt));
    assert.ok(result.endsWith(addressInstructions(mode)));
    assert.match(result, mode === "formal" ? /„Haben Sie Ihre Medikamente genommen\?“/ : /„Hast du deine Medikamente genommen\?“/);
  }
});
