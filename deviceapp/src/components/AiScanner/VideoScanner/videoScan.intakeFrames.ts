import { CONF_THRESH } from "./videoScan.shared";
import {
  trackPersonsAcrossFrames,
  type TrackableAnalysisFrame,
  type TrackablePersonDetection,
} from "./videoScan.personTracking";

type Point = {
  x: number;
  y: number;
};

type Keypoint = Point & {
  confidence?: number;
};

export type IntakeKeypointSchema = "coco17" | "wholebody59" | "unknown";
export type IntakeHand = "left" | "right";
export type IntakeScoringMode = "legacy" | "hand-aware-v2";

type Detection = TrackablePersonDetection & {
  class_name?: string;
  confidence?: number;
  box?: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  };
  keypoints?: Array<Keypoint | undefined>;
  keypoint_schema?: IntakeKeypointSchema;
  keypointSchema?: IntakeKeypointSchema;
  keypoint_count?: number;
  trackId?: number;
};

type YoloAnalysisFrame = {
  detections?: Detection[];
};

export type IntakeFrameScore = {
  frameIndex: number;
  score: number;
  spatialScore: number;
  temporalScore: number;
  approachScore: number;
  retreatScore: number;
  sequenceCompleteness: number;
  temporalContext: number;
  temporalPhase: "approach" | "interaction" | "retreat" | "context";
  handDistance: number | null;
  mouthConfidence: number;
  handConfidence: number;
  closeness: number;
  activeHand: IntakeHand | null;
  sameHandContinuity: number;
  leftHandDistance: number | null;
  rightHandDistance: number | null;
  leftHandConfidence: number;
  rightHandConfidence: number;
  leftHandCloseness: number;
  rightHandCloseness: number;
  approachFrameIndex: number | null;
  contactFrameIndex: number | null;
  retreatFrameIndex: number | null;
  scoringMode: IntakeScoringMode;
  keypointSchema: IntakeKeypointSchema;
  selected: boolean;
  trackId: number | null;
};

export type IntakeTemporalEvent = {
  hand: IntakeHand | null;
  approachFrameIndex: number | null;
  contactFrameIndex: number | null;
  retreatFrameIndex: number | null;
  sequenceCompleteness: number;
  sameHandContinuity: number;
  score: number;
};

export type IntakeFrameSelection = {
  frameScores: IntakeFrameScore[];
  selectedIndices: number[];
  selectedSet: Set<number>;
  windowStart: number;
  windowSize: number;
  scoringMode: IntakeScoringMode;
  event: IntakeTemporalEvent | null;
  selectedTrackId: number | null;
  trackedAnalysis: Array<YoloAnalysisFrame | undefined>;
  trackCandidates: IntakeTrackCandidate[];
};

export type IntakeTrackCandidate = {
  trackId: number;
  score: number;
  handToMouthScore: number;
  continuityScore: number;
  observationCount: number;
  event: IntakeTemporalEvent | null;
};

export type IntakePersonTrackingOptions = {
  enabled: boolean;
};

export type IntakeTemporalScoringOptions = {
  sampleIntervalMs?: number;
  temporalWindowMs?: number;
  frameStride?: number;
  scoringMode?: IntakeScoringMode;
  personTracking?: IntakePersonTrackingOptions;
};

const FACE_INDEXES = [0, 1, 2, 3, 4];
const NOSE_INDEX = 0;
const SHOULDER_INDEXES = [5, 6];
const LEFT_WRIST_INDEX = 9;
const RIGHT_WRIST_INDEX = 10;
const LEFT_HAND_START = 17;
const RIGHT_HAND_START = 38;
const HAND_KEYPOINT_COUNT = 21;
const MIN_WINDOW_SIZE = 1;
const DEFAULT_SAMPLE_INTERVAL_MS = 100;
const DEFAULT_TEMPORAL_WINDOW_MS = 1_000;
const MAX_TEMPORAL_RADIUS_FRAMES = 20;
const SPATIAL_SCORE_WEIGHT = 0.7;
const TEMPORAL_SCORE_WEIGHT = 0.3;
const TEMPORAL_PROMINENCE_RANGE = 0.45;
const DEFAULT_SCORING_MODE: IntakeScoringMode = "hand-aware-v2";

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

