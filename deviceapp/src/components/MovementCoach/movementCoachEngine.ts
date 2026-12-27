export const COCO_KEYPOINT = {
  nose: 0,
  leftShoulder: 5,
  rightShoulder: 6,
  leftElbow: 7,
  rightElbow: 8,
  leftWrist: 9,
  rightWrist: 10,
  leftHip: 11,
  rightHip: 12,
  leftKnee: 13,
  rightKnee: 14,
  leftAnkle: 15,
  rightAnkle: 16,
} as const;

export const COACH_SKELETON: ReadonlyArray<readonly [number, number]> = [
  [0, 5],
  [0, 6],
  [5, 6],
  [5, 7],
  [7, 9],
  [6, 8],
  [8, 10],
  [5, 11],
  [6, 12],
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
];

export type CoachExerciseId =
  | "star-reach"
  | "wing-lift"
  | "chair-march";
export type CoachSide = "left" | "right";
export type CoachMovementStage = "reset" | "active";
export const COACH_STAR_POSITIONS = [
  "far-left", "left", "center", "right", "far-right",
] as const;
export type CoachStarPosition = (typeof COACH_STAR_POSITIONS)[number];

export function starTargetSide(position: CoachStarPosition): CoachSide | null {
  if (position === "center") return null;
  return position === "left" || position === "far-left" ? "left" : "right";
}

function nextStarPosition(previous: CoachStarPosition | null, random: () => number) {
  const positions = COACH_STAR_POSITIONS.filter((position) => position !== previous);
  return positions[Math.floor(random() * positions.length)];
}

export type CoachCalibration = {
  sampleCount: number;
  shoulderWidth: number;
  torsoHeight: number;
  restingWristDropRatio: number | null;
  restingKneeDifferenceRatio: number | null;
};

export type CoachCalibrationAccumulator = {
  shoulderWidths: number[];
  torsoHeights: number[];
  wristDropRatios: number[];
  kneeDifferenceRatios: number[];
};

export type PosePoint = {
  x: number;
  y: number;
  confidence: number;
};

export type PoseDetection = {
  class_name?: string;
  confidence?: number;
  keypoints?: Array<PosePoint | undefined>;
  box?: { x1: number; y1: number; x2: number; y2: number };
};

export type CoachExercise = {
  id: CoachExerciseId;
  title: string;
  shortDescription: string;
  instruction: string;
  resetInstruction: string;
  repetitions: number;
  duration: string;
  seated: boolean;
  accent: string;
  safetyNote: string;
};

export type CoachState = {
  exerciseId: CoachExerciseId;
  repetitions: number;
  targetRepetitions: number;
  points: number;
  combo: number;
  bestCombo: number;
  rangeScale: number;
  calibration: CoachCalibration | null;
  stage: CoachMovementStage;
  targetSide: CoachSide;
  starPosition: CoachStarPosition;
  stableFrames: number;
  lostFrames: number;
  feedback: string;
  completed: boolean;
  justCounted: boolean;
};

export type CoachVisual = {
  wingZones?: Array<{ x: number; y: number; width: number; height: number; reached: boolean }>;
  target: { x: number; y: number } | null;
  highlightedKeypoints: number[];
  guideY: number | null;
};

const MIN_CONFIDENCE = 0.32;
const REQUIRED_STABLE_FRAMES = 2;
export const COACH_CALIBRATION_FRAMES = 5;

export const COACH_EXERCISES: readonly CoachExercise[] = [
  {
    id: "star-reach",
    title: "Sterne sammeln",
    shortDescription: "Sammle Sterne links, in der Mitte und rechts.",
    instruction: "Greife nach dem Stern.",
    resetInstruction: "Hände wieder nach unten.",
    repetitions: 8,
    duration: "ca. 2 Min.",
    seated: true,
    accent: "#ffd45a",
    safetyNote: "Die Übung funktioniert im Sitzen oder Stehen.",
  },
  {
    id: "wing-lift",
    title: "Flügel heben",
    shortDescription: "Hebe beide Arme langsam bis auf Schulterhöhe.",
    instruction: "Beide Arme auf Schulterhöhe.",
    resetInstruction: "Arme wieder nach unten.",
    repetitions: 6,
    duration: "ca. 2 Min.",
    seated: true,
    accent: "#65d9ff",
    safetyNote: "Hebe die Arme nur so weit, wie es angenehm ist.",
  },
  {
    id: "chair-march",
    title: "Sitzender Marsch",
    shortDescription: "Hebe im Sitzen abwechselnd die Knie.",
    instruction: "Hebe das markierte Knie.",
    resetInstruction: "Beide Füße abstellen.",
    repetitions: 8,
    duration: "ca. 2 Min.",
    seated: true,
    accent: "#6fe3a7",
    safetyNote:
      "Nutze einen stabilen Stuhl ohne Rollen und halte dich bei Bedarf fest.",
  },
] as const;

