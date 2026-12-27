import {
  selectEvidenceFrames,
  type SelectedEvidenceFrame,
} from "./evidenceFrameSelector";
import type { IntakeFrameScore } from "./videoScan.intakeFrames";

type Box = { x1: number; y1: number; x2: number; y2: number };
type Detection = {
  class_name?: string;
  confidence?: number;
  box?: Box;
  trackId?: number;
  [key: string]: unknown;
};
type AnalysisFrame = { detections?: Detection[] } | undefined;

// A track can end when a person turns, bends down or is briefly occluded.
// Keep the scene before/after the winning track, including frames where YOLO
// missed the person. No-person recordings still have no usable person evidence.
export function medicationSceneCandidateIndices(images: string[], analysis: AnalysisFrame[]) {
  if (!analysis.some((frame) => personDetections(frame).length > 0)) return [];
  return images.flatMap((image, index) => image ? [index] : []);
}

export type MedicationEvidenceResolution = {
  detections: Detection[];
  interpolated: boolean;
  anchorFrameIndices: number[];
};

function personDetections(frame: AnalysisFrame, targetTrackId?: number | null) {
  return (frame?.detections || []).filter(
    (detection) =>
      detection?.class_name === "person" &&
      detection.box &&
      (targetTrackId == null || detection.trackId === targetTrackId),
  );
}

function largestPerson(detections: Detection[]) {
  return detections.reduce<Detection | null>((largest, detection) => {
    if (!detection.box) return largest;
    if (!largest?.box) return detection;
    const area =
      (detection.box.x2 - detection.box.x1) *
      (detection.box.y2 - detection.box.y1);
    const largestArea =
      (largest.box.x2 - largest.box.x1) *
      (largest.box.y2 - largest.box.y1);
    return area > largestArea ? detection : largest;
  }, null);
}

function anchorPerson(
  analysis: AnalysisFrame[],
  frameIndex: number,
  direction: -1 | 1,
  maximumDistance: number,
  targetTrackId?: number | null,
) {
  for (let distance = 1; distance <= maximumDistance; distance += 1) {
    const anchorFrameIndex = frameIndex + distance * direction;
    if (anchorFrameIndex < 0 || anchorFrameIndex >= analysis.length) break;
    const person = largestPerson(
      personDetections(analysis[anchorFrameIndex], targetTrackId),
    );
    if (person?.box) return { frameIndex: anchorFrameIndex, person };
  }
  return null;
}

const interpolate = (start: number, end: number, progress: number) =>
  start + (end - start) * progress;

export function resolveMedicationEvidenceFrame(input: {
  analysis: AnalysisFrame[];
  frameIndex: number;
  yoloFrameStride: number;
  allowIntermediate: boolean;
  targetTrackId?: number | null;
}): MedicationEvidenceResolution | null {
  const exactDetections = personDetections(
    input.analysis[input.frameIndex],
    input.targetTrackId,
  );
  if (exactDetections.length) {
    return {
      detections:
        input.targetTrackId == null
          ? input.analysis[input.frameIndex]?.detections || exactDetections
          : exactDetections,
      interpolated: false,
      anchorFrameIndices: [input.frameIndex],
    };
  }
  if (!input.allowIntermediate) return null;

  const yoloFrameStride = Math.max(1, input.yoloFrameStride);
  // A sampled YOLO frame without a person is a real negative local result.
  // Only synthesize boxes for the retained camera frames between samples.
  if (input.frameIndex % yoloFrameStride === 0) return null;

  const maximumDistance = yoloFrameStride * 2;
  const previous = anchorPerson(
    input.analysis,
    input.frameIndex,
    -1,
    maximumDistance,
    input.targetTrackId,
  );
  const next = anchorPerson(
    input.analysis,
    input.frameIndex,
    1,
    maximumDistance,
    input.targetTrackId,
  );
  const anchor = previous?.person || next?.person;
  if (!anchor?.box) return null;

  let box = { ...anchor.box };
  const anchorFrameIndices: number[] = [];
  if (previous?.person.box && next?.person.box) {
    const progress =
      (input.frameIndex - previous.frameIndex) /
      (next.frameIndex - previous.frameIndex);
    box = {
      x1: interpolate(previous.person.box.x1, next.person.box.x1, progress),
      y1: interpolate(previous.person.box.y1, next.person.box.y1, progress),
      x2: interpolate(previous.person.box.x2, next.person.box.x2, progress),
      y2: interpolate(previous.person.box.y2, next.person.box.y2, progress),
    };
    anchorFrameIndices.push(previous.frameIndex, next.frameIndex);
  } else if (previous) {
    anchorFrameIndices.push(previous.frameIndex);
  } else if (next) {
    anchorFrameIndices.push(next.frameIndex);
  }

  return {
    detections: [
      {
        class_name: "person",
        confidence: anchor.confidence,
        box,
        trackId: input.targetTrackId ?? anchor.trackId,
        evidenceSource: "interpolated_yolo_box",
      },
    ],
    interpolated: true,
    anchorFrameIndices,
  };
}

