export const VOICE_ASSISTANT_REALTIME_MODELS = [
  "gpt-realtime-2.1",
  "gpt-realtime-2.1-mini",
] as const;

export const VOICE_ASSISTANT_TRANSCRIPTION_MODELS = [
  "gpt-transcribe",
  "gpt-live-transcribe",
] as const;

export type VoiceAssistantRealtimeModel =
  (typeof VOICE_ASSISTANT_REALTIME_MODELS)[number];
export type VoiceAssistantTranscriptionModel =
  (typeof VOICE_ASSISTANT_TRANSCRIPTION_MODELS)[number];

export const DEFAULT_VOICE_ASSISTANT_REALTIME_MODEL: VoiceAssistantRealtimeModel =
  "gpt-realtime-2.1";
export const DEFAULT_VOICE_ASSISTANT_TRANSCRIPTION_MODEL: VoiceAssistantTranscriptionModel =
  "gpt-transcribe";
export const MAX_VOICE_ASSISTANT_TRANSCRIPTION_HINTS_LENGTH = 1_000;

export function configuredVoiceAssistantRealtimeModel(
  value: unknown,
): VoiceAssistantRealtimeModel {
  return VOICE_ASSISTANT_REALTIME_MODELS.includes(
    value as VoiceAssistantRealtimeModel,
  )
    ? (value as VoiceAssistantRealtimeModel)
    : DEFAULT_VOICE_ASSISTANT_REALTIME_MODEL;
}

export function configuredVoiceAssistantTranscriptionModel(
  value: unknown,
): VoiceAssistantTranscriptionModel {
  return VOICE_ASSISTANT_TRANSCRIPTION_MODELS.includes(
    value as VoiceAssistantTranscriptionModel,
  )
    ? (value as VoiceAssistantTranscriptionModel)
    : DEFAULT_VOICE_ASSISTANT_TRANSCRIPTION_MODEL;
}

export function configuredVoiceAssistantTranscriptionHints(value: unknown) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_VOICE_ASSISTANT_TRANSCRIPTION_HINTS_LENGTH);
}

function transcriptionTerm(value: unknown) {
  if (typeof value !== "string") return null;
  const normalized = value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return normalized || null;
}

export function buildRealtimeTranscriptionPrompt({
  purpose,
  contextualTerms = [],
  customHints,
}: {
  purpose: "medication" | "device-assistant";
  contextualTerms?: readonly unknown[];
  customHints?: unknown;
}) {
  const builtInTerms =
    purpose === "device-assistant"
      ? [
          "Deutsch",
          "Hallo Inge",
          "Sprachassistent",
          "Hauptmenü",
          "Medikationsplan",
          "Videoanruf",
        ]
      : [
          "Deutsch",
          "Hallo Inge",
          "Medikamenteneinnahme",
          "Medikationsplan",
          "Arzt",
          "Apotheke",
        ];
  const uniqueTerms = new Map<string, string>();

  for (const candidate of [...builtInTerms, ...contextualTerms]) {
    const term = transcriptionTerm(candidate);
    if (!term) continue;
    const key = term.toLocaleLowerCase("de-DE");
    if (!uniqueTerms.has(key)) uniqueTerms.set(key, term);
  }

  const terms = [...uniqueTerms.values()].join(", ");
  const hints = configuredVoiceAssistantTranscriptionHints(customHints);
  const prompt = hints ? `${terms}. Zusätzliche Begriffe: ${hints}` : terms;
  return prompt.slice(0, MAX_VOICE_ASSISTANT_TRANSCRIPTION_HINTS_LENGTH);
}
