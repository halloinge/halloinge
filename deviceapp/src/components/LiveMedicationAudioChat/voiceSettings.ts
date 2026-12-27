export const REALTIME_VOICES = [
  "alloy",
  "ash",
  "ballad",
  "coral",
  "echo",
  "sage",
  "shimmer",
  "verse",
  "marin",
  "cedar",
] as const;

export type RealtimeVoice = (typeof REALTIME_VOICES)[number];

export const DEFAULT_REALTIME_VOICE: RealtimeVoice = "marin";

const REALTIME_VOICE_SET = new Set<string>(REALTIME_VOICES);

export function isRealtimeVoice(value: unknown): value is RealtimeVoice {
  return typeof value === "string" && REALTIME_VOICE_SET.has(value);
}

export function normalizeRealtimeVoice(value: unknown): RealtimeVoice {
  return isRealtimeVoice(value) ? value : DEFAULT_REALTIME_VOICE;
}