export function medicationFrameRelevance(
  frameScores: IntakeFrameScore[],
  frameIndex: number,
  yoloFrameStride: number,
) {
  const exact = frameScores[frameIndex];
  if (exact?.handDistance !== null && exact?.handDistance !== undefined) {
    return Math.max(0, Math.min(1, exact.score / 100));
  }

  const maximumDistance = Math.max(1, yoloFrameStride * 2);
  const previous = frameScores
    .slice(Math.max(0, frameIndex - maximumDistance), frameIndex)
    .reverse()
    .find((score) => score.handDistance !== null);
  const next = frameScores
    .slice(frameIndex + 1, frameIndex + maximumDistance + 1)
    .find((score) => score.handDistance !== null);
  if (previous && next) {
    const progress =
      (frameIndex - previous.frameIndex) /
      (next.frameIndex - previous.frameIndex);
    return Math.max(
      0,
      Math.min(
        1,
        interpolate(previous.score, next.score, progress) / 100,
      ),
    );
  }
  const nearest = previous || next;
  return nearest ? Math.max(0, Math.min(1, nearest.score / 100)) : 0;
}

export function medicationContactFrameIndices(
  frameScores: IntakeFrameScore[],
  yoloFrameStride: number,
) {
  const poseScores = frameScores.filter(
    (score) => score.handDistance !== null,
  );
  if (!poseScores.length) return [];

  const contactFrame = poseScores.reduce((best, current) => {
    if (current.score !== best.score) {
      return current.score > best.score ? current : best;
    }
    return (current.handDistance ?? Number.POSITIVE_INFINITY) <
      (best.handDistance ?? Number.POSITIVE_INFINITY)
      ? current
      : best;
  });
  const stride = Math.max(1, Math.round(yoloFrameStride));
  const trackedSequence = [
    contactFrame.approachFrameIndex,
    contactFrame.contactFrameIndex ?? contactFrame.frameIndex,
    contactFrame.retreatFrameIndex,
  ].filter((frameIndex): frameIndex is number => frameIndex !== null);
  const completeTrackedSequence =
    contactFrame.scoringMode === "hand-aware-v2" &&
    trackedSequence.length === 3 &&
    new Set(trackedSequence).size === 3;

  // Preserve approach, closest contact and withdrawal. These exact sampled
  // frames must not be displaced by a sharper but less relevant context frame.
  return (completeTrackedSequence
    ? trackedSequence
    : [-stride, 0, stride].map(
        (offset) => contactFrame.frameIndex + offset,
      )
  )
    .filter(
      (frameIndex) =>
        frameIndex >= 0 &&
        frameIndex < frameScores.length &&
        typeof frameScores[frameIndex]?.handDistance === "number",
    );
}

export function medicationEventFrameIndices(
  frameScores: IntakeFrameScore[],
  yoloFrameStride: number,
) {
  const contactFrames = medicationContactFrameIndices(
    frameScores,
    yoloFrameStride,
  );
  if (!contactFrames.length) return [];
  const contactFrameIndex = contactFrames[Math.floor(contactFrames.length / 2)];
  const stride = Math.max(1, Math.round(yoloFrameStride));
  // A mouth-centric clip cannot establish where the object came from. Preserve
  // two earlier source/context samples (~2.8 s and ~1.8 s at the normal 5 FPS
  // YOLO cadence), followed by approach, contact and withdrawal.
  const sourceContextFrames = [-14 * stride, -9 * stride]
    .map((offset) => contactFrameIndex + offset)
    .filter(
      (frameIndex) =>
        frameIndex >= 0 &&
        frameIndex < frameScores.length &&
        typeof frameScores[frameIndex]?.handDistance === "number",
    );
  return Array.from(new Set([...sourceContextFrames, ...contactFrames])).sort(
    (left, right) => left - right,
  );
}

