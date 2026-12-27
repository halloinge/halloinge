/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import {
  expandMedicationEvidenceSelection,
  resolveMedicationEvidenceFrame,
  medicationTimelineFrameIndices,
  fillMedicationTimelineGaps,
  medicationSceneCandidateIndices,
} from "./medicationEvidenceFrames";

const person = (x1: number, x2: number) => ({
  detections: [
    {
      class_name: "person",
      confidence: 0.9,
      box: { x1, y1: 10, x2, y2: 110 },
    },
  ],
});

test("fragmented tracking cannot hide the first 23 seconds of the recording", () => {
  // Regression topology from the 21 September run: 946 captured images, but
  // the selected drinking track only covers frames 344 through 564.
  const images = Array.from({ length: 946 }, (_, i) => `frame-${i}`);
  const analysis = images.map((_, i) => i >= 344 && i <= 564 ? person(0, 100) : undefined);
  const candidates = medicationSceneCandidateIndices(images, analysis);
  const selected = medicationTimelineFrameIndices({
    candidateIndices: candidates,
    anchorIndices: [447, 462, 474, 489, 498],
    maximumFrames: 12,
    sampleIntervalMs: 1_000 / 15,
    cupRemovalFrameIndex: 12,
  });
  assert.equal(candidates.length, 946);
  for (const index of [0, 12, 42, 945, 474, 489, 498]) {
    assert.ok(selected.includes(index), `missing action/context frame ${index}`);
  }
  assert.equal(selected.length, 12);
});

test("scene context does not invent person evidence for an empty recording", () => {
  assert.deepEqual(medicationSceneCandidateIndices(["frame-0"], [{ detections: [] }]), []);
  assert.deepEqual(medicationSceneCandidateIndices(["", "frame-1"], [person(0, 100)]), [1]);
});

test("a retry preserves an earlier action from another track instead of more drinking", async () => {
  const images = Array.from({ length: 946 }, (_, i) => `frame-${i}`);
  const analysis = images.map((_, i) => i >= 344 && i <= 564 ? person(0, 100) : undefined);
  const current = [0, 12, 42, 220, 344, 369, 395, 447, 474, 489, 564, 945];
  const expanded = await expandMedicationEvidenceSelection({
    images, analysis, frameScores: [],
    candidateIndices: medicationSceneCandidateIndices(images, analysis),
    currentSelections: current.map((frameIndex) => ({ frameIndex, relevance: 0, quality: 1 })),
    maximumFrames: 15, yoloFrameStride: 3, targetTrackId: 5,
    includeSceneContext: true, alternativeEventIndices: [80, 95, 110],
  });
  assert.deepEqual(expanded.map(({ frameIndex }) => frameIndex),
    [...current, 80, 95, 110].sort((a, b) => a - b));
});

test("uses the direct YOLO detection on analyzed medication frames", () => {
  const analysis = [person(0, 100), undefined, undefined, person(30, 130)];
  const resolved = resolveMedicationEvidenceFrame({
    analysis,
    frameIndex: 0,
    yoloFrameStride: 3,
    allowIntermediate: false,
  });

  assert.equal(resolved?.interpolated, false);
  assert.deepEqual(resolved?.anchorFrameIndices, [0]);
});

test("interpolates a person box for retained frames between YOLO samples", () => {
  const analysis = [person(0, 100), undefined, undefined, person(30, 130)];
  const resolved = resolveMedicationEvidenceFrame({
    analysis,
    frameIndex: 1,
    yoloFrameStride: 3,
    allowIntermediate: true,
  });

  assert.equal(resolved?.interpolated, true);
  assert.deepEqual(resolved?.anchorFrameIndices, [0, 3]);
  assert.deepEqual(resolved?.detections[0].box, {
    x1: 10,
    y1: 10,
    x2: 110,
    y2: 110,
  });
});

