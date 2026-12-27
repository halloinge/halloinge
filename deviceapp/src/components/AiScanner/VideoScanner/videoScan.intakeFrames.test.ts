/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import {
  shouldRequestAdditionalVerificationEvidence,
  verificationReviewReason,
} from "../../../lib/backgroundDetection";
import {
  compareIntakeFrameScoring,
  selectLikelyIntakeFrames,
} from "./videoScan.intakeFrames";

type Keypoint = { x: number; y: number; confidence: number };

function intakeFrame(closeness: number) {
  const keypoints: Array<Keypoint | undefined> = Array.from(
    { length: 17 },
    () => undefined,
  );
  keypoints[0] = { x: 100, y: 80, confidence: 1 };
  keypoints[1] = { x: 90, y: 75, confidence: 1 };
  keypoints[2] = { x: 110, y: 75, confidence: 1 };
  keypoints[3] = { x: 80, y: 80, confidence: 1 };
  keypoints[4] = { x: 120, y: 80, confidence: 1 };
  keypoints[5] = { x: 75, y: 200, confidence: 1 };
  keypoints[6] = { x: 125, y: 200, confidence: 1 };

  // COCO-17 has no mouth/finger points. With this person box the estimated
  // mouth is y=125.6 and wrist-to-mouth distance normalizes against 75 px.
  keypoints[9] = {
    x: 100,
    y: 125.6 + 75 * (1 - closeness),
    confidence: 1,
  };

  return {
    detections: [
      {
        class_name: "person",
        confidence: 1,
        box: { x1: 0, y1: 0, x2: 200, y2: 300 },
        keypoint_schema: "coco17" as const,
        keypoint_count: 17,
        keypoints,
      },
    ],
  };
}

function splitHandFrame(leftCloseness?: number, rightCloseness?: number) {
  const frame = intakeFrame(leftCloseness ?? rightCloseness ?? 0);
  const keypoints = frame.detections[0].keypoints;
  keypoints[9] =
    leftCloseness === undefined
      ? undefined
      : {
          x: 100,
          y: 125.6 + 75 * (1 - leftCloseness),
          confidence: 1,
        };
  keypoints[10] =
    rightCloseness === undefined
      ? undefined
      : {
          x: 100,
          y: 125.6 + 75 * (1 - rightCloseness),
          confidence: 1,
        };
  return frame;
}

function scaledPerson(closeness: number, xOffset: number, scale: number) {
  const detection = intakeFrame(closeness).detections[0];
  return {
    ...detection,
    box: {
      x1: detection.box.x1 * scale + xOffset,
      y1: detection.box.y1 * scale,
      x2: detection.box.x2 * scale + xOffset,
      y2: detection.box.y2 * scale,
    },
    keypoints: detection.keypoints.map((point) =>
      point
        ? {
            ...point,
            x: point.x * scale + xOffset,
            y: point.y * scale,
          }
        : point,
    ),
  };
}

const temporalOptions = {
  sampleIntervalMs: 100,
  temporalWindowMs: 600,
};

test("a complete approach-interaction-retreat sequence outranks a static hand", () => {
  const completed = selectLikelyIntakeFrames(
    [0, 0.2, 0.6, 1, 0.6, 0.2, 0].map(intakeFrame),
    1,
    temporalOptions,
  );
  const stationary = selectLikelyIntakeFrames(
    Array.from({ length: 7 }, () => intakeFrame(1)),
    1,
    temporalOptions,
  );
  const completedPeak = completed.frameScores[3];
  const stationaryMiddle = stationary.frameScores[3];

  assert.ok(completedPeak.temporalScore > 90);
  assert.ok(completedPeak.sequenceCompleteness > 0.9);
  assert.equal(completedPeak.temporalPhase, "interaction");
  assert.ok(completedPeak.score > stationaryMiddle.score);
  assert.ok(stationaryMiddle.temporalScore <= 10.000_001);
  assert.ok(stationaryMiddle.sequenceCompleteness < 0.000_001);
});

test("an approach without a retreat receives only partial temporal credit", () => {
  const completed = selectLikelyIntakeFrames(
    [0, 0.2, 0.6, 1, 0.6, 0.2, 0].map(intakeFrame),
    1,
    temporalOptions,
  );
  const approachOnly = selectLikelyIntakeFrames(
    [0, 0.2, 0.6, 1, 1, 1, 1].map(intakeFrame),
    1,
    temporalOptions,
  );

  assert.ok(
    completed.frameScores[3].temporalScore >
      approachOnly.frameScores[3].temporalScore,
  );
  assert.equal(approachOnly.frameScores[2].temporalPhase, "approach");
});