const distance = (a: Point, b: Point) => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
};

const averagePoint = (points: Keypoint[]) => {
  const sum = points.reduce<{ x: number; y: number; confidence: number }>(
    (acc, point) => ({
      x: acc.x + point.x,
      y: acc.y + point.y,
      confidence: acc.confidence + (point.confidence ?? 0),
    }),
    { x: 0, y: 0, confidence: 0 },
  );

  return {
    x: sum.x / points.length,
    y: sum.y / points.length,
    confidence: sum.confidence / points.length,
  };
};

const getConfidentPoint = (
  keypoints: Array<Keypoint | undefined> | undefined,
  index: number,
  threshold = CONF_THRESH,
) => {
  const point = keypoints?.[index];
  if (!point) return null;
  if ((point.confidence ?? 0) < threshold) return null;
  return point;
};

const getConfidentPoints = (
  keypoints: Array<Keypoint | undefined> | undefined,
  indexes: number[],
  threshold = CONF_THRESH,
) =>
  indexes
    .map((index) => getConfidentPoint(keypoints, index, threshold))
    .filter((point): point is Keypoint => Boolean(point));

const getPrimaryPersonDetection = (detections?: Detection[]) => {
  const persons = (detections || []).filter(
    (detection) =>
      detection?.class_name === "person" &&
      Array.isArray(detection?.keypoints) &&
      detection?.box,
  );

  return persons.reduce<Detection | null>((best, detection) => {
    if (!best?.box) return detection;

    const bestArea =
      (best.box.x2 - best.box.x1) * (best.box.y2 - best.box.y1);
    const currentArea =
      (detection.box!.x2 - detection.box!.x1) *
      (detection.box!.y2 - detection.box!.y1);

    return currentArea > bestArea ? detection : best;
  }, null);
};

const resolveKeypointSchema = (detection: Detection | null) => {
  const declaredSchema =
    detection?.keypoint_schema || detection?.keypointSchema;
  if (declaredSchema === "coco17" || declaredSchema === "wholebody59") {
    return declaredSchema;
  }

  const count = detection?.keypoint_count || detection?.keypoints?.length || 0;
  if (count >= 59) return "wholebody59";
  if (count === 17) return "coco17";
  return "unknown";
};

const estimateMouthPoint = (
  keypoints: Array<Keypoint | undefined> | undefined,
  personBox: Detection["box"],
) => {
  const facePoints = getConfidentPoints(keypoints, FACE_INDEXES);
  const nose = getConfidentPoint(keypoints, NOSE_INDEX);
  if (!nose && facePoints.length < 2) {
    return null;
  }

  const avg = facePoints.length ? averagePoint(facePoints) : null;
  const eyes = getConfidentPoints(keypoints, [1, 2]);
  const ears = getConfidentPoints(keypoints, [3, 4]);
  const shoulders = getConfidentPoints(keypoints, SHOULDER_INDEXES);

  let faceWidth = 0;
  if (eyes.length === 2) {
    faceWidth = distance(eyes[0], eyes[1]);
  } else if (ears.length === 2) {
    faceWidth = distance(ears[0], ears[1]);
  }

  const headAnchor = nose || avg!;
  const shoulderMidpoint = shoulders.length
    ? averagePoint(shoulders)
    : null;
  const personHeight = personBox
    ? Math.max(0, personBox.y2 - personBox.y1)
    : 0;
  const shoulderDistance = shoulderMidpoint
    ? Math.max(0, shoulderMidpoint.y - headAnchor.y)
    : 0;

  // COCO-17 has a nose and wrists, but neither mouth nor fingertips. Estimate
  // the mouth below the nose using upper-body scale. The following distance
  // normalization deliberately includes an allowance for the unobserved hand
  // length; otherwise a wrist can never geometrically reach the mouth.
  const mouthYOffset = clamp(
    Math.max(
      shoulderDistance * 0.38,
      personHeight * 0.055,
      faceWidth * 0.28,
      14,
    ),
    10,
    Math.max(personHeight * 0.12, 28),
  );

  return {
    x: headAnchor.x,
    y: headAnchor.y + mouthYOffset,
    confidence: nose?.confidence ?? avg?.confidence ?? 0,
    faceWidth,
  };
};

