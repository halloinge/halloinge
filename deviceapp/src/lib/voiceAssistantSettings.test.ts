import assert from "node:assert/strict";
import test from "node:test";
import {
  buildRealtimeTranscriptionPrompt,
  configuredVoiceAssistantRealtimeModel,
  configuredVoiceAssistantTranscriptionHints,
  configuredVoiceAssistantTranscriptionModel,
} from "./voiceAssistantSettings";

test("uses the best supported voice models as safe defaults", () => {
  assert.equal(configuredVoiceAssistantRealtimeModel("unknown"), "gpt-realtime-2.1");
  assert.equal(configuredVoiceAssistantTranscriptionModel(null), "gpt-transcribe");
  assert.equal(
    configuredVoiceAssistantRealtimeModel("gpt-realtime-2.1-mini"),
    "gpt-realtime-2.1-mini",
  );
  assert.equal(
    configuredVoiceAssistantTranscriptionModel("gpt-live-transcribe"),
    "gpt-live-transcribe",
  );
});

test("builds a sanitized, deduplicated recognition prompt from live device terms", () => {
  const prompt = buildRealtimeTranscriptionPrompt({
    purpose: "device-assistant",
    contextualTerms: ["Gudrun", "gudrun", " Apotheke am Markt\n", null],
    customHints: "Ramipril\u0000 5 mg",
  });

  assert.match(prompt, /Hallo Inge/);
  assert.match(prompt, /Gudrun/);
  assert.match(prompt, /Apotheke am Markt/);
  assert.match(prompt, /Ramipril 5 mg/);
  assert.equal((prompt.match(/Gudrun/gi) || []).length, 1);
  assert.ok(prompt.length <= 1_000);
  assert.equal(configuredVoiceAssistantTranscriptionHints(" A\n B "), "A B");
});