test("hand-aware scoring does not join an approach and retreat from different hands", () => {
  const switchedHands = [
    splitHandFrame(0),
    splitHandFrame(0.2),
    splitHandFrame(0.6),
    splitHandFrame(1, 1),
    splitHandFrame(undefined, 0.6),
    splitHandFrame(undefined, 0.2),
    splitHandFrame(undefined, 0),
  ];
  const comparison = compareIntakeFrameScoring(
    switchedHands,
    1,
    temporalOptions,
  );
  const legacyPeak = comparison.legacy.frameScores[3];
  const handAwarePeak = comparison.handAware.frameScores[3];

  assert.ok(legacyPeak.sequenceCompleteness > 0.8);
  assert.ok(handAwarePeak.sequenceCompleteness < 0.01);
  assert.ok(legacyPeak.score > handAwarePeak.score);
});

test("selection prefers the completed gesture peak over a static close hand", () => {
  const staticFrames = Array.from({ length: 7 }, () => intakeFrame(1));
  const gap = [0, 0, 0].map(intakeFrame);
  const gesture = [0, 0.2, 0.6, 1, 0.6, 0.2, 0].map(intakeFrame);
  const selection = selectLikelyIntakeFrames(
    [...staticFrames, ...gap, ...gesture],
    1,
    temporalOptions,
  );

  assert.equal(selection.selectedIndices[0], 13);
});

test("temporal scoring preserves the gesture when YOLO analyzes every third frame", () => {
  const sparseAnalysis = new Array<
    ReturnType<typeof intakeFrame> | undefined
  >(19);
  [0, 0.2, 0.6, 1, 0.6, 0.2, 0].forEach((closeness, index) => {
    sparseAnalysis[index * 3] = intakeFrame(closeness);
  });

  const selection = selectLikelyIntakeFrames(sparseAnalysis, 1, {
    sampleIntervalMs: 1_000 / 15,
    temporalWindowMs: 600,
    frameStride: 3,
  });

  assert.equal(selection.selectedIndices[0], 9);
  assert.equal(selection.frameScores.length, sparseAnalysis.length);
  assert.ok(selection.frameScores.every((score) => score !== undefined));
  assert.ok(selection.frameScores[9].temporalScore > 90);
  assert.equal(selection.frameScores[9].temporalPhase, "interaction");
});

test("tracking selects the smaller person completing the intake gesture", () => {
  const gesture = [0, 0.2, 0.6, 1, 0.6, 0.2, 0];
  const analysis = gesture.map((closeness, index) => ({
    detections:
      index % 2 === 0
        ? [scaledPerson(0, 0, 1.35), scaledPerson(closeness, 400, 1)]
        : [scaledPerson(closeness, 400, 1), scaledPerson(0, 0, 1.35)],
  }));
  const legacy = selectLikelyIntakeFrames(analysis, 1, temporalOptions);
  const tracked = selectLikelyIntakeFrames(analysis, 1, {
    ...temporalOptions,
    personTracking: {
      enabled: true,
    },
  });

  assert.equal(legacy.selectedTrackId, null);
  assert.equal(tracked.trackCandidates.length, 2);
  assert.equal(tracked.selectedTrackId, 2);
  assert.ok((tracked.event?.sequenceCompleteness || 0) > 0.9);
  assert.ok(
    tracked.trackCandidates[0].handToMouthScore >
      tracked.trackCandidates[1].handToMouthScore,
  );
  assert.ok(
    tracked.trackedAnalysis.every(
      (frame) =>
        (frame?.detections || []).filter(
          (detection) => detection.class_name === "person",
        ).length === 2,
    ),
  );
});

test("borderline and positive medication results receive targeted second passes", () => {
  assert.equal(
    shouldRequestAdditionalVerificationEvidence("intake", {
      tookMedication: false,
      probability: 45,
      needsMoreImages: false,
    }),
    true,
  );
  assert.equal(
    shouldRequestAdditionalVerificationEvidence("intake", {
      tookMedication: true,
      probability: 75,
      needsMoreImages: false,
    }),
    true,
  );
  assert.equal(
    verificationReviewReason("intake", {
      tookMedication: true,
      probability: 75,
      needsMoreImages: false,
    }),
    "positive_contradiction",
  );
  assert.equal(
    verificationReviewReason("intake", {
      tookMedication: true,
      probability: 88,
      needsMoreImages: false,
      extractionObserved: true,
      mouthContactObserved: true,
      sameHandContinuity: 90,
      discardObserved: false,
      stationaryFaceTouch: false,
      contradictoryEvidence: [],
    }),
    null,
  );
});
