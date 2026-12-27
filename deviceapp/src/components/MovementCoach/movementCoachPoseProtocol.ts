import type { PoseDetection, PosePoint } from "./movementCoachEngine";

export type MediaPipePoseLandmark = {
  x: number;
  y: number;
  z?: number;
  visibility: number;
};

const MEDIAPIPE_TO_COCO_KEYPOINTS = [
  0, // nose
  2, // left eye
  5, // right eye
  7, // left ear
  8, // right ear
  11, // left shoulder
  12, // right shoulder
  13, // left elbow
  14, // right elbow
  15, // left wrist
  16, // right wrist
  23, // left hip
  24, // right hip
  25, // left knee
  26, // right knee
  27, // left ankle
  28, // right ankle
] as const;

export function mediaPipeLandmarksToPose(
  landmarks: readonly MediaPipePoseLandmark[] | null | undefined,
  width: number,
  height: number,
): PoseDetection | null {
  if (!landmarks || landmarks.length < 29 || width <= 0 || height <= 0) {
    return null;
  }

  const keypoints: PosePoint[] = MEDIAPIPE_TO_COCO_KEYPOINTS.map((index) => {
    const landmark = landmarks[index];
    return {
      x: landmark.x * width,
      y: landmark.y * height,
      confidence: Number.isFinite(landmark.visibility)
        ? landmark.visibility
        : 0,
    };
  });
  const visiblePoints = keypoints.filter((point) => point.confidence >= 0.2);
  const confidence = visiblePoints.length
    ? visiblePoints.reduce((sum, point) => sum + point.confidence, 0) /
      visiblePoints.length
    : 0;
  const xValues = visiblePoints.map(({ x }) => x);
  const yValues = visiblePoints.map(({ y }) => y);

  return {
    class_name: "person",
    confidence,
    keypoints,
    box: visiblePoints.length
      ? {
          x1: Math.max(0, Math.min(...xValues)),
          y1: Math.max(0, Math.min(...yValues)),
          x2: Math.min(width, Math.max(...xValues)),
          y2: Math.min(height, Math.max(...yValues)),
        }
      : undefined,
  };
}

export type MovementCoachPoseWorkerRequest =
  | {
      type: "initialize";
      numPoses?: 1 | 2;
    }
  | {
      type: "detect";
      id: number;
      frame: ImageBitmap;
      timestamp: number;
    };

export type MovementCoachPoseWorkerResponse =
  | {
      type: "ready";
      delegate: "GPU" | "CPU";
    }
  | {
      type: "result";
      id: number;
      pose: PoseDetection | null;
      width: number;
      height: number;
      inferenceMs: number;
      timestamp: number;
      landmarks: MediaPipePoseLandmark[];
      personCount: number;
    }
  | {
      type: "error";
      id?: number;
      message: string;
    };
