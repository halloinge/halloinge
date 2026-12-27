export const TEST_RECORDINGS_API_PATH = "/api/test-recordings";

export type MedicationTestStatus =
  | "confirmed"
  | "probable"
  | "uncertain"
  | "not_detected"
  | "failed";

export type MedicationTestFailureStage =
  | "video"
  | "yolo"
  | "evidence"
  | "verification"
  | "persistence";

export type MedicationTestDiagnosticsSummary = {
  diagnosticsUrl: string;
  storedFrames: number;
  yoloBatches: number;
  failedYoloBatches: number;
  personDetectedFrames: number;
  poseCandidateFrames: number;
  maxLocalScore: number | null;
  maxLocalScoreFrameIndex: number | null;
};

export type MedicationTestDiagnosticLog = {
  timestamp: string;
  level: "info" | "success" | "warning" | "error";
  stage: string;
  message: string;
  details?: Record<string, string | number | boolean | null>;
};

export type MedicationTestDiagnosticFrameScore = {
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
  activeHand?: "left" | "right" | null;
  sameHandContinuity?: number;
  leftHandDistance?: number | null;
  rightHandDistance?: number | null;
  leftHandConfidence?: number;
  rightHandConfidence?: number;
  leftHandCloseness?: number;
  rightHandCloseness?: number;
  approachFrameIndex?: number | null;
  contactFrameIndex?: number | null;
  retreatFrameIndex?: number | null;
  scoringMode?: "legacy" | "hand-aware-v2";
  keypointSchema?: "coco17" | "wholebody59" | "unknown";
  selected: boolean;
};

export type MedicationTestDiagnosticEvidence = {
  label: string;
  details?: Record<string, string | number | boolean | null>;
};

export type MedicationTestDiagnosticFrame = {
  frameIndex: number;
  capturedAt: string;
  offsetMs: number;
  imageUrl: string;
  yolo: Record<string, unknown> | null;
  score: MedicationTestDiagnosticFrameScore | null;
  selectedForEvidence: boolean;
  evidence: MedicationTestDiagnosticEvidence[];
};

export type MedicationTestDiagnostics = {
  schemaVersion: 1;
  recordingId: string;
  testedAt: string;
  algorithm: Record<string, string | number | boolean | null>;
  logs: MedicationTestDiagnosticLog[];
  frames: MedicationTestDiagnosticFrame[];
};

export type MedicationTestDiagnosticsUpload = Omit<
  MedicationTestDiagnostics,
  "schemaVersion" | "recordingId" | "testedAt" | "frames"
> & {
  frames: Array<
    Omit<MedicationTestDiagnosticFrame, "imageUrl"> & {
      image: string;
    }
  >;
};

export type MedicationIntakeTestResult = {
  schemaVersion: 1 | 2;
  testedAt: string;
  sourceDurationMs: number;
  processingDurationMs: number | null;
  capturedFrames: number;
  yoloAnalyzedFrames: number;
  selectedFrameIndices: number[];
  deepAiVerificationAttempts: number;
  localConfidence: number | null;
  status: MedicationTestStatus;
  aiConfidence: number | null;
  conclusion: string;
  summary: string;
  failureStage: MedicationTestFailureStage | null;
  failureReason: string | null;
  warnings: string[];
  evidence: string[];
  alternatives: string[];
  verification: {
    organizerRecognized: boolean;
    extractionObserved: boolean;
    mouthContactObserved: boolean;
    sameHandContinuity: number;
    discardObserved: boolean;
    stationaryFaceTouch: boolean;
    contradictoryEvidence: string[];
  } | null;
  diagnostics: MedicationTestDiagnosticsSummary | null;
  aiUsage: {
    model: string;
    totalTokens: number;
    totalUsd: number;
  } | null;
};

export type MedicationEvaluationExpectation =
  | "intake"
  | "no_intake"
  | "unlabeled";

export type MedicationEvaluationActual =
  | "intake"
  | "no_intake"
  | "inconclusive"
  | "not_tested";

export type MedicationEvaluationClassification =
  | "true_positive"
  | "true_negative"
  | "false_positive"
  | "false_negative"
  | "unscored";

export type MedicationEvaluationCase = {
  recordingId: string;
  title: string;
  expectedText: string;
  expectedMedicationProbability: number;
  expectedFallProbability: number;
  expected: MedicationEvaluationExpectation;
  actual: MedicationEvaluationActual;
  actualStatus: MedicationTestStatus | null;
  classification: MedicationEvaluationClassification;
  correct: boolean | null;
  testedAt: string | null;
  processingDurationMs: number | null;
  capturedFrames: number;
  yoloAnalyzedFrames: number;
  selectedFrameIndices: number[];
  deepAiVerificationAttempts: number;
  localConfidence: number | null;
  aiConfidence: number | null;
  conclusion: string;
  summary: string;
  failureStage: MedicationTestFailureStage | null;
  failureReason: string | null;
  warnings: string[];
  evidence: string[];
  diagnostics: MedicationTestDiagnosticsSummary | null;
  totalTokens: number;
  totalUsd: number;
};

export type MedicationEvaluationReport = {
  schemaVersion: 1;
  generatedAt: string;
  reportFileName: string;
  markdownUrl: string;
  totals: {
    recordings: number;
    labeled: number;
    tested: number;
    scored: number;
    correct: number;
    accuracy: number | null;
    truePositive: number;
    trueNegative: number;
    falsePositive: number;
    falseNegative: number;
    inconclusive: number;
    notTested: number;
    unlabeled: number;
    totalTokens: number;
    totalUsd: number;
    totalProcessingDurationMs: number;
    averageProcessingDurationMs: number | null;
  };
  cases: MedicationEvaluationCase[];
};

export type TestVideoRecording = {
  schemaVersion: 1 | 2 | 3 | 4;
  id: string;
  name: string;
  notes: string;
  expectedDetection: string;
  expectedMedicationProbability: number;
  expectedFallProbability: number;
  lastMedicationTest: MedicationIntakeTestResult | null;
  createdAt: string;
  startedAt: string;
  durationMs: number;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  frameRate: number | null;
  cameraLabel: string | null;
  videoUrl: string;
  screenshotFileName: string | null;
  screenshotMimeType: string | null;
  screenshotSizeBytes: number | null;
  screenshotWidth: number | null;
  screenshotHeight: number | null;
  screenshotUrl: string | null;
  annotationFileName: string | null;
  annotationUrl: string | null;
};

export type TestVideoRecordingUpload = Omit<
  TestVideoRecording,
  | "schemaVersion"
  | "id"
  | "lastMedicationTest"
  | "fileName"
  | "sizeBytes"
  | "videoUrl"
  | "screenshotFileName"
  | "screenshotMimeType"
  | "screenshotSizeBytes"
  | "screenshotUrl"
  | "annotationFileName"
  | "annotationUrl"
> & {
  blob: Blob;
  screenshotBlob: Blob;
};

export type TestVideoRecordingAnnotationUpdate = {
  title: string;
  notes: string;
  expectedDetection: string;
  expectedMedicationProbability: number;
  expectedFallProbability: number;
};
