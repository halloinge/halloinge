export type IntakeFrame = { image: string; capturedAt: string };
// Memo's removal event can arrive 12–18 seconds after the physical action.
// Keep enough history to include preparation before that action as well.
export const PRE_ROLL_MS = 30_000;
export const POST_ROLL_MS = 50_000;
export class IntakeObservationError extends Error {
  constructor(public readonly problem: "person_not_detected") {
    super(problem);
  }
}
export function retainRecentFrames(frames: IntakeFrame[], now: number) {
  return frames.filter(
    (frame) => Date.parse(frame.capturedAt) >= now - PRE_ROLL_MS
  );
}
export function recognizedIntake(result: {
  tookMedication?: unknown;
  probability?: unknown;
  needsMoreImages?: unknown;
}) {
  if (result.needsMoreImages === true || result.tookMedication === false)
    return false;
  return (
    result.tookMedication === true ||
    (typeof result.probability === "number" && result.probability >= 50)
  );
}
export function observationPhase(input: {
  now: number;
  scheduledAt: number;
  timeoutMinutes: number;
  receivedAt?: number;
}) {
  if (input.receivedAt !== undefined)
    return input.now >= input.receivedAt + POST_ROLL_MS
      ? "queued"
      : "recording";
  return input.now >= input.scheduledAt + input.timeoutMinutes * 60_000
    ? "question"
    : "waiting";
}
