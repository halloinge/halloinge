/** Detect decoder stalls independently of the polling loop: a frozen video is not a new observation. */
export class FrameClock {
  private mediaTime: number | null = null;
  private advancedAt: number | null = null;
  reset() {
    this.mediaTime = null;
    this.advancedAt = null;
  }
  sample(
    mediaTime: number | null,
    now: number
  ): "fresh" | "waiting" | "stalled" {
    if (this.advancedAt === null) this.advancedAt = now;
    if (mediaTime !== null && mediaTime !== this.mediaTime) {
      this.mediaTime = mediaTime;
      this.advancedAt = now;
      return "fresh";
    }
    return now - this.advancedAt > 550 ? "stalled" : "waiting";
  }
  isRecent(now: number) {
    return (
      this.mediaTime !== null &&
      this.advancedAt !== null &&
      now - this.advancedAt <= 550
    );
  }
}