export async function selectMedicationEvidenceFrames(input: {
  images: string[];
  frameScores: IntakeFrameScore[];
  candidateIndices: number[];
  minimumFrames: number;
  maximumFrames: number;
  yoloFrameStride: number;
  targetTrackId?: number | null;
  sampleIntervalMs?: number;
  cupRemovalFrameIndex?: number | null;
}): Promise<SelectedEvidenceFrame[]> {
  const maximumFrames = Math.max(1, input.maximumFrames);
  const contactIndices = medicationContactFrameIndices(
    input.frameScores,
    input.yoloFrameStride,
  );
  const eventIndices = medicationEventFrameIndices(
    input.frameScores,
    input.yoloFrameStride,
  );
  // If a caller has fewer than five slots, retain the three action stages
  // before adding earlier context; never let context displace mouth contact.
  const eventAnchors = Array.from(
    new Set([...contactIndices, ...eventIndices]),
  )
    .filter((frameIndex) => Boolean(input.images[frameIndex]))
    .slice(0, maximumFrames)
    .sort((left, right) => left - right);
  const anchorIndices = medicationTimelineFrameIndices({
    candidateIndices: input.candidateIndices,
    anchorIndices: eventAnchors,
    maximumFrames,
    sampleIntervalMs: input.sampleIntervalMs,
    cupRemovalFrameIndex: input.cupRemovalFrameIndex,
  });
  const anchors = anchorIndices.length
    ? await selectEvidenceFrames({
        images: input.images,
        candidates: anchorIndices.map((frameIndex) => ({
          frameIndex,
          relevance: medicationFrameRelevance(
            input.frameScores,
            frameIndex,
            input.yoloFrameStride,
          ),
        })),
        minFrames: anchorIndices.length,
        maxFrames: anchorIndices.length,
      })
    : [];
  const anchorSet = new Set(anchors.map(({ frameIndex }) => frameIndex));
  const remainingSlots = Math.max(0, maximumFrames - anchors.length);
  const remainingCandidates = input.candidateIndices.filter(
    (frameIndex) => !anchorSet.has(frameIndex),
  );
  const additions = remainingSlots && remainingCandidates.length
    ? await selectEvidenceFrames({
        images: input.images,
        candidates: remainingCandidates.map((frameIndex) => ({
          frameIndex,
          relevance: medicationFrameRelevance(
            input.frameScores,
            frameIndex,
            input.yoloFrameStride,
          ),
        })),
        minFrames: Math.max(1, input.minimumFrames - anchors.length),
        maxFrames: remainingSlots,
      })
    : [];

  return [...anchors, ...additions].map((selection) => ({
    ...selection,
    selectionReason: contactIndices.includes(selection.frameIndex)
      ? "Anker der Hand-zum-Mund-Bewegung (Annäherung, Kontakt oder Rückbewegung)."
      : eventIndices.includes(selection.frameIndex)
      ? "Kontext vor der erkannten Hand-zum-Mund-Bewegung."
      : anchorSet.has(selection.frameIndex)
      ? "Zeitlicher Szenenkontext: Becherentnahme, Vorbereitung oder Verlauf der Aufnahme."
      : "Ergänzendes Evidenzbild nach Relevanz, Bildqualität und Bildvielfalt.",
  })).sort(
    (left, right) => left.frameIndex - right.frameIndex,
  );
}

// Preserve the short gesture, the actual dispenser event, and temporal
// context. Ranking every extra image by mouth proximity alone selects drinking
// again and again, leaving the missing extraction/transport unseen.
export function medicationTimelineFrameIndices(input: {
  candidateIndices: number[];
  anchorIndices: number[];
  maximumFrames: number;
  sampleIntervalMs?: number;
  cupRemovalFrameIndex?: number | null;
}): number[] {
  const candidates = [...new Set(input.candidateIndices)].sort((a, b) => a - b);
  const selected = new Set(input.anchorIndices.slice(0, input.maximumFrames));
  if (!candidates.length) return [...selected].sort((a, b) => a - b);
  const interval = input.sampleIntervalMs || 1_000 / 15;
  const nearest = (target: number) => candidates.reduce((best, index) =>
    Math.abs(index - target) < Math.abs(best - target) ? index : best,
  );
  const add = (index: number) => {
    if (selected.size < input.maximumFrames) selected.add(index);
  };
  if (input.cupRemovalFrameIndex != null) {
    for (const offsetMs of [-2_000, 0, 2_000]) {
      add(nearest(input.cupRemovalFrameIndex + offsetMs / interval));
    }
  }
  // First/last establish what happened before/after the strongest gesture.
  add(candidates[0]);
  add(candidates[candidates.length - 1]);
  return fillMedicationTimelineGaps(candidates, [...selected], input.maximumFrames);
}