test("does not reuse intermediate frames before DeepAI asks for more images", () => {
  const analysis = [person(0, 100), undefined, undefined, person(30, 130)];
  const resolved = resolveMedicationEvidenceFrame({
    analysis,
    frameIndex: 2,
    yoloFrameStride: 3,
    allowIntermediate: false,
  });

  assert.equal(resolved, null);
});

test("does not interpolate over a sampled YOLO frame with no person", () => {
  const analysis = [
    person(0, 100),
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    person(60, 160),
  ];
  const resolved = resolveMedicationEvidenceFrame({
    analysis,
    frameIndex: 3,
    yoloFrameStride: 3,
    allowIntermediate: true,
  });

  assert.equal(resolved, null);
});

test("expands temporal coverage before adding near-duplicate intermediate frames", async () => {
  const analysis = [person(0, 100), undefined, undefined, person(30, 130)];
  const expanded = await expandMedicationEvidenceSelection({
    images: ["frame-0", "frame-1", "frame-2", "frame-3"],
    analysis,
    frameScores: [],
    candidateIndices: [0, 1, 2, 3],
    currentSelections: [{ frameIndex: 0, relevance: 1, quality: 1 }],
    maximumFrames: 3,
    yoloFrameStride: 3,
  });

  assert.deepEqual(
    expanded.map(({ frameIndex }) => frameIndex),
    [0, 1, 3],
  );
});

test("retains early dispenser context when the strongest gesture is later drinking", () => {
  const anchors = [397, 412, 424, 437, 446];
  const selected = medicationTimelineFrameIndices({
    candidateIndices: Array.from({ length: 1200 }, (_, index) => index),
    anchorIndices: anchors,
    maximumFrames: 12,
    sampleIntervalMs: 1_000 / 15,
    cupRemovalFrameIndex: 150,
  });
  assert.equal(selected.length, 12);
  for (const index of [...anchors, 120, 150, 180, 0, 1199]) assert.ok(selected.includes(index));
  assert.deepEqual(selected, [...selected].sort((a, b) => a - b));
});

test("additional evidence bridges a twelve-second gap instead of repeating drinking frames", () => {
  const selected = fillMedicationTimelineGaps(
    Array.from({ length: 240 }, (_, i) => i),
    [0, 15, 30, 210, 225, 239],
    9,
  );
  assert.ok(selected.includes(120));
  assert.ok(selected.includes(75));
  assert.ok(selected.includes(165));
  assert.equal(new Set(selected).size, 9);
});

test("only chooses available candidates and respects small evidence budgets", () => {
  assert.deepEqual(medicationTimelineFrameIndices({ candidateIndices: [], anchorIndices: [], maximumFrames: 12 }), []);
  assert.deepEqual(medicationTimelineFrameIndices({ candidateIndices: [0, 15, 30], anchorIndices: [15], maximumFrames: 2 }), [0, 15]);
});

test("locks direct and interpolated evidence to the selected person track", () => {
  const analysis = [
    {
      detections: [
        { ...person(0, 200).detections[0], trackId: 1 },
        { ...person(400, 500).detections[0], trackId: 2 },
      ],
    },
    undefined,
    undefined,
    {
      detections: [
        { ...person(30, 230).detections[0], trackId: 1 },
        { ...person(430, 530).detections[0], trackId: 2 },
      ],
    },
  ];
  const direct = resolveMedicationEvidenceFrame({
    analysis,
    frameIndex: 0,
    yoloFrameStride: 3,
    allowIntermediate: false,
    targetTrackId: 2,
  });
  const interpolated = resolveMedicationEvidenceFrame({
    analysis,
    frameIndex: 1,
    yoloFrameStride: 3,
    allowIntermediate: true,
    targetTrackId: 2,
  });

  assert.equal(direct?.detections.length, 1);
  assert.equal(direct?.detections[0].trackId, 2);
  assert.deepEqual(interpolated?.detections[0].box, {
    x1: 410,
    y1: 10,
    x2: 510,
    y2: 110,
  });
  assert.equal(interpolated?.detections[0].trackId, 2);
});
