export type DetailPoint = { x: number; y: number };
export type MediaPipeDetails = {
  version: 1;
  status: "ready" | "unavailable" | "skipped";
  hands: Array<{ side: "left" | "right" | "unknown"; points: DetailPoint[] }>;
  faces: Array<{ contours: Array<{ kind: "lips" | "eyes" | "face"; points: DetailPoint[] }> }>;
};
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