export function fillMedicationTimelineGaps(
  candidates: number[],
  anchors: number[],
  maximumFrames: number,
): number[] {
  const selected = new Set(anchors.slice(0, maximumFrames));
  const remaining = [...new Set(candidates)].filter((index) => !selected.has(index));
  while (selected.size < maximumFrames && remaining.length) {
    // Fill the largest uncovered time interval before adding near-duplicates.
    const distance = (index: number) => selected.size
      ? Math.min(...[...selected].map((anchor) => Math.abs(anchor - index)))
      : 0;
    const next = remaining.reduce((best, index) => distance(index) > distance(best) ? index : best);
    selected.add(next);
    remaining.splice(remaining.indexOf(next), 1);
  }
  return [...selected].sort((a, b) => a - b);
}

export async function expandMedicationEvidenceSelection(input: {
  images: string[];
  analysis: AnalysisFrame[];
  frameScores: IntakeFrameScore[];
  candidateIndices: number[];
  currentSelections: SelectedEvidenceFrame[];
  maximumFrames: number;
  yoloFrameStride: number;
  targetTrackId?: number | null;
  includeSceneContext?: boolean;
  alternativeEventIndices?: number[];
}) {
  const currentSelections = Array.from(
    new Map(
      input.currentSelections.map((selection) => [
        selection.frameIndex,
        selection,
      ]),
    ).values(),
  ).slice(0, input.maximumFrames);
  const remainingSlots = Math.max(
    0,
    input.maximumFrames - currentSelections.length,
  );
  if (!remainingSlots) return currentSelections;

  const currentSet = new Set(
    currentSelections.map((selection) => selection.frameIndex),
  );
  const candidates = Array.from(new Set(input.candidateIndices)).filter(
    (frameIndex) =>
      !currentSet.has(frameIndex) &&
      Boolean(input.images[frameIndex]) &&
      (input.includeSceneContext || Boolean(
        resolveMedicationEvidenceFrame({
          analysis: input.analysis,
          frameIndex,
          yoloFrameStride: input.yoloFrameStride,
          allowIntermediate: true,
          targetTrackId: input.targetTrackId,
        }),
      )),
  );
  // Revisit another complete action before filling arbitrary time gaps. The
  // strongest track can be drinking while a shorter, earlier track contains
  // the medication gesture. These remain separate visual candidate events.
  const alternativeAnchors = (input.alternativeEventIndices || []).filter(
    (index) => candidates.includes(index),
  ).slice(0, remainingSlots);
  const gapIndices = fillMedicationTimelineGaps(
    candidates,
    [...currentSet, ...alternativeAnchors],
    input.maximumFrames,
  ).filter((index) => !currentSet.has(index));
  const additions: SelectedEvidenceFrame[] = [];

  const selectAdditions = async (frameIndices: number[], limit: number) => {
    if (!frameIndices.length || limit <= 0) return [];
    return selectEvidenceFrames({
      images: input.images,
      candidates: frameIndices.map((frameIndex) => ({
        frameIndex,
        relevance: medicationFrameRelevance(
          input.frameScores,
          frameIndex,
          input.yoloFrameStride,
        ),
      })),
      minFrames: frameIndices.length,
      maxFrames: limit,
    });
  };

  additions.push(...await selectAdditions(gapIndices, remainingSlots));

  return [...currentSelections, ...additions.map((selection) => ({
    ...selection,
    selectionReason: alternativeAnchors.includes(selection.frameIndex)
      ? "Zusätzlicher DeepAI-Pass: alternative erkannte Bewegungssequenz."
      : "Zusätzlicher DeepAI-Pass: zeitliche Lücke zwischen bisherigen Evidenzbildern schließen.",
  }))].sort(
    (left, right) => left.frameIndex - right.frameIndex,
  );
}