const getHandCandidates = (
  keypoints: Array<Keypoint | undefined> | undefined,
  schema: IntakeKeypointSchema,
) => {
  const leftWrist = getConfidentPoint(keypoints, LEFT_WRIST_INDEX);
  const rightWrist = getConfidentPoint(keypoints, RIGHT_WRIST_INDEX);

  const leftHand =
    schema === "wholebody59"
      ? getConfidentPoints(
          keypoints,
          Array.from(
            { length: HAND_KEYPOINT_COUNT },
            (_, offset) => LEFT_HAND_START + offset,
          ),
        )
      : [];
  const rightHand =
    schema === "wholebody59"
      ? getConfidentPoints(
          keypoints,
          Array.from(
            { length: HAND_KEYPOINT_COUNT },
            (_, offset) => RIGHT_HAND_START + offset,
          ),
        )
      : [];

  return {
    left: [leftWrist, ...leftHand].filter(
      (point): point is Keypoint => Boolean(point),
    ),
    right: [rightWrist, ...rightHand].filter(
      (point): point is Keypoint => Boolean(point),
    ),
  };
};

type HandMeasurement = {
  distance: number | null;
  confidence: number;
  closeness: number;
  spatialScore: number;
};

const emptyHandMeasurement = (): HandMeasurement => ({
  distance: null,
  confidence: 0,
  closeness: 0,
  spatialScore: 0,
});

function measureHand(
  points: Keypoint[],
  mouth: ReturnType<typeof estimateMouthPoint>,
  normalizationBase: number,
): HandMeasurement {
  if (!mouth || !points.length) return emptyHandMeasurement();

  let closestDistance = Number.POSITIVE_INFINITY;
  let confidence = 0;
  for (const point of points) {
    const currentDistance = distance(point, mouth);
    if (currentDistance < closestDistance) {
      closestDistance = currentDistance;
      confidence = point.confidence ?? 0;
    }
  }

  const closeness = clamp(1 - closestDistance / normalizationBase, 0, 1);
  return {
    distance: Number.isFinite(closestDistance) ? closestDistance : null,
    confidence,
    closeness,
    spatialScore:
      closeness *
      100 *
      clamp((mouth.confidence + confidence) / 2, 0, 1),
  };
}

