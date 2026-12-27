export type DetailPoint = { x: number; y: number };
export type MediaPipeDetails = {
  version: 1;
  status: "ready" | "unavailable" | "skipped";
  hands: Array<{ side: "left" | "right" | "unknown"; points: DetailPoint[] }>;
  faces: Array<{ contours: Array<{ kind: "lips" | "eyes" | "face"; points: DetailPoint[] }> }>;
};
import type { IntakeFrame } from "./intakeObservation";

export type PreviewKeypoint = { x: number; y: number; confidence: number } | null;
export type PreviewDetection = { keypoints: PreviewKeypoint[] };
export type PreviewSelection = {
  frameIndex: number;
  selectionReason?: string;
  relevance: number;
  quality: number;
};
export type IntakePreviews = {
  mode?: "all-frames";
  runId: string;
  status: "ready" | "unavailable";
  message?: string;
  background?: {
    captureId?: string;
    requestedDurationMs?: number;
    requestedFrameCount?: number;
    jpeg: string;
    width: number;
    height: number;
    frameCount: number;
    durationMs: number;
    firstFrameAt: string;
    lastFrameAt: string;
  };
  frames: Array<{
    image?: { jpeg: string; width: number; height: number };
    frameIndex: number;
    capturedAt: string;
    detections: PreviewDetection[];
    mediaPipe?: MediaPipeDetails;
    selectedForDeepAi: boolean;
    selectionReason: string;
    relevance: number | null;
    quality: number | null;
  }>;
};

// Reuse at most ten existing frames from the final five seconds. Missing
// 500 ms bins are fine: previews must never delay or extend the recording.
export function longExposureFrames(frames: IntakeFrame[]): IntakeFrame[] {
  const end = Date.parse(frames.at(-1)?.capturedAt || "");
  if (!Number.isFinite(end)) return [];
  const bins = new Map<number, IntakeFrame>();
  for (const frame of frames) {
    const age = end - Date.parse(frame.capturedAt);
    if (age >= 0 && age < 5_000) bins.set(Math.floor(age / 500), frame);
  }
  return Array.from({ length: 10 }, (_, i) => bins.get(9 - i))
    .filter((frame): frame is IntakeFrame => Boolean(frame));
}

export function previewOverlays(input: {
  frames: IntakeFrame[];
  analysis: Array<{ detections?: Array<{ class_name?: string; keypoints?: PreviewKeypoint[] }> } | undefined>;
  selections: PreviewSelection[];
  sourceWidth: number;
  sourceHeight: number;
  width: number;
  height: number;
}): IntakePreviews["frames"] {
  const selected = new Map(input.selections.map((item) => [item.frameIndex, item]));
  const coordinate = (value: number, source: number, target: number) =>
    Math.round(Math.max(0, Math.min(target, value * target / source)) * 10) / 10;
  return input.frames.map((frame, frameIndex) => {
    const selection = selected.get(frameIndex);
    return {
      frameIndex,
      capturedAt: frame.capturedAt,
      detections: (input.analysis[frameIndex]?.detections || [])
        .filter((d) => d.class_name === "person" && Array.isArray(d.keypoints))
        .slice(0, 10)
        .map((d) => ({ keypoints: d.keypoints!.slice(0, 59).map((point) =>
          point && [point.x, point.y, point.confidence].every(Number.isFinite)
            ? { x: coordinate(point.x, input.sourceWidth, input.width),
                y: coordinate(point.y, input.sourceHeight, input.height),
                confidence: Math.round(Math.max(0, Math.min(1, point.confidence)) * 1000) / 1000 }
            : null) })),
      selectedForDeepAi: Boolean(selection),
      selectionReason: selection?.selectionReason || (selection
        ? "Als Evidenzbild für DeepAI ausgewählt."
        : "Nicht im an DeepAI übergebenen Evidenzsatz enthalten."),
      relevance: selection?.relevance ?? null,
      quality: selection?.quality ?? null,
    };
  });
}
