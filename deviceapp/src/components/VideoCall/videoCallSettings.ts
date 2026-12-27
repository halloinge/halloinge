export const VIDEO_CALL_AUTO_ACCEPT_DELAY_MS = 30_000;

export function isVideoCallAutoAcceptEnabled(value: unknown): boolean {
  return value === true;
}