const getFrameScore = (
  frame: YoloAnalysisFrame | undefined,
  frameIndex: number,
): IntakeFrameScore => {
  const person = getPrimaryPersonDetection(frame?.detections);
  const keypointSchema = resolveKeypointSchema(person);
  const mouth = estimateMouthPoint(person?.keypoints, person?.box);
  const hands = getHandCandidates(person?.keypoints, keypointSchema);
  const hasHand = hands.left.length > 0 || hands.right.length > 0;

  if (!person?.box || !mouth || !hasHand) {
    return {
      frameIndex,
      score: 0,
      spatialScore: 0,
      temporalScore: 0,
      approachScore: 0,
      retreatScore: 0,
      sequenceCompleteness: 0,
      temporalContext: 0,
      temporalPhase: "context",
      handDistance: null,
      mouthConfidence: mouth?.confidence ?? 0,
      handConfidence: 0,
      closeness: 0,
      activeHand: null,
      sameHandContinuity: 0,
      leftHandDistance: null,
      rightHandDistance: null,
      leftHandConfidence: 0,
      rightHandConfidence: 0,
      leftHandCloseness: 0,
      rightHandCloseness: 0,
      approachFrameIndex: null,
      contactFrameIndex: null,
      retreatFrameIndex: null,
      scoringMode: DEFAULT_SCORING_MODE,
      keypointSchema,
      selected: false,
      trackId: person?.trackId ?? null,
    };
  }

  const personWidth = person.box.x2 - person.box.x1;
  const personHeight = person.box.y2 - person.box.y1;
  const usesWristOnlyGeometry = keypointSchema !== "wholebody59";
  const normalizationBase = usesWristOnlyGeometry
    ? Math.max(
        mouth.faceWidth * 1.8 || 0,
        personWidth * 0.34,
        personHeight * 0.25,
        36,
      )
    : Math.max(
        mouth.faceWidth * 1.1 || 0,
        personWidth * 0.2,
        personHeight * 0.14,
        24,
      );

  const left = measureHand(hands.left, mouth, normalizationBase);
  const right = measureHand(hands.right, mouth, normalizationBase);
  const activeHand: IntakeHand =
    left.spatialScore >= right.spatialScore ? "left" : "right";
  const best = activeHand === "left" ? left : right;

  return {
    frameIndex,
    score: best.spatialScore,
    spatialScore: best.spatialScore,
    temporalScore: 0,
    approachScore: 0,
    retreatScore: 0,
    sequenceCompleteness: 0,
    temporalContext: 0,
    temporalPhase: "context",
    handDistance: best.distance,
    mouthConfidence: mouth.confidence,
    handConfidence: best.confidence,
    closeness: best.closeness,
    activeHand,
    sameHandContinuity: 0,
    leftHandDistance: left.distance,
    rightHandDistance: right.distance,
    leftHandConfidence: left.confidence,
    rightHandConfidence: right.confidence,
    leftHandCloseness: left.closeness,
    rightHandCloseness: right.closeness,
    approachFrameIndex: null,
    contactFrameIndex: null,
    retreatFrameIndex: null,
    scoringMode: DEFAULT_SCORING_MODE,
    keypointSchema,
    selected: false,
    trackId: person.trackId ?? null,
  };
};

type TemporalMeasurement = {
  temporalScore: number;
  approachScore: number;
  retreatScore: number;
  sequenceCompleteness: number;
  temporalContext: number;
  temporalPhase: IntakeFrameScore["temporalPhase"];
  sameHandContinuity: number;
  approachFrameIndex: number | null;
  contactFrameIndex: number;
  retreatFrameIndex: number | null;
};

function smoothedTrack(
  frameScores: IntakeFrameScore[],
  hand: IntakeHand | null,
  frameStride: number,
) {
  const distanceFor = (score: IntakeFrameScore) =>
    hand === "left"
      ? score.leftHandDistance
      : hand === "right"
        ? score.rightHandDistance
        : score.handDistance;
  const closenessFor = (score: IntakeFrameScore) =>
    hand === "left"
      ? score.leftHandCloseness
      : hand === "right"
        ? score.rightHandCloseness
        : score.closeness;

  return frameScores.map((frameScore, frameIndex) => {
    if (distanceFor(frameScore) === null) return null;
    const values = frameScores
      .slice(
        Math.max(0, frameIndex - frameStride),
        frameIndex + frameStride + 1,
      )
      .filter((candidate) => distanceFor(candidate) !== null)
      .map(closenessFor);
    return values.length
      ? values.reduce((total, value) => total + value, 0) / values.length
      : null;
  });
}

function minimumValueIndex(
  values: Array<number | null>,
  start: number,
  end: number,
) {
  let bestIndex: number | null = null;
  let bestValue = Number.POSITIVE_INFINITY;
  for (let index = start; index < end; index += 1) {
    const value = values[index];
    if (value !== null && value < bestValue) {
      bestIndex = index;
      bestValue = value;
    }
  }
  return bestIndex;
}

