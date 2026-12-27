export type DetectionType =
  | "medication_intake"
  | "fall"
  | "walking_speed"
  | "sleep_wake"
  | "prolonged_inactivity"
  | "night_wandering";

export type DetectionTriggerMode = "event" | "continuous" | "scheduled";
export type DetectionVerifier = "intake" | "fall";
export type DetectionResourceMode = "shared" | "exclusive";
export type DetectionResolution = "640x480" | "1280x720" | "1920x1080";
export type FallVerificationMode = "yolo_only" | "yolo_plus_deepai";
export type IntakeTrackingConfiguration = {
  enabled: boolean;
};
export const MAX_DEEPAI_VERIFICATION_ATTEMPTS = 3;
export const MAX_DEEPAI_SECOND_PASS_FRAMES = 12;
export const MAX_DEEPAI_THIRD_PASS_FRAMES = 18;

export function deepAiEvidenceLimitForAttempt(
  initialMaxFrames: number,
  attempt: number
) {
  const initialLimit = Math.max(1, Math.round(initialMaxFrames));
  if (attempt <= 1) return initialLimit;

  const secondPassLimit = Math.max(
    initialLimit,
    Math.min(
      Math.min(MAX_DEEPAI_THIRD_PASS_FRAMES, Math.max(MAX_DEEPAI_SECOND_PASS_FRAMES, initialLimit + 3)),
      Math.max(initialLimit + 3, initialLimit * 2)
    )
  );
  if (attempt === 2) return secondPassLimit;

  return Math.max(
    secondPassLimit,
    Math.min(
      MAX_DEEPAI_THIRD_PASS_FRAMES,
      Math.max(secondPassLimit + 3, Math.ceil(secondPassLimit * 1.5))
    )
  );
}

export type DetectionEventStatus =
  | "confirmed"
  | "probable"
  | "uncertain"
  | "not_detected"
  | "failed";

export type DetectionFlowDefinition = {
  type: DetectionType;
  label: string;
  triggerMode: DetectionTriggerMode;
  observationMs: number;
  observationIntervalMs: number | null;
  sampleIntervalMs: number;
  yoloFrameStride: number;
  resolution: DetectionResolution;
  intakeTracking?: IntakeTrackingConfiguration;
  fallVerificationMode?: FallVerificationMode;
  rollingBufferMs: number;
  yoloBatchSize: number;
  candidateThreshold: number;
  resources: {
    priority: number;
    mode: DetectionResourceMode;
    pauseLowerPriority: boolean;
  };
  evidence: {
    minFrames: number;
    maxFrames: number;
  };
  verifier: DetectionVerifier;
};

export const DETECTION_FLOWS: Record<
  "medicationIntake" | "fall",
  DetectionFlowDefinition
> = {
  medicationIntake: {
    type: "medication_intake",
    label: "Medikamenteneinnahme",
    triggerMode: "event",
    observationMs: 60_000,
    observationIntervalMs: null,
    sampleIntervalMs: 1_000 / 15,
    yoloFrameStride: 3,
    resolution: "1280x720",
    rollingBufferMs: 0,
    yoloBatchSize: 10,
    candidateThreshold: 0,
    resources: {
      priority: 100,
      mode: "exclusive",
      pauseLowerPriority: true,
    },
    evidence: { minFrames: 3, maxFrames: 12 },
    verifier: "intake",
  },
  fall: {
    type: "fall",
    label: "Sturzerkennung",
    triggerMode: "continuous",
    observationMs: 0,
    observationIntervalMs: 1_000,
    sampleIntervalMs: 1_000,
    yoloFrameStride: 1,
    resolution: "640x480",
    fallVerificationMode: "yolo_plus_deepai",
    rollingBufferMs: 120_000,
    yoloBatchSize: 1,
    candidateThreshold: 0.35,
    resources: {
      priority: 20,
      mode: "shared",
      pauseLowerPriority: false,
    },
    evidence: { minFrames: 3, maxFrames: 6 },
    verifier: "fall",
  },
};

export type DetectionDeveloperSettings = {
  medicationIntake: {
    observationDurationSeconds: number;
    samplingRateFps: number;
    resolution: DetectionResolution;
    trackingEnabled: boolean;
  };
  fall: {
    observationDurationSeconds: number;
    observationIntervalSeconds: number;
    samplingRateFps: number;
    resolution: DetectionResolution;
    verificationMode: FallVerificationMode;
  };
};

export const DEFAULT_DETECTION_DEVELOPER_SETTINGS: DetectionDeveloperSettings = {
  medicationIntake: {
    observationDurationSeconds: 60,
    samplingRateFps: 15,
    resolution: "1280x720",
    trackingEnabled: true,
  },
  fall: {
    observationDurationSeconds: 120,
    observationIntervalSeconds: 1,
    samplingRateFps: 1,
    resolution: "640x480",
    verificationMode: "yolo_plus_deepai",
  },
};

const RESOLUTIONS = new Set<DetectionResolution>([
  "640x480",
  "1280x720",
  "1920x1080",
]);

