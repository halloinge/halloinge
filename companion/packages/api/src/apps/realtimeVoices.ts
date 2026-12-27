export const REALTIME_VOICES = [
  'alloy',
  'ash',
  'ballad',
  'coral',
  'echo',
  'sage',
  'shimmer',
  'verse',
  'marin',
  'cedar',
] as const;

export type RealtimeVoice = (typeof REALTIME_VOICES)[number];

export const DEFAULT_REALTIME_VOICE: RealtimeVoice = 'marin';

export function configuredRealtimeVoice(value: unknown): RealtimeVoice {
  return REALTIME_VOICES.includes(value as RealtimeVoice)
    ? (value as RealtimeVoice)
    : DEFAULT_REALTIME_VOICE;
}