function temporalMeasurement(
  track: Array<number | null>,
  frameIndex: number,
  temporalRadius: number,
  frameStride: number,
): TemporalMeasurement | null {
  const currentCloseness = track[frameIndex];
  if (currentCloseness === null) return null;

  const previousStart = Math.max(0, frameIndex - temporalRadius);
  const nextEnd = Math.min(track.length, frameIndex + temporalRadius + 1);
  const previousValues = track
    .slice(previousStart, frameIndex)
    .filter((value): value is number => value !== null);
  const nextValues = track
    .slice(frameIndex + 1, nextEnd)
    .filter((value): value is number => value !== null);
  const expectedPrevious = Math.ceil(
    (frameIndex - previousStart) / frameStride,
  );
  const expectedNext = Math.ceil(
    (nextEnd - frameIndex - 1) / frameStride,
  );
  const previousCoverage = expectedPrevious
    ? previousValues.length / expectedPrevious
    : 0;
  const nextCoverage = expectedNext ? nextValues.length / expectedNext : 0;
  const temporalContext = clamp(
    Math.min(previousCoverage, nextCoverage),
    0,
    1,
  );
  const approachScore = previousValues.length
    ? clamp(
        (currentCloseness - Math.min(...previousValues)) /
          TEMPORAL_PROMINENCE_RANGE,
        0,
        1,
      )
    : 0;
  const retreatScore = nextValues.length
    ? clamp(
        (currentCloseness - Math.min(...nextValues)) /
          TEMPORAL_PROMINENCE_RANGE,
        0,
        1,
      )
    : 0;
  const sequenceCompleteness = Math.sqrt(approachScore * retreatScore);
  const temporalScore =
    clamp(
      (approachScore * 0.25 +
        retreatScore * 0.25 +
        sequenceCompleteness * 0.4 +
        temporalContext * 0.1) *
        temporalContext,
      0,
      1,
    ) * 100;
  const previousImmediate =
    track
      .slice(Math.max(0, frameIndex - frameStride), frameIndex)
      .reverse()
      .find((value): value is number => value !== null) ?? currentCloseness;
  const nextImmediate =
    track
      .slice(frameIndex + 1, frameIndex + frameStride + 1)
      .find((value): value is number => value !== null) ?? currentCloseness;
  const motionTrend = clamp(
    (nextImmediate - previousImmediate) / TEMPORAL_PROMINENCE_RANGE,
    -1,
    1,
  );
  const temporalPhase: IntakeFrameScore["temporalPhase"] =
    temporalScore <= 10
      ? "context"
      : motionTrend > 0.15
        ? "approach"
        : motionTrend < -0.15
          ? "retreat"
          : "interaction";

  return {
    temporalScore,
    approachScore,
    retreatScore,
    sequenceCompleteness,
    temporalContext,
    temporalPhase,
    sameHandContinuity: temporalContext * 100,
    approachFrameIndex: minimumValueIndex(
      track,
      previousStart,
      frameIndex,
    ),
    contactFrameIndex: frameIndex,
    retreatFrameIndex: minimumValueIndex(
      track,
      frameIndex + 1,
      nextEnd,
    ),
  };
}

