export const DEFAULT_VAD_SILENCE_DURATION_MS = 1200;
export const MIN_VAD_SILENCE_DURATION_MS = 300;
export const MAX_VAD_SILENCE_DURATION_MS = 3000;
export const VAD_SILENCE_DURATION_STEP_MS = 100;

export function normalizeVadSilenceDurationMs(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_VAD_SILENCE_DURATION_MS;
  }

  const steppedValue =
    Math.round(value / VAD_SILENCE_DURATION_STEP_MS) *
    VAD_SILENCE_DURATION_STEP_MS;

  return Math.min(
    MAX_VAD_SILENCE_DURATION_MS,
    Math.max(MIN_VAD_SILENCE_DURATION_MS, steppedValue),
  );
}
