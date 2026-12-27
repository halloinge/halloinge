/** Presentation timestamps identify images; HTMLVideoElement.currentTime is only
 * a playback clock and may advance even when no new image was delivered. */
export type FrameStamp = Pick<
  VideoFrameCallbackMetadata,
  "mediaTime" | "presentedFrames"
>;
export type SamplingSummary = {
  method: "video-frame-callback";
  receivedFrames: number;
  missedCallbacks: number;
  discontinuities: number;
  maxMediaGapMs: number;
  firstMediaTimeMs: number | null;
  lastMediaTimeMs: number | null;
};
export class VideoFrameClock {
  private previous: FrameStamp | null = null;
  private intervals: number[] = [];
  private counts: SamplingSummary = this.empty();
  private empty(): SamplingSummary {
    return {
      method: "video-frame-callback",
      receivedFrames: 0,
      missedCallbacks: 0,
      discontinuities: 0,
      maxMediaGapMs: 0,
      firstMediaTimeMs: null,
      lastMediaTimeMs: null,
    };
  }
  reset(seed: FrameStamp | null = null) {
    this.previous = seed ? { ...seed } : null;
    this.intervals = [];
    this.counts = this.empty();
  }
  get summary(): SamplingSummary {
    return { ...this.counts };
  }
  sample(stamp: FrameStamp): "fresh" | "duplicate" | "gap" {
    if (
      !Number.isFinite(stamp.mediaTime) ||
      stamp.mediaTime < 0 ||
      !Number.isSafeInteger(stamp.presentedFrames) ||
      stamp.presentedFrames < 0
    ) {
      this.counts.discontinuities++;
      return "gap";
    }
    const previous = this.previous;
    if (
      previous &&
      stamp.mediaTime === previous.mediaTime &&
      stamp.presentedFrames >= previous.presentedFrames
    ) {
      this.previous = { ...stamp };
      return "duplicate";
    }
    this.previous = { ...stamp };
    this.counts.receivedFrames++;
    this.counts.firstMediaTimeMs ??= stamp.mediaTime * 1000;
    this.counts.lastMediaTimeMs = stamp.mediaTime * 1000;
    if (!previous) return "fresh";
    const dt = stamp.mediaTime - previous.mediaTime;
    const skipped = Math.max(
      0,
      stamp.presentedFrames - previous.presentedFrames - 1
    );
    this.counts.missedCallbacks += skipped;
    this.counts.maxMediaGapMs = Math.max(this.counts.maxMediaGapMs, dt * 1000);
    const sorted = [...this.intervals].sort((a, b) => a - b);
    const expected = sorted[Math.floor(sorted.length / 2)];
    // A compositor counter cannot detect frames dropped before presentation.
    // Once the cadence is known, a missing media timestamp is also a gap.
    const irregular =
      sorted.length >= 3 && dt > Math.max(expected * 1.75, expected + 0.004);
    if (
      dt <= 0 ||
      dt > 0.150001 ||
      skipped > 0 ||
      stamp.presentedFrames <= previous.presentedFrames ||
      irregular
    ) {
      this.counts.discontinuities++;
      return "gap";
    }
    this.intervals.push(dt);
    if (this.intervals.length > 9) this.intervals.shift();
    return "fresh";
  }
}

type FrameVideo = Pick<
  HTMLVideoElement,
  "requestVideoFrameCallback" | "cancelVideoFrameCallback"
>;
/** The callback reads the frame synchronously. Cancelling also neutralizes an
 * already queued callback, so changing the source cannot update an old track. */
export function observeVideoFrames(
  video: FrameVideo,
  consume: (stamp: FrameStamp) => void
): (() => void) | null {
  if (
    typeof video.requestVideoFrameCallback !== "function" ||
    typeof video.cancelVideoFrameCallback !== "function"
  )
    return null;
  let active = true,
    id: number;
  const callback: VideoFrameRequestCallback = (_now, metadata) => {
    if (!active) return;
    consume({
      mediaTime: metadata.mediaTime,
      presentedFrames: metadata.presentedFrames,
    });
    if (active) id = video.requestVideoFrameCallback(callback);
  };
  id = video.requestVideoFrameCallback(callback);
  return () => {
    active = false;
    video.cancelVideoFrameCallback(id);
  };
}