export function getCoachExercise(id: CoachExerciseId): CoachExercise {
  return COACH_EXERCISES.find((exercise) => exercise.id === id)!;
}

export function createCoachState(
  exerciseId: CoachExerciseId,
  options: { rangeScale?: number; random?: () => number } = {},
): CoachState {
  const exercise = getCoachExercise(exerciseId);
  const starPosition = exerciseId === "star-reach"
    ? nextStarPosition(null, options.random ?? Math.random)
    : "far-left";
  return {
    exerciseId,
    repetitions: 0,
    targetRepetitions: exercise.repetitions,
    points: 0,
    combo: 0,
    bestCombo: 0,
    rangeScale: Math.max(0.7, Math.min(1, options.rangeScale ?? 0.82)),
    calibration: null,
    stage: "reset",
    targetSide: starTargetSide(starPosition) ?? "left",
    starPosition,
    stableFrames: 0,
    lostFrames: 0,
    feedback: exercise.resetInstruction,
    completed: false,
    justCounted: false,
  };
}

export function createCalibrationAccumulator(): CoachCalibrationAccumulator {
  return {
    shoulderWidths: [],
    torsoHeights: [],
    wristDropRatios: [],
    kneeDifferenceRatios: [],
  };
}

function confidentPoint(
  detection: PoseDetection,
  index: number,
): PosePoint | null {
  const point = detection.keypoints?.[index];
  return point &&
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    point.confidence >= MIN_CONFIDENCE
    ? point
    : null;
}

function midpoint(a: PosePoint, b: PosePoint) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function distance(
  a: Pick<PosePoint, "x" | "y">,
  b: Pick<PosePoint, "x" | "y">,
) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value));
}