const clampInteger = (value: unknown, fallback: number, min: number, max: number) => {
  const parsed = typeof value === "number" ? Math.round(value) : Number.NaN;
  return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
};

const resolutionValue = (
  value: unknown,
  fallback: DetectionResolution
): DetectionResolution =>
  typeof value === "string" && RESOLUTIONS.has(value as DetectionResolution)
    ? (value as DetectionResolution)
    : fallback;

const fallVerificationModeValue = (value: unknown): FallVerificationMode =>
  value === "yolo_only" || value === "yolo_plus_deepai"
    ? value
    : DEFAULT_DETECTION_DEVELOPER_SETTINGS.fall.verificationMode;

const booleanValue = (value: unknown, fallback: boolean) =>
  typeof value === "boolean" ? value : fallback;

export function resolveDetectionDeveloperSettings(
  value?: Partial<DetectionDeveloperSettings> | null
): DetectionDeveloperSettings {
  const defaults = DEFAULT_DETECTION_DEVELOPER_SETTINGS;
  const medication = value?.medicationIntake;
  const fall = value?.fall;
  return {
    medicationIntake: {
      observationDurationSeconds: clampInteger(
        medication?.observationDurationSeconds,
        defaults.medicationIntake.observationDurationSeconds,
        1,
        300
      ),
      samplingRateFps: clampInteger(
        medication?.samplingRateFps,
        defaults.medicationIntake.samplingRateFps,
        1,
        30
      ),
      resolution: resolutionValue(
        medication?.resolution,
        defaults.medicationIntake.resolution
      ),
      trackingEnabled: booleanValue(
        medication?.trackingEnabled,
        defaults.medicationIntake.trackingEnabled
      ),
    },
    fall: {
      observationDurationSeconds: clampInteger(
        fall?.observationDurationSeconds,
        defaults.fall.observationDurationSeconds,
        10,
        600
      ),
      observationIntervalSeconds: clampInteger(
        fall?.observationIntervalSeconds,
        defaults.fall.observationIntervalSeconds,
        1,
        60
      ),
      samplingRateFps: clampInteger(
        fall?.samplingRateFps,
        defaults.fall.samplingRateFps,
        1,
        10
      ),
      resolution: resolutionValue(fall?.resolution, defaults.fall.resolution),
      verificationMode: fallVerificationModeValue(fall?.verificationMode),
    },
  };
}

export function configuredDetectionFlows(
  settings?: Partial<DetectionDeveloperSettings> | null
): typeof DETECTION_FLOWS {
  const resolved = resolveDetectionDeveloperSettings(settings);
  const medication = resolved.medicationIntake;
  const fall = resolved.fall;
  return {
    medicationIntake: {
      ...DETECTION_FLOWS.medicationIntake,
      observationMs: medication.observationDurationSeconds * 1_000,
      sampleIntervalMs: 1_000 / medication.samplingRateFps,
      resolution: medication.resolution,
      intakeTracking: {
        enabled: medication.trackingEnabled,
      },
    },
    fall: {
      ...DETECTION_FLOWS.fall,
      observationMs: fall.observationDurationSeconds * 1_000,
      observationIntervalMs: fall.observationIntervalSeconds * 1_000,
      sampleIntervalMs: Math.round(1_000 / fall.samplingRateFps),
      yoloBatchSize: fall.samplingRateFps,
      resolution: fall.resolution,
      fallVerificationMode: fall.verificationMode,
      rollingBufferMs: fall.observationDurationSeconds * 1_000,
    },
  };
}

export const DETECTION_DEVELOPER_TEST_EVENT = "avatarmediki:detection-test";
export type DetectionDeveloperTestDetail = {
  flow: "medicationIntake" | "fall";
};

export function startDetectionDeveloperTest(
  flow: DetectionDeveloperTestDetail["flow"]
): void {
  window.dispatchEvent(
    new CustomEvent<DetectionDeveloperTestDetail>(
      DETECTION_DEVELOPER_TEST_EVENT,
      { detail: { flow } }
    )
  );
}

export function shouldPauseFlow(
  candidate: DetectionFlowDefinition,
  active: DetectionFlowDefinition
): boolean {
  return (
    candidate.type !== active.type &&
    active.resources.mode === "exclusive" &&
    active.resources.pauseLowerPriority &&
    active.resources.priority > candidate.resources.priority
  );
}

export type DetectionRun = {
  id: string;
  flow: DetectionFlowDefinition;
  trigger: string;
  startedAt: string;
};

export type DetectionEvidencePayload = {
  dataUrl: string;
  capturedAt: string;
  sourceFrameIndex: number;
  relevance: number;
};

export type DetectionAiUsage = {
  provider: "openai";
  model: string;
  serviceTier: string;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  cost: {
    currency: "USD";
    inputUsd: number;
    cachedInputUsd: number;
    outputUsd: number;
    totalUsd: number;
    estimated: true;
    pricing: {
      inputPerMillionUsd: number;
      cachedInputPerMillionUsd: number;
      outputPerMillionUsd: number;
      snapshotDate: string;
      source: string;
    };
  };
};

