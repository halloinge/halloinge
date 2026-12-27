export const MOVEMENT_COACH_SPEECH_MODELS = [
  "system",
  "gpt-4o-mini-tts",
  "tts-1",
  "tts-1-hd",
] as const;
export type MovementCoachSpeechModel =
  (typeof MOVEMENT_COACH_SPEECH_MODELS)[number];

export const MOVEMENT_COACH_SPEECH_VOICES = [
  "marin",
  "cedar",
  "alloy",
  "ash",
  "coral",
  "echo",
  "fable",
  "onyx",
  "nova",
  "sage",
  "shimmer",
] as const;
export type MovementCoachSpeechVoice =
  (typeof MOVEMENT_COACH_SPEECH_VOICES)[number];

export type MovementCoachSpeechSettings = {
  backgroundBeatEnabled: boolean;
  successSoundEnabled: boolean;
  speechEnabled: boolean;
  speechModel: MovementCoachSpeechModel;
  speechVoice: MovementCoachSpeechVoice;
  speakingSpeed: number;
};

export const DEFAULT_MOVEMENT_COACH_SPEECH_SETTINGS: MovementCoachSpeechSettings =
  {
    backgroundBeatEnabled: true,
    successSoundEnabled: true,
    speechEnabled: true,
    speechModel: "system",
    speechVoice: "marin",
    speakingSpeed: 0.9,
  };

const speechModelSet = new Set<string>(MOVEMENT_COACH_SPEECH_MODELS);
const speechVoiceSet = new Set<string>(MOVEMENT_COACH_SPEECH_VOICES);
const legacySpeechVoiceSet = new Set<string>([
  "alloy",
  "ash",
  "coral",
  "echo",
  "fable",
  "onyx",
  "nova",
  "sage",
  "shimmer",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export function configuredMovementCoachSpeechSettings(
  value: unknown
): MovementCoachSpeechSettings {
  const settings = isRecord(value) ? value : {};
  const speakingSpeed = settings.speakingSpeed;
  const speechModel =
    typeof settings.speechModel === "string" &&
    speechModelSet.has(settings.speechModel)
      ? (settings.speechModel as MovementCoachSpeechModel)
      : DEFAULT_MOVEMENT_COACH_SPEECH_SETTINGS.speechModel;
  const configuredVoice =
    typeof settings.speechVoice === "string" &&
    speechVoiceSet.has(settings.speechVoice)
      ? (settings.speechVoice as MovementCoachSpeechVoice)
      : DEFAULT_MOVEMENT_COACH_SPEECH_SETTINGS.speechVoice;
  const speechVoice =
    (speechModel === "tts-1" || speechModel === "tts-1-hd") &&
    !legacySpeechVoiceSet.has(configuredVoice)
      ? "nova"
      : configuredVoice;

  return {
    backgroundBeatEnabled: settings.backgroundBeatEnabled !== false,
    successSoundEnabled: settings.successSoundEnabled !== false,
    speechEnabled: settings.speechEnabled !== false,
    speechModel,
    speechVoice,
    speakingSpeed:
      typeof speakingSpeed === "number" &&
      Number.isFinite(speakingSpeed) &&
      speakingSpeed >= 0.75 &&
      speakingSpeed <= 1.25
        ? speakingSpeed
        : DEFAULT_MOVEMENT_COACH_SPEECH_SETTINGS.speakingSpeed,
  };
}
