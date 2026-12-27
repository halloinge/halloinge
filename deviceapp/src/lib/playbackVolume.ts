/** System volume is applied downstream: never multiply the same level twice. */
export function playbackVolumePercent(
  scope: "app" | "system",
  percent: number,
  muted: boolean,
  ready = true,
): number {
  if (!ready) return 0;
  if (scope === "system") return 100;
  return muted || !Number.isFinite(percent) ? 0 : Math.max(0, Math.min(100, percent));
}
