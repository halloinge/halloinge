import { CONF_THRESH } from "./videoScan.shared";

type Point = {
  x: number;
  y: number;
};

type Keypoint = Point & {
  confidence?: number;
};

type Detection = {
  class_name?: string;
  box?: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  };
  keypoints?: Array<Keypoint | undefined>;
};

type YoloAnalysisFrame = {
  detections?: Detection[];
};

export type FallFrameScore = {
  frameIndex: number;
  score: number;
};

type FallFrameSelection = {
  selectedIndices: number[];
  frameScores: FallFrameScore[];
};

const MIN_WINDOW_SIZE = 1;
const BODY_INDEXES = [5, 6, 11, 12, 13, 14, 15, 16];

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

const getPrimaryPersonDetection = (detections?: Detection[]) => {
  const persons = (detections || []).filter(
    (detection) =>
      detection?.class_name === "person" &&
      Array.isArray(detection?.keypoints) &&
      detection?.box,
  );

  return persons.reduce<Detection | null>((best, detection) => {
    if (!best?.box) return detection;

    const bestArea = (best.box.x2 - best.box.x1) * (best.box.y2 - best.box.y1);
    const currentArea =
      (detection.box!.x2 - detection.box!.x1) *
      (detection.box!.y2 - detection.box!.y1);

    return currentArea > bestArea ? detection : best;
  }, null);
};

const getConfidentBodyPoints = (
  keypoints: Array<Keypoint | undefined> | undefined,
) => {
  return BODY_INDEXES.map((index) => keypoints?.[index]).filter(
    (point): point is Keypoint =>
      Boolean(point) && (point?.confidence ?? 0) >= CONF_THRESH,
  );
};

export const getFallFrameScore = (
  frame: YoloAnalysisFrame | undefined,
  frameIndex: number,
): FallFrameScore => {
  const person = getPrimaryPersonDetection(frame?.detections);

  if (!person?.box) {
    return { frameIndex, score: 0 };
  }

  const boxWidth = person.box.x2 - person.box.x1;
  const boxHeight = person.box.y2 - person.box.y1;
  const aspectScore = clamp(boxWidth / Math.max(boxHeight, 1) - 0.85, 0, 1.25);
  const bodyPoints = getConfidentBodyPoints(person.keypoints);
  const bodySpreadScore =
    bodyPoints.length >= 4
      ? clamp(
          (Math.max(...bodyPoints.map((point) => point.x)) -
            Math.min(...bodyPoints.map((point) => point.x))) /
            Math.max(
              Math.max(...bodyPoints.map((point) => point.y)) -
                Math.min(...bodyPoints.map((point) => point.y)),
              1,
            ) -
            0.8,
          0,
          1.25,
        )
      : 0;

  return {
    frameIndex,
    score: Math.max(aspectScore, bodySpreadScore) * 100,
  };
};

export function selectLikelyFallFrames(
  analysis: YoloAnalysisFrame[] = [],
  desiredWindowSize = 30,
): FallFrameSelection {
  const frameScores = analysis.map((frame, frameIndex) =>
    getFallFrameScore(frame, frameIndex),
  );
  const safeWindowSize = clamp(
    desiredWindowSize,
    MIN_WINDOW_SIZE,
    Math.max(frameScores.length, MIN_WINDOW_SIZE),
  );

  if (!frameScores.length) {
    return { selectedIndices: [], frameScores };
  }

  let bestStart = 0;
  let bestSum = -1;
  let rollingSum = 0;

  for (let index = 0; index < frameScores.length; index += 1) {
    rollingSum += frameScores[index].score;
    if (index >= safeWindowSize) {
      rollingSum -= frameScores[index - safeWindowSize].score;
    }

    if (index < safeWindowSize - 1) {
      continue;
    }

    if (rollingSum > bestSum) {
      bestSum = rollingSum;
      bestStart = index - safeWindowSize + 1;
    }
  }

  return {
    frameScores,
    selectedIndices: Array.from(
      { length: safeWindowSize },
      (_, offset) => bestStart + offset,
    ).filter((index) => index < frameScores.length),
  };
}
