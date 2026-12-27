export type PersonTrackingPoint = {
  x: number;
  y: number;
  confidence?: number;
};

export type PersonTrackingBox = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};

export type TrackablePersonDetection = {
  class_name?: string;
  box?: PersonTrackingBox;
  keypoints?: Array<PersonTrackingPoint | undefined>;
  trackId?: number;
  [key: string]: unknown;
};

export type TrackableAnalysisFrame = {
  detections?: TrackablePersonDetection[];
  [key: string]: unknown;
};

export type PersonTrackObservation = {
  frameIndex: number;
  detection: TrackablePersonDetection;
};

export type PersonTrack = {
  id: number;
  observations: PersonTrackObservation[];
};

export type PersonTrackingResult = {
  analysis: Array<TrackableAnalysisFrame | undefined>;
  tracks: PersonTrack[];
  sampledFrameCount: number;
};

type MutableTrack = PersonTrack & {
  previousObservation: PersonTrackObservation | null;
  lastObservation: PersonTrackObservation;
};

type MatchCandidate = {
  track: MutableTrack;
  detectionIndex: number;
  score: number;
};

const POSE_CONFIDENCE_THRESHOLD = 0.25;
const MINIMUM_MATCH_SCORE = 0.23;

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.max(minimum, Math.min(maximum, value));

const boxWidth = (box: PersonTrackingBox) => Math.max(1, box.x2 - box.x1);
const boxHeight = (box: PersonTrackingBox) => Math.max(1, box.y2 - box.y1);
const boxCenter = (box: PersonTrackingBox) => ({
  x: (box.x1 + box.x2) / 2,
  y: (box.y1 + box.y2) / 2,
});

function intersectionOverUnion(
  first: PersonTrackingBox,
  second: PersonTrackingBox,
) {
  const intersectionWidth = Math.max(
    0,
    Math.min(first.x2, second.x2) - Math.max(first.x1, second.x1),
  );
  const intersectionHeight = Math.max(
    0,
    Math.min(first.y2, second.y2) - Math.max(first.y1, second.y1),
  );
  const intersection = intersectionWidth * intersectionHeight;
  const union =
    boxWidth(first) * boxHeight(first) +
    boxWidth(second) * boxHeight(second) -
    intersection;
  return union > 0 ? intersection / union : 0;
}

function predictedCenter(track: MutableTrack, frameIndex: number) {
  const last = track.lastObservation;
  const lastBox = last.detection.box!;
  const lastCenter = boxCenter(lastBox);
  const previous = track.previousObservation;
  if (!previous?.detection.box) return lastCenter;

  const previousCenter = boxCenter(previous.detection.box);
  const previousGap = Math.max(1, last.frameIndex - previous.frameIndex);
  const nextGap = Math.max(1, frameIndex - last.frameIndex);
  return {
    x: lastCenter.x +
      ((lastCenter.x - previousCenter.x) / previousGap) * nextGap,
    y: lastCenter.y +
      ((lastCenter.y - previousCenter.y) / previousGap) * nextGap,
  };
}

function movementSimilarity(
  track: MutableTrack,
  detection: TrackablePersonDetection,
  frameIndex: number,
) {
  const currentBox = detection.box!;
  const currentCenter = boxCenter(currentBox);
  const expectedCenter = predictedCenter(track, frameIndex);
  const lastBox = track.lastObservation.detection.box!;
  const normalization = Math.max(
    Math.hypot(boxWidth(lastBox), boxHeight(lastBox)),
    Math.hypot(boxWidth(currentBox), boxHeight(currentBox)),
    1,
  );
  return clamp(
    1 -
      Math.hypot(
        currentCenter.x - expectedCenter.x,
        currentCenter.y - expectedCenter.y,
      ) /
        (normalization * 1.5),
    0,
    1,
  );
}

function normalizedPose(
  detection: TrackablePersonDetection,
): Array<PersonTrackingPoint | null> {
  if (!detection.box || !Array.isArray(detection.keypoints)) return [];
  const width = boxWidth(detection.box);
  const height = boxHeight(detection.box);
  return detection.keypoints.map((point) =>
    point && (point.confidence ?? 0) >= POSE_CONFIDENCE_THRESHOLD
      ? {
          x: (point.x - detection.box!.x1) / width,
          y: (point.y - detection.box!.y1) / height,
          confidence: point.confidence,
        }
      : null,
  );
}