export type DetectionEventPayload = {
  schemaVersion: 1;
  runId: string;
  type: DetectionType;
  trigger: string;
  startedAt: string;
  endedAt: string;
  status: DetectionEventStatus;
  localConfidence: number | null;
  aiConfidence: number | null;
  summary: string;
  evidence: DetectionEvidencePayload[];
  aiUsage: DetectionAiUsage | null;
  aiResult: Record<string, unknown>;
  debug: Record<string, unknown>;
};

export function createDetectionRun(
  flow: DetectionFlowDefinition,
  trigger: string
): DetectionRun {
  const startedAt = new Date().toISOString();
  const randomPart =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2);

  return {
    id: `${flow.type}-${randomPart}`,
    flow,
    trigger,
    startedAt,
  };
}

export function normalizedProbability(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(1, value > 1 ? value / 100 : value));
}

export function shouldRequestAdditionalVerificationEvidence(
  verifier: DetectionVerifier,
  result: Record<string, unknown>,
): boolean {
  return verificationReviewReason(verifier, result) !== null;
}

export type VerificationReviewReason =
  | "model_request"
  | "borderline"
  | "missing_intake_context"
  | "positive_contradiction";

export function verificationReviewReason(
  verifier: DetectionVerifier,
  result: Record<string, unknown>,
): VerificationReviewReason | null {
  if (result.needsMoreImages === true) return "model_request";
  if (verifier !== "intake") return null;

  const confidence = normalizedProbability(result.probability);
  if (result.tookMedication === true || (confidence ?? 0) >= 0.7) {
    const continuity =
      typeof result.sameHandContinuity === "number" &&
      Number.isFinite(result.sameHandContinuity)
        ? result.sameHandContinuity
        : null;
    const hasContradictions =
      Array.isArray(result.contradictoryEvidence) &&
      result.contradictoryEvidence.length > 0;
    const positiveNeedsReview =
      continuity === null ||
      continuity < 60 ||
      result.mouthContactObserved !== true ||
      result.discardObserved === true ||
      result.stationaryFaceTouch === true ||
      hasContradictions;
    return positiveNeedsReview ? "positive_contradiction" : null;
  }
  if (confidence !== null && confidence >= 0.35 && confidence < 0.7) {
    return "borderline";
  }
  // Low confidence can mean the selected frames show only later drinking.
  // Request another candidate action/context even if the model did not ask.
  if (result.tookMedication === false && result.organizerRecognized === true &&
      result.extractionObserved === false && result.discardObserved !== true) {
    return "missing_intake_context";
  }
  return null;
}

export function statusForVerification(
  verifier: DetectionVerifier,
  result: Record<string, unknown>
): DetectionEventStatus {
  const confidence = normalizedProbability(result.probability);
  const explicitlyConfirmed =
    verifier === "fall"
      ? result.fallDetected === true
      : result.tookMedication === true;

  if (explicitlyConfirmed || (confidence !== null && confidence >= 0.7)) {
    return "confirmed";
  }
  if (confidence !== null && confidence >= 0.5) return "probable";
  if (result.needsMoreImages === true || confidence === null)
    return "uncertain";
  return "not_detected";
}

export function buildDetectionEvent(input: {
  run: DetectionRun;
  result: Record<string, unknown>;
  localConfidence: number | null;
  evidence: DetectionEvidencePayload[];
  debug: Record<string, unknown>;
}): DetectionEventPayload {
  const yoloOnly = input.result.verificationMode === "yolo_only";
  const reason =
    typeof input.result.reason === "string" ? input.result.reason.trim() : "";
  const answer =
    typeof input.result.answer === "string" ? input.result.answer.trim() : "";
  const aiUsage =
    input.result.aiUsage &&
    typeof input.result.aiUsage === "object" &&
    "totalTokens" in input.result.aiUsage &&
    "cost" in input.result.aiUsage
      ? (input.result.aiUsage as DetectionAiUsage)
      : null;

  return {
    schemaVersion: 1,
    runId: input.run.id,
    type: input.run.flow.type,
    trigger: input.run.trigger,
    startedAt: input.run.startedAt,
    endedAt: new Date().toISOString(),
    status: statusForVerification(input.run.flow.verifier, input.result),
    localConfidence: input.localConfidence,
    aiConfidence: yoloOnly
      ? null
      : normalizedProbability(input.result.probability),
    summary: reason || answer || "Keine Zusammenfassung verfügbar.",
    evidence: input.evidence,
    aiUsage,
    aiResult: input.result,
    debug: {
      flow: input.run.flow,
      pipeline: [
        "trigger",
        "camera_observation",
        "local_yolo",
        "evidence_selection",
        yoloOnly ? "local_yolo_conclusion" : "ai_verification",
        "persistence",
      ],
      ...input.debug,
    },
  };
}