function addTemporalScores(
  frameScores: IntakeFrameScore[],
  options: IntakeTemporalScoringOptions,
): IntakeFrameScore[] {
  const scoringMode = options.scoringMode || DEFAULT_SCORING_MODE;
  if (frameScores.length < 3) {
    return frameScores.map((score) => ({ ...score, scoringMode }));
  }

  const sampleIntervalMs =
    typeof options.sampleIntervalMs === "number" &&
    Number.isFinite(options.sampleIntervalMs) &&
    options.sampleIntervalMs > 0
      ? options.sampleIntervalMs
      : DEFAULT_SAMPLE_INTERVAL_MS;
  const temporalWindowMs =
    typeof options.temporalWindowMs === "number" &&
    Number.isFinite(options.temporalWindowMs) &&
    options.temporalWindowMs > 0
      ? options.temporalWindowMs
      : DEFAULT_TEMPORAL_WINDOW_MS;
  const temporalRadius = clamp(
    Math.round(temporalWindowMs / sampleIntervalMs),
    2,
    MAX_TEMPORAL_RADIUS_FRAMES,
  );
  const frameStride =
    typeof options.frameStride === "number" &&
    Number.isFinite(options.frameStride) &&
    options.frameStride > 0
      ? Math.max(1, Math.round(options.frameStride))
      : 1;
  const legacyTrack = smoothedTrack(frameScores, null, frameStride);
  const leftTrack = smoothedTrack(frameScores, "left", frameStride);
  const rightTrack = smoothedTrack(frameScores, "right", frameStride);

  return frameScores.map((frameScore, frameIndex) => {
    const candidates: Array<{
      hand: IntakeHand | null;
      spatialScore: number;
      handDistance: number | null;
      handConfidence: number;
      closeness: number;
      temporal: TemporalMeasurement | null;
    }> =
      scoringMode === "legacy"
        ? [
            {
              hand: frameScore.activeHand,
              spatialScore: frameScore.spatialScore,
              handDistance: frameScore.handDistance,
              handConfidence: frameScore.handConfidence,
              closeness: frameScore.closeness,
              temporal: temporalMeasurement(
                legacyTrack,
                frameIndex,
                temporalRadius,
                frameStride,
              ),
            },
          ]
        : (["left", "right"] as const).map((hand) => ({
            hand,
            spatialScore:
              (hand === "left"
                ? frameScore.leftHandCloseness
                : frameScore.rightHandCloseness) *
              100 *
              clamp(
                (frameScore.mouthConfidence +
                  (hand === "left"
                    ? frameScore.leftHandConfidence
                    : frameScore.rightHandConfidence)) /
                  2,
                0,
                1,
              ),
            handDistance:
              hand === "left"
                ? frameScore.leftHandDistance
                : frameScore.rightHandDistance,
            handConfidence:
              hand === "left"
                ? frameScore.leftHandConfidence
                : frameScore.rightHandConfidence,
            closeness:
              hand === "left"
                ? frameScore.leftHandCloseness
                : frameScore.rightHandCloseness,
            temporal: temporalMeasurement(
              hand === "left" ? leftTrack : rightTrack,
              frameIndex,
              temporalRadius,
              frameStride,
            ),
          }));
    const best = candidates.reduce((currentBest, candidate) => {
      const candidateScore =
        candidate.spatialScore * SPATIAL_SCORE_WEIGHT +
        (candidate.temporal?.temporalScore || 0) * TEMPORAL_SCORE_WEIGHT;
      const bestScore =
        currentBest.spatialScore * SPATIAL_SCORE_WEIGHT +
        (currentBest.temporal?.temporalScore || 0) * TEMPORAL_SCORE_WEIGHT;
      return candidateScore > bestScore ? candidate : currentBest;
    }, candidates[0]);
    const temporal = best.temporal;

    return {
      ...frameScore,
      score: clamp(
        best.spatialScore * SPATIAL_SCORE_WEIGHT +
          (temporal?.temporalScore || 0) * TEMPORAL_SCORE_WEIGHT,
        0,
        100,
      ),
      spatialScore: best.spatialScore,
      temporalScore: temporal?.temporalScore || 0,
      approachScore: temporal?.approachScore || 0,
      retreatScore: temporal?.retreatScore || 0,
      sequenceCompleteness: temporal?.sequenceCompleteness || 0,
      temporalContext: temporal?.temporalContext || 0,
      temporalPhase: temporal?.temporalPhase || "context",
      handDistance: best.handDistance,
      handConfidence: best.handConfidence,
      closeness: best.closeness,
      activeHand: best.hand,
      sameHandContinuity: temporal?.sameHandContinuity || 0,
      approachFrameIndex: temporal?.approachFrameIndex ?? null,
      contactFrameIndex: temporal?.contactFrameIndex ?? null,
      retreatFrameIndex: temporal?.retreatFrameIndex ?? null,
      scoringMode,
    };
  });
}