function poseSimilarity(
  first: TrackablePersonDetection,
  second: TrackablePersonDetection,
) {
  const firstPose = normalizedPose(first);
  const secondPose = normalizedPose(second);
  const count = Math.min(firstPose.length, secondPose.length);
  if (!count) return 0.5;

  let totalDistance = 0;
  let sharedPoints = 0;
  for (let index = 0; index < count; index += 1) {
    const firstPoint = firstPose[index];
    const secondPoint = secondPose[index];
    if (!firstPoint || !secondPoint) continue;
    totalDistance += Math.hypot(
      firstPoint.x - secondPoint.x,
      firstPoint.y - secondPoint.y,
    );
    sharedPoints += 1;
  }
  if (sharedPoints < 4) return 0.5;
  return clamp(1 - totalDistance / sharedPoints / 0.65, 0, 1);
}

function matchScore(
  track: MutableTrack,
  detection: TrackablePersonDetection,
  frameIndex: number,
) {
  const lastDetection = track.lastObservation.detection;
  if (!lastDetection.box || !detection.box) return 0;
  return (
    intersectionOverUnion(lastDetection.box, detection.box) * 0.45 +
    movementSimilarity(track, detection, frameIndex) * 0.35 +
    poseSimilarity(lastDetection, detection) * 0.2
  );
}

export function trackPersonsAcrossFrames(
  sourceAnalysis: Array<TrackableAnalysisFrame | undefined> = [],
  options: { maximumGapFrames?: number } = {},
): PersonTrackingResult {
  const maximumGapFrames = Math.max(1, options.maximumGapFrames ?? 15);
  const tracks: MutableTrack[] = [];
  let nextTrackId = 1;
  let sampledFrameCount = 0;

  const analysis = Array.from(
    { length: sourceAnalysis.length },
    (_, frameIndex): TrackableAnalysisFrame | undefined => {
      const frame = sourceAnalysis[frameIndex];
      if (!frame) return undefined;
      sampledFrameCount += 1;
      const detections = (frame.detections || []).map((detection) => ({
        ...detection,
        box: detection.box ? { ...detection.box } : undefined,
        keypoints: detection.keypoints
          ? detection.keypoints.map((point) => (point ? { ...point } : point))
          : undefined,
      }));
      const people = detections
        .map((detection, detectionIndex) => ({ detection, detectionIndex }))
        .filter(
          ({ detection }) =>
            detection.class_name === "person" && Boolean(detection.box),
        );
      const activeTracks = tracks.filter(
        (track) =>
          frameIndex - track.lastObservation.frameIndex <= maximumGapFrames,
      );
      const candidates: MatchCandidate[] = [];
      for (const track of activeTracks) {
        for (const { detection, detectionIndex } of people) {
          candidates.push({
            track,
            detectionIndex,
            score: matchScore(track, detection, frameIndex),
          });
        }
      }
      candidates.sort((first, second) => second.score - first.score);

      const matchedTracks = new Set<number>();
      const matchedDetections = new Set<number>();
      for (const candidate of candidates) {
        if (candidate.score < MINIMUM_MATCH_SCORE) break;
        if (
          matchedTracks.has(candidate.track.id) ||
          matchedDetections.has(candidate.detectionIndex)
        ) {
          continue;
        }
        const detection = detections[candidate.detectionIndex];
        detection.trackId = candidate.track.id;
        const observation = { frameIndex, detection };
        candidate.track.previousObservation = candidate.track.lastObservation;
        candidate.track.lastObservation = observation;
        candidate.track.observations.push(observation);
        matchedTracks.add(candidate.track.id);
        matchedDetections.add(candidate.detectionIndex);
      }

      for (const { detection, detectionIndex } of people) {
        if (matchedDetections.has(detectionIndex)) continue;
        const id = nextTrackId;
        nextTrackId += 1;
        detection.trackId = id;
        const observation = { frameIndex, detection };
        tracks.push({
          id,
          observations: [observation],
          previousObservation: null,
          lastObservation: observation,
        });
      }

      return { ...frame, detections };
    },
  );

  return {
    analysis,
    tracks: tracks.map(({ id, observations }) => ({ id, observations })),
    sampledFrameCount,
  };
}

