export type RealtimeInputNoiseReduction =
  | "off"
  | "near_field"
  | "far_field";

export const DEFAULT_MICROPHONE_ECHO_CANCELLATION = true;
export const DEFAULT_MICROPHONE_NOISE_SUPPRESSION = true;
export const DEFAULT_MICROPHONE_AUTO_GAIN_CONTROL = true;
export const DEFAULT_REALTIME_INPUT_NOISE_REDUCTION: RealtimeInputNoiseReduction =
  "far_field";

export const DEFAULT_VAD_THRESHOLD = 0.5;
export const MIN_VAD_THRESHOLD = 0.1;
export const MAX_VAD_THRESHOLD = 0.9;
export const VAD_THRESHOLD_STEP = 0.05;

const REALTIME_INPUT_NOISE_REDUCTION_VALUES = new Set<unknown>([
  "off",
  "near_field",
  "far_field",
]);

export function normalizeMicrophoneDeviceId(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, 512);
}

export function normalizeMicrophoneEchoCancellation(value: unknown): boolean {
  return typeof value === "boolean"
    ? value
    : DEFAULT_MICROPHONE_ECHO_CANCELLATION;
}

export function normalizeMicrophoneNoiseSuppression(value: unknown): boolean {
  return typeof value === "boolean"
    ? value
    : DEFAULT_MICROPHONE_NOISE_SUPPRESSION;
}

export function normalizeMicrophoneAutoGainControl(value: unknown): boolean {
  return typeof value === "boolean"
    ? value
    : DEFAULT_MICROPHONE_AUTO_GAIN_CONTROL;
}

export function normalizeRealtimeInputNoiseReduction(
  value: unknown,
): RealtimeInputNoiseReduction {
  return REALTIME_INPUT_NOISE_REDUCTION_VALUES.has(value)
    ? (value as RealtimeInputNoiseReduction)
    : DEFAULT_REALTIME_INPUT_NOISE_REDUCTION;
}

export function normalizeVadThreshold(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_VAD_THRESHOLD;
  }

  const steppedValue =
    Math.round(value / VAD_THRESHOLD_STEP) * VAD_THRESHOLD_STEP;
  const clampedValue = Math.min(
    MAX_VAD_THRESHOLD,
    Math.max(MIN_VAD_THRESHOLD, steppedValue),
  );

  return Number(clampedValue.toFixed(2));
}

type VoiceChatAudioConstraintSettings = {
  microphoneDeviceId?: unknown;
  microphoneEchoCancellation?: unknown;
  microphoneNoiseSuppression?: unknown;
  microphoneAutoGainControl?: unknown;
};

export function createVoiceChatAudioConstraints(
  settings: VoiceChatAudioConstraintSettings,
  includeSelectedDevice = true,
): MediaTrackConstraints {
  const microphoneDeviceId = normalizeMicrophoneDeviceId(
    settings.microphoneDeviceId,
  );

  return {
    channelCount: 1,
    sampleRate: 16000,
    echoCancellation: normalizeMicrophoneEchoCancellation(
      settings.microphoneEchoCancellation,
    ),
    noiseSuppression: normalizeMicrophoneNoiseSuppression(
      settings.microphoneNoiseSuppression,
    ),
    autoGainControl: normalizeMicrophoneAutoGainControl(
      settings.microphoneAutoGainControl,
    ),
    ...(includeSelectedDevice && microphoneDeviceId
      ? { deviceId: { exact: microphoneDeviceId } }
      : {}),
  };
}
