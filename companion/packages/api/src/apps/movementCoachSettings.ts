export const MOVEMENT_COACH_SPEECH_MODELS = ['system', 'gpt-4o-mini-tts', 'tts-1', 'tts-1-hd'] as const;
export type MovementCoachSpeechModel = (typeof MOVEMENT_COACH_SPEECH_MODELS)[number];

export const MOVEMENT_COACH_SPEECH_VOICES = [
  'marin',
  'cedar',
  'alloy',
  'ash',
  'coral',
  'echo',
  'fable',
  'onyx',
  'nova',
  'sage',
  'shimmer',
] as const;
export type MovementCoachSpeechVoice = (typeof MOVEMENT_COACH_SPEECH_VOICES)[number];

export const LEGACY_MOVEMENT_COACH_SPEECH_VOICES: readonly MovementCoachSpeechVoice[] = [
  'alloy',
  'ash',
  'coral',
  'echo',
  'fable',
  'onyx',
  'nova',
  'sage',
  'shimmer',
];

export const DEFAULT_MOVEMENT_COACH_SPEECH_ENABLED = true;
export const DEFAULT_MOVEMENT_COACH_SPEECH_MODEL: MovementCoachSpeechModel = 'system';
export const DEFAULT_MOVEMENT_COACH_SPEECH_VOICE: MovementCoachSpeechVoice = 'marin';
export const DEFAULT_MOVEMENT_COACH_SPEAKING_SPEED = 0.9;
export const MIN_MOVEMENT_COACH_SPEAKING_SPEED = 0.75;
export const MAX_MOVEMENT_COACH_SPEAKING_SPEED = 1.25;

export type MovementCoachSettings = {
  backgroundBeatEnabled: boolean;
  successSoundEnabled: boolean;
  speechEnabled: boolean;
  speechModel: MovementCoachSpeechModel;
  speechVoice: MovementCoachSpeechVoice;
  speakingSpeed: number;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export const configuredMovementCoachSettings = (value: unknown): MovementCoachSettings => {
  const settings = isRecord(value) ? value : {};
  const speechModel = MOVEMENT_COACH_SPEECH_MODELS.includes(settings.speechModel as MovementCoachSpeechModel)
    ? (settings.speechModel as MovementCoachSpeechModel)
    : DEFAULT_MOVEMENT_COACH_SPEECH_MODEL;
  const configuredVoice = MOVEMENT_COACH_SPEECH_VOICES.includes(settings.speechVoice as MovementCoachSpeechVoice)
    ? (settings.speechVoice as MovementCoachSpeechVoice)
    : DEFAULT_MOVEMENT_COACH_SPEECH_VOICE;
  const usesLegacyModel = speechModel === 'tts-1' || speechModel === 'tts-1-hd';
  const speechVoice =
    usesLegacyModel && !LEGACY_MOVEMENT_COACH_SPEECH_VOICES.includes(configuredVoice) ? 'nova' : configuredVoice;
  const speakingSpeed =
    typeof settings.speakingSpeed === 'number' &&
    Number.isFinite(settings.speakingSpeed) &&
    settings.speakingSpeed >= MIN_MOVEMENT_COACH_SPEAKING_SPEED &&
    settings.speakingSpeed <= MAX_MOVEMENT_COACH_SPEAKING_SPEED
      ? settings.speakingSpeed
      : DEFAULT_MOVEMENT_COACH_SPEAKING_SPEED;

  return {
    backgroundBeatEnabled: settings.backgroundBeatEnabled !== false,
    successSoundEnabled: settings.successSoundEnabled !== false,
    speechEnabled: settings.speechEnabled !== false,
    speechModel,
    speechVoice,
    speakingSpeed,
  };
};