function selectLikelyIntakeFramesForAnalysis(
  analysis: Array<YoloAnalysisFrame | undefined> = [],
  desiredWindowSize = 30,
  temporalOptions: IntakeTemporalScoringOptions = {},
): IntakeFrameSelection {
  const scoringMode = temporalOptions.scoringMode || DEFAULT_SCORING_MODE;
  const frameScores = addTemporalScores(
    // Array.prototype.map skips empty slots. The 15 FPS medication timeline is
    // intentionally sparse because YOLO only writes every third frame, so
    // materialize every index before temporal scoring.
    Array.from({ length: analysis.length }, (_, frameIndex) =>
      getFrameScore(analysis[frameIndex], frameIndex),
    ),
    temporalOptions,
  );

  const safeWindowSize = clamp(
    desiredWindowSize,
    MIN_WINDOW_SIZE,
    Math.max(frameScores.length, MIN_WINDOW_SIZE),
  );

  if (frameScores.length === 0) {
    return {
      frameScores,
      selectedIndices: [],
      selectedSet: new Set<number>(),
      windowStart: 0,
      windowSize: 0,
      scoringMode,
      event: null,
      selectedTrackId: null,
      trackedAnalysis: analysis,
      trackCandidates: [],
    };
  }

  const bestFrame = frameScores.reduce(
    (best, current) => {
      if (current.score > best.score) {
        return current;
      }

      if (current.score === best.score) {
        const currentDistance = current.handDistance ?? Number.POSITIVE_INFINITY;
        const bestDistance = best.handDistance ?? Number.POSITIVE_INFINITY;

        if (currentDistance < bestDistance) {
          return current;
        }
      }

      return best;
    },
    frameScores[0],
  );
  let bestStart = clamp(
    bestFrame.frameIndex - Math.floor(safeWindowSize / 2),
    0,
    Math.max(frameScores.length - safeWindowSize, 0),
  );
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

    const windowStart = index - safeWindowSize + 1;
    const currentPeakDistance = Math.abs(bestFrame.frameIndex - (windowStart + Math.floor(safeWindowSize / 2)));

    if (
      rollingSum > bestSum ||
      (rollingSum === bestSum &&
        currentPeakDistance <
          Math.abs(bestFrame.frameIndex - (bestStart + Math.floor(safeWindowSize / 2))))
    ) {
      bestSum = rollingSum;
      bestStart = windowStart;
    }
  }

  const selectedIndices = Array.from(
    { length: safeWindowSize },
    (_, offset) => bestStart + offset,
  ).filter((index) => index < frameScores.length);
  const selectedSet = new Set(selectedIndices);

  return {
    frameScores: frameScores.map((frameScore) => ({
      ...frameScore,
      selected: selectedSet.has(frameScore.frameIndex),
    })),
    selectedIndices,
    selectedSet,
    windowStart: bestStart,
    windowSize: selectedIndices.length,
    scoringMode,
    event:
      bestFrame.handDistance === null
        ? null
        : {
            hand: bestFrame.activeHand,
            approachFrameIndex: bestFrame.approachFrameIndex,
            contactFrameIndex:
              bestFrame.contactFrameIndex ?? bestFrame.frameIndex,
            retreatFrameIndex: bestFrame.retreatFrameIndex,
            sequenceCompleteness: bestFrame.sequenceCompleteness,
            sameHandContinuity: bestFrame.sameHandContinuity,
            score: bestFrame.score,
          },
    selectedTrackId: null,
    trackedAnalysis: analysis,
    trackCandidates: [],
  };
}

function analysisForTrack(
  analysis: Array<YoloAnalysisFrame | undefined>,
  trackId: number,
) {
  return Array.from({ length: analysis.length }, (_, frameIndex) => {
    const frame = analysis[frameIndex];
    if (!frame) return undefined;
    return {
      ...frame,
      detections: (frame.detections || []).filter(
        (detection) =>
          detection.class_name !== "person" || detection.trackId === trackId,
      ),
    };
  });
}

