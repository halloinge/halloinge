import type { IntakeFrame } from "./intakeObservation";

export type BackgroundCaptureRequest = {
  requestId: string; status: string; durationSeconds: number; targetFrames: number;
  frameCount: number; expiresAt: string; backgroundId?: string;
};

// Sampling uses elapsed time, never callback counts. A sleeping tab skips old
// slots instead of filling the exposure with a burst of near-identical frames.
export class BackgroundCaptureSession {
  frames: IntakeFrame[] = [];
  private slot = 0;
  constructor(readonly request: BackgroundCaptureRequest, readonly startedAt: number) {}
  tick(now: number, capture: () => string | null | undefined) {
    const slot = Math.min(this.request.targetFrames, Math.floor((now - this.startedAt) /
      (this.request.durationSeconds * 1000 / this.request.targetFrames)));
    if (slot > this.slot) {
      this.slot = slot;
      try {
        const image = now <= this.startedAt + this.request.durationSeconds * 1000 + 1000 ? capture() : null;
        if (image) this.frames.push({ image, capturedAt: new Date(now).toISOString() });
      } catch { /* Camera loss must not interrupt the regular intake loop. */ }
    }
    return now - this.startedAt >= this.request.durationSeconds * 1000;
  }
}
