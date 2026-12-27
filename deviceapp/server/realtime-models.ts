export const SUPPORTED_REALTIME_MODELS = [
  "gpt-realtime-2.1",
  "gpt-realtime-2.1-mini",
] as const;

export type SupportedRealtimeModel = (typeof SUPPORTED_REALTIME_MODELS)[number];

export const DEFAULT_REALTIME_MODEL: SupportedRealtimeModel =
  "gpt-realtime-2.1";

export function configuredRealtimeModel(
  value: unknown,
  fallback: SupportedRealtimeModel = DEFAULT_REALTIME_MODEL,
): SupportedRealtimeModel {
  return SUPPORTED_REALTIME_MODELS.includes(value as SupportedRealtimeModel)
    ? (value as SupportedRealtimeModel)
    : fallback;
}