export function selectLikelyIntakeFrames(
  analysis: Array<YoloAnalysisFrame | undefined> = [],
  desiredWindowSize = 30,
  temporalOptions: IntakeTemporalScoringOptions = {},
): IntakeFrameSelection {
  const trackingOptions = temporalOptions.personTracking;
  if (!trackingOptions?.enabled) {
    return selectLikelyIntakeFramesForAnalysis(
      analysis,
      desiredWindowSize,
      temporalOptions,
    );
  }

  const frameStride = Math.max(1, Math.round(temporalOptions.frameStride || 1));
  const tracking = trackPersonsAcrossFrames(
    analysis as Array<TrackableAnalysisFrame | undefined>,
    { maximumGapFrames: frameStride * 5 },
  );
  const trackedAnalysis = tracking.analysis as Array<
    YoloAnalysisFrame | undefined
  >;
  if (!tracking.tracks.length) {
    const emptySelection = selectLikelyIntakeFramesForAnalysis(
      trackedAnalysis,
      desiredWindowSize,
      temporalOptions,
    );
    return { ...emptySelection, trackedAnalysis };
  }

  const candidates = tracking.tracks.map((track) => {
    const trackSelection = selectLikelyIntakeFramesForAnalysis(
      analysisForTrack(trackedAnalysis, track.id),
      desiredWindowSize,
      temporalOptions,
    );
    const peakScore = trackSelection.frameScores.reduce(
      (peak, frameScore) => Math.max(peak, frameScore.score),
      0,
    );
    const sequenceCompleteness =
      trackSelection.event?.sequenceCompleteness || 0;
    const handToMouthScore = clamp(
      ((trackSelection.event?.score ?? peakScore) / 100) * 0.65 +
        sequenceCompleteness * 0.35,
      0,
      1,
    );
    const continuityScore = clamp(
      track.observations.length / Math.max(1, tracking.sampledFrameCount),
      0,
      1,
    );
    const score = handToMouthScore * 0.85 + continuityScore * 0.15;
    const summary: IntakeTrackCandidate = {
      trackId: track.id,
      score,
      handToMouthScore,
      continuityScore,
      observationCount: track.observations.length,
      event: trackSelection.event,
    };
    return { summary, selection: trackSelection };
  });
  candidates.sort((first, second) => {
    if (second.summary.score !== first.summary.score) {
      return second.summary.score - first.summary.score;
    }
    if (
      second.summary.handToMouthScore !== first.summary.handToMouthScore
    ) {
      return (
        second.summary.handToMouthScore - first.summary.handToMouthScore
      );
    }
    return first.summary.trackId - second.summary.trackId;
  });

  const winner = candidates[0];
  return {
    ...winner.selection,
    frameScores: winner.selection.frameScores.map((frameScore) => ({
      ...frameScore,
      trackId: winner.summary.trackId,
    })),
    selectedTrackId: winner.summary.trackId,
    trackedAnalysis,
    trackCandidates: candidates.map(({ summary }) => summary),
  };
}

export type IntakeScoringComparison = {
  legacy: IntakeFrameSelection;
  handAware: IntakeFrameSelection;
  peakScoreDelta: number;
  contactFrameDelta: number | null;
};

export function compareIntakeFrameScoring(
  analysis: Array<YoloAnalysisFrame | undefined> = [],
  desiredWindowSize = 30,
  temporalOptions: Omit<IntakeTemporalScoringOptions, "scoringMode"> = {},
): IntakeScoringComparison {
  const legacy = selectLikelyIntakeFrames(analysis, desiredWindowSize, {
    ...temporalOptions,
    scoringMode: "legacy",
  });
  const handAware = selectLikelyIntakeFrames(analysis, desiredWindowSize, {
    ...temporalOptions,
    scoringMode: "hand-aware-v2",
  });
  const legacyContact = legacy.event?.contactFrameIndex ?? null;
  const handAwareContact = handAware.event?.contactFrameIndex ?? null;

  return {
    legacy,
    handAware,
    peakScoreDelta: (handAware.event?.score || 0) - (legacy.event?.score || 0),
    contactFrameDelta:
      legacyContact === null || handAwareContact === null
        ? null
        : handAwareContact - legacyContact,
  };
}