function median(values: readonly number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

type BodyGeometry = {
  nose: PosePoint | null;
  leftShoulder: PosePoint;
  rightShoulder: PosePoint;
  leftWrist: PosePoint | null;
  rightWrist: PosePoint | null;
  leftHip: PosePoint | null;
  rightHip: PosePoint | null;
  leftKnee: PosePoint | null;
  rightKnee: PosePoint | null;
  shoulderWidth: number;
  torsoHeight: number;
};

function bodyGeometry(detection: PoseDetection): BodyGeometry | null {
  const nose = confidentPoint(detection, COCO_KEYPOINT.nose);
  const leftShoulder = confidentPoint(
    detection,
    COCO_KEYPOINT.leftShoulder,
  );
  const rightShoulder = confidentPoint(
    detection,
    COCO_KEYPOINT.rightShoulder,
  );
  const leftWrist = confidentPoint(detection, COCO_KEYPOINT.leftWrist);
  const rightWrist = confidentPoint(detection, COCO_KEYPOINT.rightWrist);
  if (!leftShoulder || !rightShoulder) {
    return null;
  }

  const leftHip = confidentPoint(detection, COCO_KEYPOINT.leftHip);
  const rightHip = confidentPoint(detection, COCO_KEYPOINT.rightHip);
  const shoulderWidth = Math.max(24, distance(leftShoulder, rightShoulder));
  const shoulderCenter = midpoint(leftShoulder, rightShoulder);
  const hipCenter =
    leftHip && rightHip ? midpoint(leftHip, rightHip) : null;
  const torsoHeight = Math.max(
    shoulderWidth,
    hipCenter ? distance(shoulderCenter, hipCenter) : shoulderWidth * 1.35,
  );

  return {
    nose,
    leftShoulder,
    rightShoulder,
    leftWrist,
    rightWrist,
    leftHip,
    rightHip,
    leftKnee: confidentPoint(detection, COCO_KEYPOINT.leftKnee),
    rightKnee: confidentPoint(detection, COCO_KEYPOINT.rightKnee),
    shoulderWidth,
    torsoHeight,
  };
}

// Landmark names describe the person's body, not the image's left/right edge.
function outwardDirection(geometry: BodyGeometry, side: CoachSide) {
  const leftDirection = geometry.leftShoulder.x < geometry.rightShoulder.x ? -1 : 1;
  return side === "left" ? leftDirection : -leftDirection;
}

function wingStatus(state: CoachState, geometry: BodyGeometry) {
  // Keep the active band separate from the lowered position, even after calibration.
  const resetDrop = clamp((state.calibration?.restingWristDropRatio ?? 0.52) * 0.72, 0.12, 0.42);
  const allowedDrop = Math.min(0.36 - state.rangeScale * 0.1, resetDrop - 0.08);
  return (["left", "right"] as const).map((side) => {
    const shoulder = side === "left" ? geometry.leftShoulder : geometry.rightShoulder;
    const wrist = side === "left" ? geometry.leftWrist : geometry.rightWrist;
    const direction = outwardDirection(geometry, side);
    const reach = geometry.shoulderWidth * (0.24 + state.rangeScale * 0.08);
    const top = shoulder.y - geometry.torsoHeight * 0.5;
    const bottom = shoulder.y + geometry.torsoHeight * allowedDrop;
    const open = Boolean(wrist && (wrist.x - shoulder.x) * direction > reach);
    const low = Boolean(wrist && wrist.y >= bottom);
    const high = Boolean(wrist && wrist.y <= top);
    return { side, shoulder, direction, reach, top, bottom, open, low, high,
      reached: Boolean(wrist && open && !low && !high) };
  });
}

function correctiveFeedback(state: CoachState, geometry: BodyGeometry): string {
  const exercise = getCoachExercise(state.exerciseId);
  if (state.stage === "reset") return exercise.resetInstruction;
  if (state.exerciseId === "wing-lift") {
    const arms = wingStatus(state, geometry);
    const high = arms.filter((arm) => arm.high);
    if (high.length === 2) return "Hände etwas tiefer";
    if (high.length === 1) return `${high[0].side === "left" ? "Linke" : "Rechte"} Hand etwas tiefer`;
    const closed = arms.filter((arm) => !arm.open);
    if (closed.length === 2) return "Beide Arme zur Seite";
    if (closed.length === 1) return `${closed[0].side === "left" ? "Linken" : "Rechten"} Arm zur Seite`;
    const low = arms.filter((arm) => arm.low);
    if (low.length === 1) return `${low[0].side === "left" ? "Linken" : "Rechten"} Arm höher`;
    return "Beide Arme höher";
  }
  if (state.exerciseId === "star-reach") {
    const side = starTargetSide(state.starPosition);
    const target = starTarget(geometry, state.starPosition, state.rangeScale);
    const wrists = starWrists(geometry, state.starPosition);
    const wrist = target ? wrists.reduce<PosePoint | null>((nearest, candidate) =>
      !nearest || distance(candidate, target) < distance(nearest, target) ? candidate : nearest, null) : null;
    const hand = side === null ? "Eine Hand" : side === "left" ? "Linke Hand" : "Rechte Hand";
    if (wrist && geometry.nose && wrist.y >= geometry.nose.y + geometry.torsoHeight * 0.1) {
      return `${hand} zum Stern`;
    }
    if (target && wrist && Math.abs(wrist.y - target.y) > Math.abs(wrist.x - target.x)) {
      return `${hand} ${wrist.y < target.y ? "tiefer" : "höher"}`;
    }
    return `${hand} zum Stern`;
  }
  const side = state.targetSide === "left" ? "linke" : "rechte";
  const knee = state.targetSide === "left" ? geometry.leftKnee : geometry.rightKnee;
  const other = state.targetSide === "left" ? geometry.rightKnee : geometry.leftKnee;
  return knee && other && knee.y > other.y + geometry.torsoHeight * 0.05
    ? `Fuß abstellen. ${side === "linke" ? "Linkes" : "Rechtes"} Knie heben`
    : `${side === "linke" ? "Linkes" : "Rechtes"} Knie heben`;
}

function starTarget(
  geometry: BodyGeometry,
  position: CoachStarPosition,
  rangeScale = 1,
) {
  if (!geometry.nose) return null;
  const shoulderCenter = midpoint(geometry.leftShoulder, geometry.rightShoulder);
  const positionOffset = (COACH_STAR_POSITIONS.indexOf(position) - 2) / 2;
  const horizontalReach = 0.9 + rangeScale * 0.15;
  const verticalReach = 0.45 + rangeScale * 0.27;
  return {
    x:
      shoulderCenter.x +
      outwardDirection(geometry, "right") * positionOffset *
        geometry.shoulderWidth *
        horizontalReach,
    y: geometry.nose.y - geometry.shoulderWidth * verticalReach,
  };
}

function starWrists(geometry: BodyGeometry, position: CoachStarPosition): PosePoint[] {
  const side = starTargetSide(position);
  const wrists = side === null
    ? [geometry.leftWrist, geometry.rightWrist]
    : [side === "left" ? geometry.leftWrist : geometry.rightWrist];
  return wrists.filter((wrist): wrist is PosePoint => wrist !== null);
}

function chairTarget(
  geometry: BodyGeometry,
  side: CoachSide,
  rangeScale = 1,
  restingDifference = 0.04,
) {
  const hip = side === "left" ? geometry.leftHip : geometry.rightHip;
  const knee = side === "left" ? geometry.leftKnee : geometry.rightKnee;
  if (!hip || !knee || !geometry.leftKnee || !geometry.rightKnee) return null;
  return {
    x: knee.x,
    y: (side === "left" ? geometry.rightKnee : geometry.leftKnee)!.y -
      geometry.torsoHeight * clamp(restingDifference + rangeScale * 0.11, 0.1, 0.2),
  };
}

function resetCondition(state: CoachState, geometry: BodyGeometry) {
  if (state.exerciseId === "chair-march") {
    if (!geometry.leftKnee || !geometry.rightKnee) return false;
    const calibratedDifference =
      state.calibration?.restingKneeDifferenceRatio ?? 0.04;
    return (
      Math.abs(geometry.leftKnee.y - geometry.rightKnee.y) <
      geometry.torsoHeight * clamp(calibratedDifference + 0.055, 0.09, 0.18)
    );
  }

  if (state.exerciseId === "wing-lift") {
    if (!geometry.leftWrist || !geometry.rightWrist) return false;
    const restingDrop =
      state.calibration?.restingWristDropRatio ?? 0.52;
    const threshold = clamp(restingDrop * 0.72, 0.12, 0.42);
    return (
      geometry.leftWrist.y >
        geometry.leftShoulder.y + geometry.torsoHeight * threshold &&
      geometry.rightWrist.y >
        geometry.rightShoulder.y + geometry.torsoHeight * threshold
    );
  }

  if (!geometry.leftWrist || !geometry.rightWrist) return false;
  const restingDrop = state.calibration?.restingWristDropRatio ?? 0.4;
  const threshold = clamp(restingDrop * 0.55, 0.12, 0.24);
  return (
    geometry.leftWrist.y >
      geometry.leftShoulder.y + geometry.torsoHeight * threshold &&
    geometry.rightWrist.y >
      geometry.rightShoulder.y + geometry.torsoHeight * threshold
  );
}

function activeCondition(state: CoachState, geometry: BodyGeometry) {
  if (state.exerciseId === "star-reach") {
    const target = starTarget(geometry, state.starPosition, state.rangeScale);
    const nose = geometry.nose;
    if (!target || !nose) return false;
    // Keep a generous hit area without accepting the adjacent star position.
    return starWrists(geometry, state.starPosition).some((wrist) =>
      wrist.y < nose.y + geometry.torsoHeight * 0.1 &&
      distance(wrist, target) < geometry.shoulderWidth * 0.42
    );
  }

  if (state.exerciseId === "wing-lift") {
    return wingStatus(state, geometry).every((arm) => arm.reached);
  }

  if (!geometry.leftKnee || !geometry.rightKnee) return false;
  const restingDifference =
    state.calibration?.restingKneeDifferenceRatio ?? 0.04;
  const lift =
    geometry.torsoHeight *
    clamp(restingDifference + state.rangeScale * 0.11, 0.1, 0.2);
  return state.targetSide === "left"
    ? geometry.leftKnee.y < geometry.rightKnee.y - lift
    : geometry.rightKnee.y < geometry.leftKnee.y - lift;
}

function geometrySupportsExercise(
  exerciseId: CoachExerciseId,
  geometry: BodyGeometry,
) {
  if (exerciseId === "chair-march") {
    return Boolean(
      geometry.leftHip &&
        geometry.rightHip &&
        geometry.leftKnee &&
        geometry.rightKnee,
    );
  }
  if (exerciseId === "wing-lift") {
    return Boolean(geometry.leftWrist && geometry.rightWrist);
  }
  return Boolean(
    geometry.nose && geometry.leftWrist && geometry.rightWrist,
  );
}

function missingPoseFeedback(exerciseId: CoachExerciseId) {
  return exerciseId === "chair-march"
    ? "Beide Knie ganz zeigen"
    : "Oberkörper und beide Hände ganz zeigen";
}

export function getCalibrationFeedback(exerciseId: CoachExerciseId, detection: PoseDetection | null) {
  const geometry = detection ? bodyGeometry(detection) : null;
  if (!geometry || !geometrySupportsExercise(exerciseId, geometry)) return missingPoseFeedback(exerciseId);
  return exerciseId === "chair-march"
    ? "Füße nebeneinander. Stillhalten"
    : "Arme nach unten. Stillhalten";
}

export function collectCalibrationFrame(
  accumulator: CoachCalibrationAccumulator,
  exerciseId: CoachExerciseId,
  detection: PoseDetection | null,
): CoachCalibrationAccumulator {
  if (
    !detection ||
    accumulator.torsoHeights.length >= COACH_CALIBRATION_FRAMES
  ) {
    return accumulator;
  }
  const geometry = bodyGeometry(detection);
  if (!geometry || !geometrySupportsExercise(exerciseId, geometry)) {
    return accumulator;
  }

  let wristDropRatio: number | null = null;
  let kneeDifferenceRatio: number | null = null;
  if (exerciseId === "chair-march") {
    if (!geometry.leftKnee || !geometry.rightKnee) return accumulator;
    kneeDifferenceRatio =
      Math.abs(geometry.leftKnee.y - geometry.rightKnee.y) /
      geometry.torsoHeight;
    if (kneeDifferenceRatio > 0.24) return accumulator;
  } else {
    if (!geometry.leftWrist || !geometry.rightWrist) return accumulator;
    const leftDrop =
      (geometry.leftWrist.y - geometry.leftShoulder.y) /
      geometry.torsoHeight;
    const rightDrop =
      (geometry.rightWrist.y - geometry.rightShoulder.y) /
      geometry.torsoHeight;
    wristDropRatio = Math.min(leftDrop, rightDrop);
    const requiredDrop = exerciseId === "wing-lift" ? 0.18 : 0.12;
    if (wristDropRatio < requiredDrop) return accumulator;
  }

  return {
    shoulderWidths: [...accumulator.shoulderWidths, geometry.shoulderWidth],
    torsoHeights: [...accumulator.torsoHeights, geometry.torsoHeight],
    wristDropRatios:
      wristDropRatio === null
        ? accumulator.wristDropRatios
        : [...accumulator.wristDropRatios, wristDropRatio],
    kneeDifferenceRatios:
      kneeDifferenceRatio === null
        ? accumulator.kneeDifferenceRatios
        : [...accumulator.kneeDifferenceRatios, kneeDifferenceRatio],
  };
}

export function calibrationProgress(
  accumulator: CoachCalibrationAccumulator,
) {
  return Math.min(
    1,
    accumulator.torsoHeights.length / COACH_CALIBRATION_FRAMES,
  );
}

export function finishCalibration(
  accumulator: CoachCalibrationAccumulator,
): CoachCalibration | null {
  if (accumulator.torsoHeights.length < COACH_CALIBRATION_FRAMES) return null;
  return {
    sampleCount: accumulator.torsoHeights.length,
    shoulderWidth: median(accumulator.shoulderWidths) || 1,
    torsoHeight: median(accumulator.torsoHeights) || 1,
    restingWristDropRatio: median(accumulator.wristDropRatios),
    restingKneeDifferenceRatio: median(accumulator.kneeDifferenceRatios),
  };
}

export function applyCalibration(
  state: CoachState,
  calibration: CoachCalibration,
): CoachState {
  return {
    ...state,
    calibration,
    stableFrames: 0,
    lostFrames: 0,
    feedback: "Gleich geht es los",
  };
}

export function selectPrimaryPose(
  detections: readonly PoseDetection[] | null | undefined,
): PoseDetection | null {
  const candidates = (detections || []).filter(
    (detection) =>
      detection?.class_name === "person" &&
      Array.isArray(detection.keypoints) &&
      detection.keypoints.length >= 17,
  );
  if (!candidates.length) return null;

  return candidates.reduce((best, candidate) => {
    const boxArea = (detection: PoseDetection) => {
      if (!detection.box) return 0;
      return Math.max(0, detection.box.x2 - detection.box.x1) *
        Math.max(0, detection.box.y2 - detection.box.y1);
    };
    const score = (candidate.confidence || 0) * 10_000 + boxArea(candidate);
    const bestScore = (best.confidence || 0) * 10_000 + boxArea(best);
    return score > bestScore ? candidate : best;
  });
}

export function advanceCoachState(
  state: CoachState,
  detection: PoseDetection | null,
  random: () => number = Math.random,
): CoachState {
  if (state.completed) return { ...state, justCounted: false };
  const exercise = getCoachExercise(state.exerciseId);
  const geometry = detection ? bodyGeometry(detection) : null;

  if (!geometry || !geometrySupportsExercise(state.exerciseId, geometry)) {
    const lostFrames = state.lostFrames + 1;
    return {
      ...state,
      // Tracking interruptions are not a failed movement: keep earned progress.
      stableFrames: 0,
      lostFrames,
      justCounted: false,
      feedback: missingPoseFeedback(state.exerciseId),
    };
  }

  const condition =
    state.stage === "reset"
      ? resetCondition(state, geometry)
      : activeCondition(state, geometry);
  const stableFrames = condition ? state.stableFrames + 1 : 0;

  if (stableFrames < REQUIRED_STABLE_FRAMES) {
    return {
      ...state,
      stableFrames,
      lostFrames: 0,
      justCounted: false,
      feedback:
        condition
          ? state.stage === "active" ? "Kurz halten" : "Gleich weiter"
          : correctiveFeedback(state, geometry),
    };
  }

  if (state.stage === "reset") {
    return {
      ...state,
      stage: "active",
      stableFrames: 0,
      lostFrames: 0,
      justCounted: false,
      feedback: exercise.instruction,
    };
  }

  const repetitions = state.repetitions + 1;
  const combo = Math.min(5, state.combo + 1);
  const completed = repetitions >= state.targetRepetitions;
  const starPosition = state.exerciseId === "star-reach" && !completed
    ? nextStarPosition(state.starPosition, random)
    : state.starPosition;
  return {
    ...state,
    repetitions,
    points: state.points + 100 + combo * 20,
    combo,
    bestCombo: Math.max(state.bestCombo, combo),
    stage: "reset",
    targetSide: state.exerciseId === "star-reach"
      ? starTargetSide(starPosition) ?? state.targetSide
      : state.targetSide === "left" ? "right" : "left",
    starPosition,
    stableFrames: 0,
    lostFrames: 0,
    justCounted: true,
    completed,
    feedback: completed ? "Geschafft – großartig gemacht!" : exercise.resetInstruction,
  };
}

export function getCoachVisual(
  state: CoachState,
  detection: PoseDetection | null,
): CoachVisual {
  const geometry = detection ? bodyGeometry(detection) : null;
  if (!geometry) {
    return { target: null, highlightedKeypoints: [], guideY: null };
  }

  if (state.exerciseId === "star-reach") {
    const side = starTargetSide(state.starPosition);
    return {
      target:
        state.stage === "active"
          ? starTarget(geometry, state.starPosition, state.rangeScale)
          : null,
      highlightedKeypoints: side === null
        ? [COCO_KEYPOINT.leftWrist, COCO_KEYPOINT.rightWrist]
        : [side === "left"
          ? COCO_KEYPOINT.leftWrist
          : COCO_KEYPOINT.rightWrist,
      ],
      guideY: null,
    };
  }

  if (state.exerciseId === "wing-lift") {
    return {
      target: null,
      highlightedKeypoints: [
        COCO_KEYPOINT.leftWrist,
        COCO_KEYPOINT.rightWrist,
      ],
      guideY: null,
      wingZones: state.stage === "active" ? wingStatus(state, geometry).map((arm) => {
        const width = geometry.torsoHeight * 1.3;
        const edge = arm.shoulder.x + arm.direction * arm.reach;
        return { x: arm.direction > 0 ? edge : edge - width, y: arm.top,
          width, height: arm.bottom - arm.top, reached: arm.reached };
      }) : [],
    };
  }

  return {
    target:
      state.stage === "active"
        ? chairTarget(geometry, state.targetSide, state.rangeScale, state.calibration?.restingKneeDifferenceRatio ?? 0.04)
        : null,
    highlightedKeypoints: [
      state.targetSide === "left"
        ? COCO_KEYPOINT.leftKnee
        : COCO_KEYPOINT.rightKnee,
    ],
    guideY: null,
  };
}
