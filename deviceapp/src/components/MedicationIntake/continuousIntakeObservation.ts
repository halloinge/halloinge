import { selectLikelyIntakeFrames } from "../AiScanner/VideoScanner/videoScan.intakeFrames";
import { PRE_ROLL_MS, POST_ROLL_MS, type IntakeFrame } from "./intakeObservation";

// Match the ordinary intake YOLO cadence (15 camera FPS / stride 3), but
// discard unselected footage as we go, even for a three-hour observation.
export const CONTINUOUS_SAMPLE_MS = 200;
export const CONTINUOUS_BATCH_SIZE = 10;
const WINDOW_MS = PRE_ROLL_MS + POST_ROLL_MS;
const MAX_WINDOW_FRAMES = Math.ceil(WINDOW_MS / CONTINUOUS_SAMPLE_MS) + 1;
export type IntakePose = NonNullable<Parameters<typeof selectLikelyIntakeFrames>[0]>[number] & { error?: string };
export type PoseIntakeFrame = IntakeFrame & { pose: IntakePose };

export function usesContinuousIntake(settings: { withoutAnaboxTrigger?: boolean; triggerSource?: string }, isTest?: boolean) {
  return !isTest && settings.withoutAnaboxTrigger === true && settings.triggerSource !== "puck";
}

export class ContinuousIntakeObservation {
  private pending: IntakeFrame[] = [];
  private recent: PoseIntakeFrame[] = [];
  private best: PoseIntakeFrame[] = [];
  private peakAt = 0;
  private peakScore = -1;
  private hasPerson = false;
  private lastCaptureAt = -Infinity;
  private closed = false;
  sampledFrames = 0;
  droppedFrames = 0;
  analyzedFrames = 0;
  failedFrames = 0;

  constructor(private readonly personTracking = true) {}

  wantsFrame(now: number) { return !this.closed && now - this.lastCaptureAt >= CONTINUOUS_SAMPLE_MS; }

  capture(frame: IntakeFrame) {
    const now = Date.parse(frame.capturedAt);
    if (this.closed || now - this.lastCaptureAt < CONTINUOUS_SAMPLE_MS) return;
    this.lastCaptureAt = now;
    this.sampledFrames++;
    this.pending.push(frame);
    // Backpressure: keep fresh frames instead of accumulating an inference backlog.
    if (this.pending.length > CONTINUOUS_BATCH_SIZE) {
      this.pending.shift();
      this.droppedFrames++;
    }
  }

  takeBatch(final = false) {
    if (this.closed || (!final && this.pending.length < CONTINUOUS_BATCH_SIZE)) return [];
    return this.pending.splice(0, CONTINUOUS_BATCH_SIZE);
  }

  accept(batch: IntakeFrame[], analysis: IntakePose[]) {
    if (this.closed || !batch.length) return;
    const frames = batch.map((frame, index) => ({ ...frame,
      pose: analysis[index] || { error: "YOLO returned no result for frame" },
    }));
    this.analyzedFrames += frames.length;
    this.failedFrames += frames.filter(frame => frame.pose.error).length;
    const now = Date.parse(frames[frames.length - 1].capturedAt);
    this.recent = [...this.recent, ...frames]
      .filter(frame => Date.parse(frame.capturedAt) >= now - WINDOW_MS).slice(-MAX_WINDOW_FRAMES);

    // Score only a contiguous recent segment. Network stalls must not turn
    // unrelated movements into an apparent approach/contact/retreat sequence.
    let segmentStart = 0;
    for (let i = 1; i < this.recent.length; i++) {
      if (Date.parse(this.recent[i].capturedAt) - Date.parse(this.recent[i - 1].capturedAt) > 1000) segmentStart = i;
    }
    const segment = this.recent.slice(segmentStart);
    const selection = selectLikelyIntakeFrames(segment.map(frame => frame.pose), 15, {
      sampleIntervalMs: CONTINUOUS_SAMPLE_MS, frameStride: 1, personTracking: { enabled: this.personTracking },
    });
    const hasPerson = (index: number) => segment[index].pose.detections?.some(detection => detection.class_name === "person") === true;
    const peak = selection.frameScores.reduce<(typeof selection.frameScores)[number] | null>(
      (best, score) => !best || score.score > best.score ||
        (score.score === best.score && hasPerson(score.frameIndex) && !hasPerson(best.frameIndex)) ? score : best, null);
    if (peak && (peak.score > this.peakScore || (peak.score === this.peakScore && hasPerson(peak.frameIndex) && !this.hasPerson))) {
      this.hasPerson = hasPerson(peak.frameIndex);
      this.peakScore = peak.score;
      this.peakAt = Date.parse(segment[peak.frameIndex].capturedAt);
      this.best = this.recent.filter(frame => Date.parse(frame.capturedAt) >= this.peakAt - PRE_ROLL_MS &&
        Date.parse(frame.capturedAt) <= this.peakAt + POST_ROLL_MS);
    } else {
      const last = Date.parse(this.best.at(-1)?.capturedAt || "") || -Infinity;
      this.best.push(...frames.filter(frame => Date.parse(frame.capturedAt) > last &&
        Date.parse(frame.capturedAt) <= this.peakAt + POST_ROLL_MS));
    }
    this.best = this.best.slice(0, MAX_WINDOW_FRAMES);
  }

  finish(): PoseIntakeFrame[] {
    const frames = this.best.length ? this.best : this.recent;
    this.clear();
    return frames;
  }

  clear() {
    this.closed = true;
    this.pending = [];
    this.recent = [];
    this.best = [];
  }

  get pendingCount() { return this.pending.length; }
  get retainedCount() { return this.pending.length + this.recent.length + this.best.length; }
}

// Two calls, with at most 1x + 2x the ordinary first-pass image allowance.
// Model, resolution, prompt and output-token limit stay identical to ANABOX.
export function continuousEvidenceLimit(initialFrames: number, attempt: number, proposedLimit: number) {
  if (attempt > 2) return 0;
  return Math.min(proposedLimit, Math.max(1, initialFrames) * (attempt === 1 ? 1 : 2));
}
