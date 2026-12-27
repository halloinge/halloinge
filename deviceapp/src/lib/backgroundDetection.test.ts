/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import {
  configuredDetectionFlows,
  resolveDetectionDeveloperSettings,
  deepAiEvidenceLimitForAttempt,
  verificationReviewReason,
} from "./backgroundDetection";

test("enables intake person tracking by default", () => {
  const settings = resolveDetectionDeveloperSettings();
  const flow = configuredDetectionFlows();

  assert.equal(settings.medicationIntake.trackingEnabled, true);
  assert.equal(flow.medicationIntake.intakeTracking?.enabled, true);
});

test("intake expands evidence on every pass within the API's eighteen-image bound", () => {
  const initial = configuredDetectionFlows().medicationIntake.evidence.maxFrames;
  assert.deepEqual([1, 2, 3].map((attempt) => deepAiEvidenceLimitForAttempt(initial, attempt)), [12, 15, 18]);
  assert.deepEqual([1, 2, 3].map((attempt) => deepAiEvidenceLimitForAttempt(6, attempt)), [6, 12, 18]);
});

test("occluded extraction alone does not overturn coherent intake, real contradictions still trigger review", () => {
  const positive = {
    tookMedication: true, probability: 82, needsMoreImages: false,
    extractionObserved: false, mouthContactObserved: true, sameHandContinuity: 78,
    discardObserved: false, stationaryFaceTouch: false, contradictoryEvidence: [],
  };
  assert.equal(verificationReviewReason("intake", positive), null);
  assert.equal(verificationReviewReason("intake", { ...positive, discardObserved: true }), "positive_contradiction");
  assert.equal(verificationReviewReason("intake", { ...positive, needsMoreImages: true }), "model_request");
});

test("preserves the legacy largest-person mode when tracking is disabled", () => {
  const flow = configuredDetectionFlows({
    medicationIntake: {
      trackingEnabled: false,
      observationDurationSeconds: 60,
      samplingRateFps: 15,
      resolution: "1280x720",
    },
  });

  assert.deepEqual(flow.medicationIntake.intakeTracking, {
    enabled: false,
  });
});

test("low-confidence drinking with missing medication context receives another pass", () => {
  const result = {
    tookMedication: false, probability: 18, needsMoreImages: false,
    organizerRecognized: true, extractionObserved: false,
    mouthContactObserved: true, discardObserved: false,
  };
  assert.equal(verificationReviewReason("intake", result), "missing_intake_context");
  assert.equal(verificationReviewReason("fall", result), null);
  assert.equal(verificationReviewReason("intake", { ...result, organizerRecognized: false }), null);
  assert.equal(verificationReviewReason("intake", { ...result, discardObserved: true }), null);
});
