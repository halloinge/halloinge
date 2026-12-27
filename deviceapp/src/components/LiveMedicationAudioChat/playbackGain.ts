export const SCENARIO_VOICE_CHAT_GAIN_MULTIPLIER = 4;

export function getVoiceChatPlaybackGain(
  effectiveVolumePercent: number,
  isScenarioChat: boolean,
): number {
  const normalizedVolume = Number.isFinite(effectiveVolumePercent)
    ? Math.min(100, Math.max(0, effectiveVolumePercent)) / 100
    : 0;

  return (
    normalizedVolume *
    (isScenarioChat ? SCENARIO_VOICE_CHAT_GAIN_MULTIPLIER : 1)
  );
}
