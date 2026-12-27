import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, type WriteStream } from "node:fs";
import {
  lstat,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { once } from "node:events";
import path from "node:path";
import type { Request } from "express";
import { config } from "../config.js";
import { contentLength } from "../http-utils.js";

export const MAX_VIDEO_BYTES = 250 * 1024 * 1024;
export const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;
export const MAX_UPLOAD_BYTES =
  MAX_VIDEO_BYTES + MAX_SCREENSHOT_BYTES + 128 * 1024;
export const MAX_DIAGNOSTICS_UPLOAD_BYTES = 96 * 1024 * 1024;
const MAX_METADATA_CHARACTERS = 16 * 1024;
const MAX_METADATA_BYTES = MAX_METADATA_CHARACTERS * 4;
const MAX_EXPECTED_DETECTION_CHARACTERS = 8 * 1024;
const MAX_TEST_SUMMARY_CHARACTERS = 1_000;
const MAX_TEST_WARNING_CHARACTERS = 500;
const MAX_DIAGNOSTIC_FRAMES = 400;
const MAX_DIAGNOSTIC_FRAME_BYTES = 768 * 1024;
const MAX_DIAGNOSTIC_LOG_ENTRIES = 200;
const MAX_DURATION_MS = 10 * 60 * 1000;
const MEDICATION_EVALUATION_REPORT_FILE =
  "medication-intake-evaluation-report.md";
const MEDICATION_EVALUATION_REPORT_JSON_FILE =
  "medication-intake-evaluation-report.json";
const VIDEO_FILE_PATTERN =
  /^[a-z0-9](?:[a-z0-9-]{0,79}[a-z0-9])?-\d{8}T\d{6}Z-[0-9a-f]{8}\.(?:webm|mp4|ogv)$/;
const SCREENSHOT_FILE_PATTERN =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.(?:jpg|png)$/i;
const RECORDING_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DIAGNOSTICS_ID_PATTERN = RECORDING_ID_PATTERN;

export class RecordingStorageError extends Error {
  constructor(message: string, readonly status = 500) {
    super(message);
    this.name = "RecordingStorageError";
  }
}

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
  diagnosticsId: string;
  diagnosticsUrl?: string;
  storedFrames: number;
  yoloBatches: number;
  failedYoloBatches: number;
  personDetectedFrames: number;
  poseCandidateFrames: number;
  maxLocalScore: number | null;
  maxLocalScoreFrameIndex: number | null;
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

export type TestRecording = {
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
  screenshotFileName: string | null;
  screenshotMimeType: string | null;
  screenshotSizeBytes: number | null;
  screenshotWidth: number | null;
  screenshotHeight: number | null;
  annotationFileName: string | null;
  videoUrl?: string;
  screenshotUrl?: string | null;
  annotationUrl?: string | null;
};

type Metadata = Pick<
  TestRecording,
  | "name"
  | "notes"
  | "expectedDetection"
  | "expectedMedicationProbability"
  | "expectedFallProbability"
  | "createdAt"
  | "startedAt"
  | "durationMs"
  | "mimeType"
  | "width"
  | "height"
  | "frameRate"
  | "cameraLabel"
> & {
  screenshotWidth: number;
  screenshotHeight: number;
};

type FilePart = {
  path: string;
  contentType: string;
  size: number;
  header: Buffer;
};

type ParsedUpload = {
  video: FilePart;
  screenshot: FilePart;
  metadataText: string;
};

type DiagnosticPrimitive = string | number | boolean | null;

type MedicationTestDiagnosticLog = {
  timestamp: string;
  level: "info" | "success" | "warning" | "error";
  stage: string;
  message: string;
  details?: Record<string, DiagnosticPrimitive>;
};

type MedicationTestDiagnosticFrame = {
  frameIndex: number;
  capturedAt: string;
  offsetMs: number;
  imageFileName: string;
  yolo: Record<string, unknown> | null;
  score: Record<string, DiagnosticPrimitive> | null;
  selectedForEvidence: boolean;
  evidence: Array<{
    label: string;
    details?: Record<string, DiagnosticPrimitive>;
  }>;
};

export type MedicationTestDiagnostics = {
  schemaVersion: 1;
  recordingId: string;
  testedAt: string;
  algorithm: Record<string, DiagnosticPrimitive>;
  logs: MedicationTestDiagnosticLog[];
  frames: Array<MedicationTestDiagnosticFrame & { imageUrl?: string }>;
};

type MedicationTestDiagnosticsUpload = {
  algorithm: Record<string, DiagnosticPrimitive>;
  logs: MedicationTestDiagnosticLog[];
  frames: Array<Omit<MedicationTestDiagnosticFrame, "imageFileName"> & {
    image: Buffer;
  }>;
};

type PartSink =
  | {
      kind: "file";
      name: "video" | "screenshot";
      path: string;
      contentType: string;
      stream: WriteStream;
      size: number;
      header: Buffer;
      error?: Error;
    }
  | { kind: "metadata"; chunks: Buffer[]; size: number }
  | { kind: "discard" };

function directory(): string {
  return config.testRecordingsDirectory;
}

function metadataPath(id: string): string {
  return path.join(directory(), `${id}.json`);
}

function diagnosticsDirectoryPath(
  recordingId: string,
  diagnosticsId: string
): string {
  if (
    !RECORDING_ID_PATTERN.test(recordingId) ||
    !DIAGNOSTICS_ID_PATTERN.test(diagnosticsId)
  ) {
    throw new RecordingStorageError("Ungültiger Diagnosepfad.");
  }
  return path.join(
    directory(),
    `${recordingId}.${diagnosticsId}.medication-diagnostics`
  );
}

function diagnosticsJsonPath(
  recordingId: string,
  diagnosticsId: string
): string {
  return path.join(
    diagnosticsDirectoryPath(recordingId, diagnosticsId),
    "diagnostics.json"
  );
}

function expectedAnnotationFileName(
  recording: Pick<TestRecording, "fileName">
): string {
  return `${recording.fileName}.md`;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function requiredText(
  value: unknown,
  field: string,
  maximum: number,
  fallback?: string
): string {
  const normalized = typeof value === "string" ? value.trim() : "";
  const result = normalized || fallback;
  if (!result) throw new RecordingStorageError(`${field} fehlt.`, 400);
  return result.slice(0, maximum);
}

function optionalText(value: unknown, maximum: number): string {
  return typeof value === "string" ? value.trim().slice(0, maximum) : "";
}

function optionalProbability(value: unknown, field: string): number | null {
  if (value === undefined || value === null) return null;
  return boundedNumber(value, field, 0, 1);
}

function stringList(
  value: unknown,
  field: string,
  maximumItems: number,
  maximumCharacters: number
): string[] {
  if (!Array.isArray(value) || value.length > maximumItems) {
    throw new RecordingStorageError(`${field} ist ungültig.`, 400);
  }
  if (value.some((item) => typeof item !== "string")) {
    throw new RecordingStorageError(`${field} ist ungültig.`, 400);
  }
  return value.map((item) => item.trim().slice(0, maximumCharacters));
}

function frameIndexList(value: unknown): number[] {
  if (!Array.isArray(value) || value.length > 24) {
    throw new RecordingStorageError("Ausgewählte Testframes sind ungültig.", 400);
  }
  if (
    value.some(
      (item) =>
        typeof item !== "number" ||
        !Number.isSafeInteger(item) ||
        item < 0 ||
        item > 1_000
    )
  ) {
    throw new RecordingStorageError("Ausgewählte Testframes sind ungültig.", 400);
  }
  return value;
}

const medicationTestStatuses = new Set<MedicationTestStatus>([
  "confirmed",
  "probable",
  "uncertain",
  "not_detected",
  "failed",
]);

const medicationTestFailureStages = new Set<MedicationTestFailureStage>([
  "video",
  "yolo",
  "evidence",
  "verification",
  "persistence",
]);

function primitiveRecord(
  value: unknown,
  field: string,
  maximumEntries = 40
): Record<string, DiagnosticPrimitive> {
  if (!isObject(value) || Object.keys(value).length > maximumEntries) {
    throw new RecordingStorageError(`${field} ist ungültig.`, 400);
  }
  const result: Record<string, DiagnosticPrimitive> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (
      entry !== null &&
      typeof entry !== "string" &&
      typeof entry !== "number" &&
      typeof entry !== "boolean"
    ) {
      throw new RecordingStorageError(`${field} ist ungültig.`, 400);
    }
    if (typeof entry === "number" && !Number.isFinite(entry)) {
      throw new RecordingStorageError(`${field} ist ungültig.`, 400);
    }
    result[key.slice(0, 100)] =
      typeof entry === "string" ? entry.slice(0, 1_000) : entry;
  }
  return result;
}

function diagnosticsSummary(
  value: unknown
): MedicationTestDiagnosticsSummary | null {
  if (value === undefined || value === null) return null;
  if (!isObject(value)) {
    throw new RecordingStorageError("Testdiagnostik ist ungültig.", 400);
  }
  const diagnosticsId =
    typeof value.diagnosticsId === "string" ? value.diagnosticsId : "";
  if (!DIAGNOSTICS_ID_PATTERN.test(diagnosticsId)) {
    throw new RecordingStorageError("Testdiagnostik ist ungültig.", 400);
  }
  return {
    diagnosticsId,
    storedFrames: boundedNumber(
      value.storedFrames,
      "Gespeicherte Diagnoseframes",
      0,
      MAX_DIAGNOSTIC_FRAMES
    ),
    yoloBatches: boundedNumber(value.yoloBatches, "YOLO-Batches", 0, 1_000),
    failedYoloBatches: boundedNumber(
      value.failedYoloBatches,
      "Fehlgeschlagene YOLO-Batches",
      0,
      1_000
    ),
    personDetectedFrames: boundedNumber(
      value.personDetectedFrames,
      "Frames mit Person",
      0,
      MAX_DIAGNOSTIC_FRAMES
    ),
    poseCandidateFrames: boundedNumber(
      value.poseCandidateFrames,
      "Pose-Kandidaten",
      0,
      MAX_DIAGNOSTIC_FRAMES
    ),
    maxLocalScore: optionalNumber(
      value.maxLocalScore,
      "Maximaler lokaler Score",
      0,
      100
    ),
    maxLocalScoreFrameIndex:
      value.maxLocalScoreFrameIndex === undefined ||
      value.maxLocalScoreFrameIndex === null
        ? null
        : boundedNumber(
            value.maxLocalScoreFrameIndex,
            "Frame mit maximalem lokalem Score",
            0,
            1_000
          ),
  };
}

function medicationTestResult(value: unknown): MedicationIntakeTestResult | null {
  if (value === undefined || value === null) return null;
  if (
    !isObject(value) ||
    (value.schemaVersion !== 1 && value.schemaVersion !== 2)
  ) {
    throw new RecordingStorageError("Medikamententest ist ungültig.", 400);
  }
  if (
    typeof value.status !== "string" ||
    !medicationTestStatuses.has(value.status as MedicationTestStatus)
  ) {
    throw new RecordingStorageError("Medikamententest ist ungültig.", 400);
  }

  let aiUsage: MedicationIntakeTestResult["aiUsage"] = null;
  if (value.aiUsage !== undefined && value.aiUsage !== null) {
    if (
      !isObject(value.aiUsage) ||
      typeof value.aiUsage.model !== "string" ||
      !value.aiUsage.model.trim()
    ) {
      throw new RecordingStorageError("Tokenverbrauch ist ungültig.", 400);
    }
    aiUsage = {
      model: value.aiUsage.model.trim().slice(0, 160),
      totalTokens: boundedNumber(
        value.aiUsage.totalTokens,
        "Tokenverbrauch",
        0,
        10_000_000
      ),
      totalUsd: boundedNumber(
        value.aiUsage.totalUsd,
        "Kostenschätzung",
        0,
        1_000
      ),
    };
  }

  const schemaVersion = value.schemaVersion as 1 | 2;
  const summary = requiredText(
    value.summary,
    "Testergebnis",
    MAX_TEST_SUMMARY_CHARACTERS
  );
  const failureStage =
    value.failureStage === undefined || value.failureStage === null
      ? null
      : typeof value.failureStage === "string" &&
        medicationTestFailureStages.has(
          value.failureStage as MedicationTestFailureStage
        )
      ? (value.failureStage as MedicationTestFailureStage)
      : undefined;
  if (failureStage === undefined) {
    throw new RecordingStorageError("Fehlerstufe ist ungültig.", 400);
  }
  const verification = isObject(value.verification)
    ? {
        organizerRecognized: value.verification.organizerRecognized === true,
        extractionObserved: value.verification.extractionObserved === true,
        mouthContactObserved:
          value.verification.mouthContactObserved === true,
        sameHandContinuity: boundedNumber(
          value.verification.sameHandContinuity,
          "Handkontinuität",
          0,
          100
        ),
        discardObserved: value.verification.discardObserved === true,
        stationaryFaceTouch:
          value.verification.stationaryFaceTouch === true,
        contradictoryEvidence: stringList(
          value.verification.contradictoryEvidence ?? [],
          "Widersprüchliche Testbelege",
          5,
          300
        ),
      }
    : null;

  return {
    schemaVersion,
    testedAt: isoDate(value.testedAt, "Testzeit"),
    sourceDurationMs: boundedNumber(
      value.sourceDurationMs,
      "Testvideodauer",
      0,
      60_000
    ),
    processingDurationMs:
      value.processingDurationMs === undefined
        ? null
        : optionalNumber(
            value.processingDurationMs,
            "Verarbeitungsdauer",
            0,
            60 * 60 * 1000
          ),
    capturedFrames: boundedNumber(value.capturedFrames, "Testframes", 0, 1_000),
    yoloAnalyzedFrames: boundedNumber(
      value.yoloAnalyzedFrames,
      "YOLO-Testframes",
      0,
      1_000
    ),
    selectedFrameIndices: frameIndexList(value.selectedFrameIndices),
    deepAiVerificationAttempts:
      value.deepAiVerificationAttempts === undefined
        ? value.aiUsage
          ? 1
          : 0
        : boundedNumber(
            value.deepAiVerificationAttempts,
            "DeepAI-Verifikationen",
            0,
            3
          ),
    localConfidence: optionalProbability(
      value.localConfidence,
      "Lokale Testkonfidenz"
    ),
    status: value.status as MedicationTestStatus,
    aiConfidence: optionalProbability(value.aiConfidence, "AI-Testkonfidenz"),
    conclusion:
      schemaVersion === 2
        ? requiredText(
            value.conclusion,
            "Testschlussfolgerung",
            MAX_TEST_SUMMARY_CHARACTERS,
            summary
          )
        : summary,
    summary,
    failureStage,
    failureReason:
      value.failureReason === undefined || value.failureReason === null
        ? null
        : optionalText(value.failureReason, MAX_TEST_SUMMARY_CHARACTERS) || null,
    warnings:
      schemaVersion === 2
        ? stringList(
            value.warnings ?? [],
            "Testwarnungen",
            12,
            MAX_TEST_WARNING_CHARACTERS
          )
        : [],
    evidence: stringList(value.evidence, "Testbelege", 5, 300),
    alternatives: stringList(value.alternatives, "Testalternativen", 3, 300),
    verification,
    diagnostics: diagnosticsSummary(value.diagnostics),
    aiUsage,
  };
}

function diagnosticImage(value: unknown, frameIndex: number): Buffer {
  if (typeof value !== "string") {
    throw new RecordingStorageError(
      `Diagnoseframe ${frameIndex + 1} ist ungültig.`,
      400
    );
  }
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) {
    throw new RecordingStorageError(
      `Diagnoseframe ${frameIndex + 1} ist kein JPEG.`,
      400
    );
  }
  const image = Buffer.from(match[1], "base64");
  if (
    !image.length ||
    image.length > MAX_DIAGNOSTIC_FRAME_BYTES ||
    image[0] !== 0xff ||
    image[1] !== 0xd8 ||
    image[2] !== 0xff
  ) {
    throw new RecordingStorageError(
      `Diagnoseframe ${frameIndex + 1} ist ungültig oder zu groß.`,
      400
    );
  }
  return image;
}

function parseDiagnosticsUpload(value: unknown): MedicationTestDiagnosticsUpload {
  if (!isObject(value)) {
    throw new RecordingStorageError("Testdiagnostik fehlt.", 400);
  }
  if (
    !Array.isArray(value.logs) ||
    value.logs.length > MAX_DIAGNOSTIC_LOG_ENTRIES ||
    !Array.isArray(value.frames) ||
    value.frames.length > MAX_DIAGNOSTIC_FRAMES
  ) {
    throw new RecordingStorageError("Testdiagnostik ist ungültig.", 400);
  }

  const logLevels = new Set(["info", "success", "warning", "error"]);
  const logs = value.logs.map((entry, index): MedicationTestDiagnosticLog => {
    if (
      !isObject(entry) ||
      typeof entry.level !== "string" ||
      !logLevels.has(entry.level)
    ) {
      throw new RecordingStorageError(
        `Diagnoseprotokoll ${index + 1} ist ungültig.`,
        400
      );
    }
    return {
      timestamp: isoDate(entry.timestamp, "Diagnosezeit"),
      level: entry.level as MedicationTestDiagnosticLog["level"],
      stage: requiredText(entry.stage, "Diagnosestufe", 100),
      message: requiredText(entry.message, "Diagnosemeldung", 1_000),
      ...(entry.details === undefined
        ? {}
        : { details: primitiveRecord(entry.details, "Diagnosedetails") }),
    };
  });

  const seenFrameIndices = new Set<number>();
  const frames = value.frames.map((entry, index) => {
    if (!isObject(entry)) {
      throw new RecordingStorageError(
        `Diagnoseframe ${index + 1} ist ungültig.`,
        400
      );
    }
    const frameIndex = boundedNumber(
      entry.frameIndex,
      "Diagnoseframe-Index",
      0,
      1_000
    );
    if (!Number.isSafeInteger(frameIndex) || seenFrameIndices.has(frameIndex)) {
      throw new RecordingStorageError(
        "Diagnoseframe-Indizes sind ungültig.",
        400
      );
    }
    seenFrameIndices.add(frameIndex);
    if (typeof entry.selectedForEvidence !== "boolean") {
      throw new RecordingStorageError(
        `Diagnoseframe ${frameIndex + 1} ist ungültig.`,
        400
      );
    }
    if (!Array.isArray(entry.evidence) || entry.evidence.length > 6) {
      throw new RecordingStorageError(
        `Evidenzdaten für Frame ${frameIndex + 1} sind ungültig.`,
        400
      );
    }
    const evidence = entry.evidence.map((evidenceEntry) => {
      if (!isObject(evidenceEntry)) {
        throw new RecordingStorageError("Frame-Evidenz ist ungültig.", 400);
      }
      return {
        label: requiredText(evidenceEntry.label, "Evidenzlabel", 300),
        ...(evidenceEntry.details === undefined
          ? {}
          : {
              details: primitiveRecord(
                evidenceEntry.details,
                "Evidenzdetails"
              ),
            }),
      };
    });
    let yolo: Record<string, unknown> | null = null;
    if (entry.yolo !== undefined && entry.yolo !== null) {
      if (!isObject(entry.yolo)) {
        throw new RecordingStorageError("YOLO-Diagnosedaten sind ungültig.", 400);
      }
      if (JSON.stringify(entry.yolo).length > 512 * 1024) {
        throw new RecordingStorageError("Ein YOLO-Frame ist zu groß.", 413);
      }
      yolo = entry.yolo;
    }
    return {
      frameIndex,
      capturedAt: isoDate(entry.capturedAt, "Framezeit"),
      offsetMs: boundedNumber(entry.offsetMs, "Frameposition", 0, 60_000),
      image: diagnosticImage(entry.image, frameIndex),
      yolo,
      score:
        entry.score === undefined || entry.score === null
          ? null
          : primitiveRecord(entry.score, "Lokaler Framescore"),
      selectedForEvidence: entry.selectedForEvidence,
      evidence,
    };
  });

  return {
    algorithm: primitiveRecord(value.algorithm, "Algorithmuskonfiguration"),
    logs,
    frames: frames.sort((left, right) => left.frameIndex - right.frameIndex),
  };
}

function isoDate(value: unknown, field: string): string {
  if (typeof value !== "string") {
    throw new RecordingStorageError(`${field} ist ungültig.`, 400);
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new RecordingStorageError(`${field} ist ungültig.`, 400);
  }
  return date.toISOString();
}

function boundedNumber(
  value: unknown,
  field: string,
  minimum: number,
  maximum: number
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new RecordingStorageError(`${field} ist ungültig.`, 400);
  }
  if (value < minimum || value > maximum) {
    throw new RecordingStorageError(
      `${field} liegt außerhalb des Bereichs.`,
      400
    );
  }
  return value;
}

function optionalNumber(
  value: unknown,
  field: string,
  minimum: number,
  maximum: number
): number | null {
  if (value === undefined || value === null) return null;
  return boundedNumber(value, field, minimum, maximum);
}

function normalizedExpectationText(title: string, markdown: string): string {
  return `${title}\n${markdown}`
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[`*_#>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function explicitExpectedPercentage(
  text: string,
  scenario: "medication" | "fall"
): number | null {
  const prefix =
    scenario === "medication"
      ? "(?:medikament(?:en)?(?:einnahme)?|medikation|einnahme|intake|medication)"
      : "(?:sturz|sturzerkennung|umfallen|fall)";
  const match = new RegExp(`${prefix}\\s*[:=]?\\s*(\\d{1,3})\\s*%`).exec(
    text
  );
  if (!match) return null;
  return Math.max(0, Math.min(100, Number(match[1])));
}

function inferredExpectedProbabilities(title: string, markdown: string) {
  const text = normalizedExpectationText(title, markdown);
  const uncertainty =
    /(?:verdeckt|nicht sichtbar|unklar|unsicher|schwer erkennbar|occluded|uncertain)/.test(
      text
    );
  const medicationExplicit = explicitExpectedPercentage(text, "medication");
  const fallExplicit = explicitExpectedPercentage(text, "fall");
  const medicationNegative = [
    /expected\s*:\s*(?:no[_ -]?intake|not[_ -]?detected|negative|false)/,
    /(?:keine?|ohne)\s+(?:medikamenten?einnahme|medikation|einnahme|intake)/,
    /(?:medikamenten?einnahme|medikation|einnahme|intake)\s+(?:wird\s+|wurde\s+|ist\s+)?(?:nicht|kein|false|negativ)/,
    /no[_ -]?(?:medication|intake)/,
  ].some((pattern) => pattern.test(text));
  const medicationPositive =
    /(?:erfolgreiche?\s+einnahme|medikamenten?einnahme|medikationseinnahme|medication intake|expected\s*:\s*(?:intake|confirmed|positive|true))/.test(
      text
    );
  const fallNegative = [
    /expected\s*:\s*(?:no[_ -]?fall|not[_ -]?detected|negative|false)/,
    /(?:kein|keine|ohne)\s+(?:sturz|umfallen|fall)/,
    /(?:sturz|umfallen|fall)\s+(?:wird\s+|wurde\s+|ist\s+)?(?:nicht|kein|false|negativ)/,
    /not[_ -]?(?:fallen|fall|detected)/,
  ].some((pattern) => pattern.test(text));
  const fallPositive =
    /(?:sturz|sturzen|umfallen|hingefallen|fall detected|expected\s*:\s*(?:fall|confirmed|positive|true))/.test(
      text
    );

  return {
    medication:
      medicationExplicit ??
      (medicationNegative
        ? 0
        : medicationPositive
        ? uncertainty
          ? 65
          : 90
        : 0),
    fall:
      fallExplicit ??
      (fallNegative ? 0 : fallPositive ? (uncertainty ? 65 : 90) : 0),
  };
}

function parseMetadata(value: unknown): Metadata {
  if (!isObject(value)) {
    throw new RecordingStorageError("Metadaten sind ungültig.", 400);
  }
  const createdAt = isoDate(value.createdAt, "createdAt");
  const name = requiredText(value.name, "name", 120, `Testvideo ${createdAt}`);
  const expectedDetection = optionalText(
    value.expectedDetection,
    MAX_EXPECTED_DETECTION_CHARACTERS
  );
  const inferred = inferredExpectedProbabilities(name, expectedDetection);
  return {
    name,
    notes: optionalText(value.notes, 1000),
    expectedDetection,
    expectedMedicationProbability:
      value.expectedMedicationProbability === undefined
        ? inferred.medication
        : boundedNumber(
            value.expectedMedicationProbability,
            "Erwartete Medikamenteneinnahme",
            0,
            100
          ),
    expectedFallProbability:
      value.expectedFallProbability === undefined
        ? inferred.fall
        : boundedNumber(value.expectedFallProbability, "Erwarteter Sturz", 0, 100),
    createdAt,
    startedAt: isoDate(value.startedAt, "startedAt"),
    durationMs: boundedNumber(
      value.durationMs,
      "durationMs",
      0,
      MAX_DURATION_MS
    ),
    mimeType: requiredText(value.mimeType, "mimeType", 160),
    width: optionalNumber(value.width, "width", 1, 7680),
    height: optionalNumber(value.height, "height", 1, 4320),
    frameRate: optionalNumber(value.frameRate, "frameRate", 0.1, 240),
    cameraLabel:
      value.cameraLabel === null || value.cameraLabel === undefined
        ? null
        : optionalText(value.cameraLabel, 200) || null,
    screenshotWidth: boundedNumber(
      value.screenshotWidth,
      "screenshotWidth",
      1,
      7680
    ),
    screenshotHeight: boundedNumber(
      value.screenshotHeight,
      "screenshotHeight",
      1,
      4320
    ),
  };
}

function safeSlug(value: string): string {
  return (
    value
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "testvideo"
  );
}

function videoFormat(contentType: string): {
  extension: "webm" | "mp4" | "ogv";
  mimeType: string;
} {
  const mimeType = contentType.toLowerCase().split(";", 1)[0].trim();
  if (mimeType === "video/webm") return { extension: "webm", mimeType };
  if (mimeType === "video/mp4") return { extension: "mp4", mimeType };
  if (mimeType === "video/ogg") return { extension: "ogv", mimeType };
  throw new RecordingStorageError(
    "Nur WebM-, MP4- oder Ogg-Videos werden unterstützt.",
    415
  );
}

function screenshotFormat(file: FilePart): {
  extension: "jpg" | "png";
  mimeType: "image/jpeg" | "image/png";
} {
  const mimeType = file.contentType.toLowerCase().split(";", 1)[0].trim();
  const header = file.header;
  const jpeg =
    header.length >= 3 &&
    header[0] === 0xff &&
    header[1] === 0xd8 &&
    header[2] === 0xff;
  const png =
    header.length >= 8 &&
    header
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (mimeType === "image/jpeg" && jpeg) {
    return { extension: "jpg", mimeType };
  }
  if (mimeType === "image/png" && png) {
    return { extension: "png", mimeType };
  }
  throw new RecordingStorageError(
    "Der Screenshot muss eine gültige JPEG- oder PNG-Datei sein.",
    415
  );
}

function withUrls(recording: TestRecording): TestRecording {
  const lastMedicationTest = recording.lastMedicationTest?.diagnostics
    ? {
        ...recording.lastMedicationTest,
        diagnostics: {
          ...recording.lastMedicationTest.diagnostics,
          diagnosticsUrl: `/api/test-recordings/${encodeURIComponent(
            recording.id
          )}/medication-test/diagnostics`,
        },
      }
    : recording.lastMedicationTest;
  return {
    ...recording,
    lastMedicationTest,
    videoUrl: `/api/test-recordings/${encodeURIComponent(recording.id)}`,
    screenshotUrl: recording.screenshotFileName
      ? `/api/test-recordings/${encodeURIComponent(recording.id)}/screenshot`
      : null,
    annotationUrl: recording.annotationFileName
      ? `/api/test-recordings/${encodeURIComponent(recording.id)}/annotation`
      : null,
  };
}

function annotationPath(recording: TestRecording): string {
  const name = recording.annotationFileName;
  if (
    !name ||
    path.basename(name) !== name ||
    name !== expectedAnnotationFileName(recording)
  ) {
    throw new RecordingStorageError("Ungültiger Markdownpfad.");
  }
  return path.join(directory(), name);
}

function medicationTestStatusLabel(status: MedicationTestStatus): string {
  const labels: Record<MedicationTestStatus, string> = {
    confirmed: "Confirmed",
    probable: "Probable",
    uncertain: "Uncertain",
    not_detected: "Not detected",
    failed: "Failed",
  };
  return labels[status];
}

function markdownText(recording: TestRecording): string {
  const yaml = (value: unknown) => JSON.stringify(value);
  const title = recording.name.replace(/\s+/g, " ").trim();
  const expected = recording.expectedDetection.trim() || "_Not specified._";
  const notes = recording.notes.trim() || "_None._";
  const test = recording.lastMedicationTest;
  return [
    "---",
    "schemaVersion: 1",
    `recordingId: ${yaml(recording.id)}`,
    `videoFile: ${yaml(recording.fileName)}`,
    `screenshotFile: ${yaml(recording.screenshotFileName)}`,
    `title: ${yaml(title)}`,
    `expectedDetection: ${yaml(recording.expectedDetection)}`,
    `expectedMedicationProbability: ${recording.expectedMedicationProbability}`,
    `expectedFallProbability: ${recording.expectedFallProbability}`,
    `lastMedicationTest: ${yaml(test)}`,
    `createdAt: ${yaml(recording.createdAt)}`,
    `startedAt: ${yaml(recording.startedAt)}`,
    `durationMs: ${recording.durationMs}`,
    `mimeType: ${yaml(recording.mimeType)}`,
    "---",
    "",
    `# ${title}`,
    "",
    "## Expected detection",
    "",
    `- Medication intake: ${recording.expectedMedicationProbability} %`,
    `- Fall: ${recording.expectedFallProbability} %`,
    "",
    expected,
    "",
    ...(test
      ? [
          "## Last medication-intake replay",
          "",
          `- Tested: ${test.testedAt}`,
          `- Source duration: ${test.sourceDurationMs} ms`,
          `- Processing duration: ${
            test.processingDurationMs === null
              ? "not available"
              : `${test.processingDurationMs} ms`
          }`,
          `- Frames: ${test.capturedFrames} captured; ${test.yoloAnalyzedFrames} processed by YOLO`,
          `- Selected frames: ${
            test.selectedFrameIndices.length
              ? test.selectedFrameIndices.join(", ")
              : "none"
          }`,
          `- Local confidence: ${
            test.localConfidence === null
              ? "not available"
              : `${Math.round(test.localConfidence * 100)} %`
          }`,
          `- Result: ${medicationTestStatusLabel(test.status)}`,
          `- AI confidence: ${
            test.aiConfidence === null
              ? "not available"
              : `${Math.round(test.aiConfidence * 100)} %`
          }`,
          `- DeepAI verification passes: ${test.deepAiVerificationAttempts}`,
          `- Failure stage: ${test.failureStage || "none"}`,
          `- Failure reason: ${test.failureReason || "none"}`,
          test.diagnostics
            ? `- Diagnostics: ${test.diagnostics.storedFrames} stored YOLO frames; ${test.diagnostics.failedYoloBatches}/${test.diagnostics.yoloBatches} failed batches; max local score ${
                test.diagnostics.maxLocalScore === null
                  ? "not available"
                  : `${test.diagnostics.maxLocalScore.toFixed(1)} / 100 at frame #${
                      (test.diagnostics.maxLocalScoreFrameIndex ?? -1) + 1
                    }`
              }`
            : "- Diagnostics: not stored",
          test.aiUsage
            ? `- Usage: ${test.aiUsage.totalTokens} tokens, estimated $${test.aiUsage.totalUsd.toFixed(6)} (${test.aiUsage.model})`
            : "- Usage: no remote verification",
          "",
          "### Outcome",
          "",
          test.conclusion,
          "",
          "### Technical summary",
          "",
          test.summary,
          "",
          ...(test.warnings.length
            ? [
                "### Warnings",
                "",
                ...test.warnings.map((item) => `- ${item}`),
                "",
              ]
            : []),
          ...(test.evidence.length
            ? ["### Evidence", "", ...test.evidence.map((item) => `- ${item}`), ""]
            : []),
          ...(test.alternatives.length
            ? [
                "### Alternatives",
                "",
                ...test.alternatives.map((item) => `- ${item}`),
                "",
              ]
            : []),
        ]
      : []),
    "## Notes",
    "",
    notes,
    "",
    "## Recording",
    "",
    `- Video: \`${recording.fileName}\``,
    recording.screenshotFileName
      ? `- Screenshot: \`${recording.screenshotFileName}\``
      : "- Screenshot: none",
    `- Created: ${recording.createdAt}`,
    `- Duration: ${recording.durationMs} ms`,
    `- Resolution: ${recording.width ?? "unknown"} × ${
      recording.height ?? "unknown"
    }`,
    `- Frame rate: ${recording.frameRate ?? "unknown"}`,
    `- Camera: ${recording.cameraLabel || "unknown"}`,
    "",
  ].join("\n");
}

function videoPath(recording: TestRecording): string {
  if (
    path.basename(recording.fileName) !== recording.fileName ||
    !VIDEO_FILE_PATTERN.test(recording.fileName)
  ) {
    throw new RecordingStorageError("Ungültiger Aufnahmepfad.");
  }
  return path.join(directory(), recording.fileName);
}

function screenshotPath(recording: TestRecording): string {
  const name = recording.screenshotFileName;
  if (!name || path.basename(name) !== name) {
    throw new RecordingStorageError("Ungültiger Screenshotpfad.");
  }
  const match = SCREENSHOT_FILE_PATTERN.exec(name);
  if (!match || match[1].toLowerCase() !== recording.id.toLowerCase()) {
    throw new RecordingStorageError("Ungültiger Screenshotpfad.");
  }
  return path.join(directory(), name);
}

async function remove(filePath: string | undefined): Promise<void> {
  if (!filePath) return;
  try {
    await unlink(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

function multipartBoundary(request: Request): string {
  const contentType = request.get("content-type") || "";
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
  const boundary = (match?.[1] || match?.[2] || "").trim();
  if (!/^[-_'()+,./:=?A-Za-z0-9]{1,200}$/.test(boundary)) {
    throw new RecordingStorageError("Multipart-Upload ist ungültig.", 400);
  }
  return boundary;
}

function parsePartHeaders(headerText: string): {
  name: string;
  contentType: string;
} {
  const headers = new Map<string, string>();
  for (const line of headerText.split("\r\n")) {
    const separator = line.indexOf(":");
    if (separator <= 0) continue;
    headers.set(
      line.slice(0, separator).trim().toLowerCase(),
      line.slice(separator + 1).trim()
    );
  }
  const disposition = headers.get("content-disposition") || "";
  const name = /(?:^|;)\s*name="([^"]+)"/i.exec(disposition)?.[1] || "";
  return {
    name,
    contentType: headers.get("content-type") || "",
  };
}

async function createPartSink(
  headerText: string,
  temporaryPaths: { video: string; screenshot: string },
  seen: Set<string>
): Promise<PartSink> {
  const headers = parsePartHeaders(headerText);
  if (!["video", "screenshot", "metadata"].includes(headers.name)) {
    return { kind: "discard" };
  }
  if (seen.has(headers.name)) {
    throw new RecordingStorageError("Multipart-Upload ist ungültig.", 400);
  }
  seen.add(headers.name);

  if (headers.name === "metadata") {
    return { kind: "metadata", chunks: [], size: 0 };
  }
  const name = headers.name as "video" | "screenshot";
  const stream = createWriteStream(temporaryPaths[name], {
    flags: "wx",
    mode: 0o600,
  });
  const sink: Extract<PartSink, { kind: "file" }> = {
    kind: "file",
    name,
    path: temporaryPaths[name],
    contentType: headers.contentType,
    stream,
    size: 0,
    header: Buffer.alloc(0),
  };
  stream.on("error", (error) => {
    sink.error = error;
  });
  return sink;
}

async function writePart(sink: PartSink, chunk: Buffer): Promise<void> {
  if (!chunk.length || sink.kind === "discard") return;
  if (sink.kind === "metadata") {
    sink.size += chunk.length;
    if (sink.size > MAX_METADATA_BYTES) {
      throw new RecordingStorageError("Metadaten sind größer als 16 KB.", 413);
    }
    sink.chunks.push(chunk);
    return;
  }

  sink.size += chunk.length;
  const limit = sink.name === "video" ? MAX_VIDEO_BYTES : MAX_SCREENSHOT_BYTES;
  if (sink.size > limit) {
    throw new RecordingStorageError(
      sink.name === "video"
        ? "Das Video ist größer als 250 MB."
        : "Der Screenshot ist größer als 5 MB.",
      413
    );
  }
  if (sink.header.length < 12) {
    sink.header = Buffer.concat([sink.header, chunk.subarray(0, 12)]).subarray(
      0,
      12
    );
  }
  if (!sink.stream.write(chunk)) await once(sink.stream, "drain");
  if (sink.error) throw sink.error;
}

async function finishPart(sink: PartSink | null): Promise<void> {
  if (!sink || sink.kind !== "file") return;
  if (sink.error) throw sink.error;
  sink.stream.end();
  await once(sink.stream, "finish");
  if (sink.error) throw sink.error;
}

async function parseMultipart(request: Request): Promise<ParsedUpload> {
  const declaredLength = contentLength(request);
  if (declaredLength !== null && declaredLength > MAX_UPLOAD_BYTES) {
    throw new RecordingStorageError("Der Upload ist größer als 250 MB.", 413);
  }

  const boundary = multipartBoundary(request);
  await mkdir(directory(), { recursive: true, mode: 0o700 });
  const token = randomUUID();
  const temporaryPaths = {
    video: path.join(directory(), `${token}.video-uploading`),
    screenshot: path.join(directory(), `${token}.screenshot-uploading`),
  };
  const initialBoundary = Buffer.from(`--${boundary}\r\n`);
  const partBoundary = Buffer.from(`\r\n--${boundary}`);
  const seen = new Set<string>();
  const finishedParts = new Map<string, PartSink>();
  let current: PartSink | null = null;
  let buffer = Buffer.alloc(0);
  let state: "initial" | "headers" | "body" | "done" = "initial";
  let received = 0;

  try {
    for await (const rawChunk of request) {
      const chunk = Buffer.isBuffer(rawChunk)
        ? rawChunk
        : Buffer.from(rawChunk);
      received += chunk.length;
      if (received > MAX_UPLOAD_BYTES) {
        throw new RecordingStorageError(
          "Der Upload ist größer als 250 MB.",
          413
        );
      }
      buffer = Buffer.concat([buffer, chunk]);

      parseLoop: while (true) {
        if (state === "initial") {
          if (buffer.length < initialBoundary.length) break parseLoop;
          if (
            !buffer.subarray(0, initialBoundary.length).equals(initialBoundary)
          ) {
            throw new RecordingStorageError(
              "Multipart-Upload ist ungültig.",
              400
            );
          }
          buffer = buffer.subarray(initialBoundary.length);
          state = "headers";
        }

        if (state === "headers") {
          const end = buffer.indexOf("\r\n\r\n");
          if (end < 0) {
            if (buffer.length > 16 * 1024) {
              throw new RecordingStorageError(
                "Multipart-Upload ist ungültig.",
                400
              );
            }
            break parseLoop;
          }
          current = await createPartSink(
            buffer.subarray(0, end).toString("utf8"),
            temporaryPaths,
            seen
          );
          buffer = buffer.subarray(end + 4);
          state = "body";
        }

        if (state === "body") {
          const boundaryIndex = buffer.indexOf(partBoundary);
          if (boundaryIndex < 0) {
            const flushLength = Math.max(
              0,
              buffer.length - (partBoundary.length + 2)
            );
            if (flushLength > 0) {
              await writePart(current!, buffer.subarray(0, flushLength));
              buffer = buffer.subarray(flushLength);
            }
            break parseLoop;
          }

          if (boundaryIndex > 0) {
            await writePart(current!, buffer.subarray(0, boundaryIndex));
            buffer = buffer.subarray(boundaryIndex);
          }
          if (buffer.length < partBoundary.length + 2) break parseLoop;

          const completedPart = current!;
          await finishPart(completedPart);
          const completedName =
            completedPart.kind === "file"
              ? completedPart.name
              : completedPart.kind === "metadata"
              ? "metadata"
              : "";
          if (completedName) finishedParts.set(completedName, completedPart);
          current = null;
          buffer = buffer.subarray(partBoundary.length);
          const trailer = buffer.subarray(0, 2).toString("ascii");
          if (trailer === "--") {
            buffer = buffer.subarray(2);
            state = "done";
            break parseLoop;
          }
          if (trailer !== "\r\n") {
            throw new RecordingStorageError(
              "Multipart-Upload ist ungültig.",
              400
            );
          }
          buffer = buffer.subarray(2);
          state = "headers";
        }

        if (state === "done") break parseLoop;
      }
    }

    if (state !== "done") {
      throw new RecordingStorageError("Multipart-Upload ist ungültig.", 400);
    }
    const video = finishedParts.get("video");
    const screenshot = finishedParts.get("screenshot");
    const metadata = finishedParts.get("metadata");
    if (
      video?.kind !== "file" ||
      screenshot?.kind !== "file" ||
      metadata?.kind !== "metadata"
    ) {
      throw new RecordingStorageError(
        "Video, Screenshot und Metadaten werden benötigt.",
        400
      );
    }
    const metadataText = Buffer.concat(metadata.chunks, metadata.size).toString(
      "utf8"
    );
    if (metadataText.length > MAX_METADATA_CHARACTERS) {
      throw new RecordingStorageError("Metadaten sind größer als 16 KB.", 413);
    }
    return {
      video: {
        path: video.path,
        contentType: video.contentType,
        size: video.size,
        header: video.header,
      },
      screenshot: {
        path: screenshot.path,
        contentType: screenshot.contentType,
        size: screenshot.size,
        header: screenshot.header,
      },
      metadataText,
    };
  } catch (error) {
    if (current?.kind === "file") current.stream.destroy();
    await Promise.allSettled([
      remove(temporaryPaths.video),
      remove(temporaryPaths.screenshot),
    ]);
    throw error;
  }
}

export async function saveRecordingUpload(
  request: Request
): Promise<TestRecording> {
  const upload = await parseMultipart(request);
  let metadataValue: unknown;
  try {
    metadataValue = JSON.parse(upload.metadataText);
  } catch {
    await Promise.allSettled([
      remove(upload.video.path),
      remove(upload.screenshot.path),
    ]);
    throw new RecordingStorageError("Metadaten sind kein gültiges JSON.", 400);
  }

  try {
    if (upload.video.size <= 0) {
      throw new RecordingStorageError("Das Video ist leer.", 400);
    }
    if (upload.screenshot.size <= 0) {
      throw new RecordingStorageError("Der Screenshot ist leer.", 400);
    }
    const metadata = parseMetadata(metadataValue);
    const video = videoFormat(upload.video.contentType || metadata.mimeType);
    const screenshot = screenshotFormat(upload.screenshot);
    const id = randomUUID();
    const timestamp = metadata.createdAt
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}Z$/, "Z");
    const fileName = `${safeSlug(metadata.name)}-${timestamp}-${id.slice(
      0,
      8
    )}.${video.extension}`;
    const screenshotFileName = `${id}.${screenshot.extension}`;
    const recording: TestRecording = {
      schemaVersion: 4,
      id,
      ...metadata,
      fileName,
      mimeType: video.mimeType,
      sizeBytes: upload.video.size,
      screenshotFileName,
      screenshotMimeType: screenshot.mimeType,
      screenshotSizeBytes: upload.screenshot.size,
      annotationFileName: `${fileName}.md`,
      lastMedicationTest: null,
    };
    const finalVideoPath = videoPath(recording);
    const finalScreenshotPath = screenshotPath(recording);
    const finalMetadataPath = metadataPath(id);
    const finalAnnotationPath = annotationPath(recording);
    const temporaryMetadataPath = path.join(
      directory(),
      `${id}.json-uploading`
    );
    const temporaryAnnotationPath = path.join(
      directory(),
      `${id}.md-uploading`
    );
    try {
      await writeFile(
        temporaryMetadataPath,
        `${JSON.stringify(recording, null, 2)}\n`,
        { flag: "wx", mode: 0o600 }
      );
      await writeFile(temporaryAnnotationPath, markdownText(recording), {
        flag: "wx",
        mode: 0o600,
      });
      await rename(upload.video.path, finalVideoPath);
      await rename(upload.screenshot.path, finalScreenshotPath);
      await rename(temporaryAnnotationPath, finalAnnotationPath);
      await rename(temporaryMetadataPath, finalMetadataPath);
    } catch (error) {
      await Promise.allSettled([
        remove(upload.video.path),
        remove(upload.screenshot.path),
        remove(temporaryMetadataPath),
        remove(temporaryAnnotationPath),
        remove(finalVideoPath),
        remove(finalScreenshotPath),
        remove(finalAnnotationPath),
        remove(finalMetadataPath),
      ]);
      throw error;
    }
    return withUrls(recording);
  } catch (error) {
    await Promise.allSettled([
      remove(upload.video.path),
      remove(upload.screenshot.path),
    ]);
    throw error;
  }
}

function validateStored(value: unknown, expectedId?: string): TestRecording {
  if (!isObject(value)) {
    throw new RecordingStorageError("Aufnahmemetadaten sind beschädigt.");
  }
  const id = typeof value.id === "string" ? value.id : "";
  if (!RECORDING_ID_PATTERN.test(id) || (expectedId && expectedId !== id)) {
    throw new RecordingStorageError("Aufnahme-ID ist ungültig.");
  }
  if (
    (value.schemaVersion !== 1 &&
      value.schemaVersion !== 2 &&
      value.schemaVersion !== 3 &&
      value.schemaVersion !== 4) ||
    typeof value.name !== "string" ||
    typeof value.fileName !== "string" ||
    typeof value.mimeType !== "string" ||
    typeof value.sizeBytes !== "number"
  ) {
    throw new RecordingStorageError("Aufnahmemetadaten sind beschädigt.");
  }
  if (
    (value.schemaVersion === 3 || value.schemaVersion === 4) &&
    (typeof value.expectedDetection !== "string" ||
      typeof value.annotationFileName !== "string")
  ) {
    throw new RecordingStorageError("Aufnahmemetadaten sind beschädigt.");
  }
  const recording = value as unknown as TestRecording;
  recording.expectedDetection ??= "";
  const inferredProbabilities = inferredExpectedProbabilities(
    recording.name,
    recording.expectedDetection
  );
  if (value.schemaVersion === 4) {
    recording.expectedMedicationProbability = boundedNumber(
      value.expectedMedicationProbability,
      "Erwartete Medikamenteneinnahme",
      0,
      100
    );
    recording.expectedFallProbability = boundedNumber(
      value.expectedFallProbability,
      "Erwarteter Sturz",
      0,
      100
    );
  } else {
    recording.expectedMedicationProbability = inferredProbabilities.medication;
    recording.expectedFallProbability = inferredProbabilities.fall;
  }
  recording.lastMedicationTest = medicationTestResult(
    (value as { lastMedicationTest?: unknown }).lastMedicationTest
  );
  recording.screenshotFileName ??= null;
  recording.screenshotMimeType ??= null;
  recording.screenshotSizeBytes ??= null;
  recording.screenshotWidth ??= null;
  recording.screenshotHeight ??= null;
  recording.annotationFileName ??= null;
  videoPath(recording);
  if (recording.screenshotFileName) screenshotPath(recording);
  // `annotationFileName` was added after recordings already existed.  Do not
  // reject an otherwise valid recording merely because an early development
  // build wrote a different sidecar name: ensureMarkdown() below replaces it
  // with the canonical `<video-file>.md` name without ever reading that value.
  // This also keeps the path validation in annotationPath() effective for all
  // actual filesystem access.
  return recording;
}

async function ensureMarkdown(
  recording: TestRecording
): Promise<TestRecording> {
  const expectedFileName = expectedAnnotationFileName(recording);
  const needsMetadataUpgrade =
    recording.schemaVersion !== 4 ||
    recording.annotationFileName !== expectedFileName;
  const upgraded: TestRecording = {
    ...recording,
    schemaVersion: 4,
    expectedDetection: recording.expectedDetection || "",
    annotationFileName: expectedFileName,
  };
  let markdownMissing = false;
  try {
    const markdownStats = await lstat(annotationPath(upgraded));
    markdownMissing = !markdownStats.isFile();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    markdownMissing = true;
  }
  if (markdownMissing || needsMetadataUpgrade) {
    await writeFile(annotationPath(upgraded), markdownText(upgraded), {
      mode: 0o600,
    });
  }
  if (needsMetadataUpgrade) {
    await writeFile(
      metadataPath(upgraded.id),
      `${JSON.stringify(upgraded, null, 2)}\n`,
      { mode: 0o600 }
    );
  }
  return upgraded;
}

export async function getRecording(id: string): Promise<TestRecording> {
  if (!RECORDING_ID_PATTERN.test(id)) {
    throw new RecordingStorageError("Aufnahme nicht gefunden.", 404);
  }
  try {
    const recording = validateStored(
      JSON.parse(await readFile(metadataPath(id), "utf8")),
      id
    );
    const videoStats = await lstat(videoPath(recording));
    if (!videoStats.isFile())
      throw new RecordingStorageError("Aufnahmedatei ist ungültig.");
    if (recording.screenshotFileName) {
      const screenshotStats = await lstat(screenshotPath(recording));
      if (!screenshotStats.isFile()) {
        throw new RecordingStorageError("Screenshotdatei ist ungültig.");
      }
    }
    return await ensureMarkdown(recording);
  } catch (error) {
    if (error instanceof RecordingStorageError) throw error;
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new RecordingStorageError("Aufnahme nicht gefunden.", 404);
    }
    throw error;
  }
}

export async function listRecordings(): Promise<TestRecording[]> {
  let entries;
  try {
    entries = await readdir(directory(), { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const recordings = await Promise.all(
    entries
      .filter(
        (entry) =>
          entry.isFile() &&
          entry.name.endsWith(".json") &&
          RECORDING_ID_PATTERN.test(entry.name.slice(0, -5))
      )
      .map(async (entry) => {
        try {
          return withUrls(await getRecording(entry.name.slice(0, -5)));
        } catch (error) {
          console.warn(`Ignoring invalid test recording: ${entry.name}`, error);
          return null;
        }
      })
  );
  return recordings
    .filter((item): item is TestRecording => item !== null)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

function expectedMedicationOutcome(
  probability: number
): MedicationEvaluationExpectation {
  return probability >= 50 ? "intake" : "no_intake";
}

function actualMedicationOutcome(
  test: MedicationIntakeTestResult | null
): MedicationEvaluationActual {
  if (!test) return "not_tested";
  if (test.status === "confirmed" || test.status === "probable") {
    return "intake";
  }
  if (test.status === "not_detected") return "no_intake";
  return "inconclusive";
}

function evaluationClassification(
  expected: MedicationEvaluationExpectation,
  actual: MedicationEvaluationActual
): MedicationEvaluationClassification {
  if (
    expected === "unlabeled" ||
    actual === "inconclusive" ||
    actual === "not_tested"
  ) {
    return "unscored";
  }
  if (expected === "intake") {
    return actual === "intake" ? "true_positive" : "false_negative";
  }
  return actual === "no_intake" ? "true_negative" : "false_positive";
}

function reportCase(recording: TestRecording): MedicationEvaluationCase {
  const test = recording.lastMedicationTest;
  const expected = expectedMedicationOutcome(
    recording.expectedMedicationProbability
  );
  const actual = actualMedicationOutcome(test);
  const classification = evaluationClassification(expected, actual);
  return {
    recordingId: recording.id,
    title: recording.name,
    expectedText: recording.expectedDetection,
    expectedMedicationProbability: recording.expectedMedicationProbability,
    expectedFallProbability: recording.expectedFallProbability,
    expected,
    actual,
    actualStatus: test?.status ?? null,
    classification,
    correct:
      classification === "unscored"
        ? null
        : classification === "true_positive" ||
          classification === "true_negative",
    testedAt: test?.testedAt ?? null,
    processingDurationMs: test?.processingDurationMs ?? null,
    capturedFrames: test?.capturedFrames ?? 0,
    yoloAnalyzedFrames: test?.yoloAnalyzedFrames ?? 0,
    selectedFrameIndices: test?.selectedFrameIndices ?? [],
    deepAiVerificationAttempts: test?.deepAiVerificationAttempts ?? 0,
    localConfidence: test?.localConfidence ?? null,
    aiConfidence: test?.aiConfidence ?? null,
    conclusion: test?.conclusion ?? "Noch nicht getestet.",
    summary: test?.summary ?? "Noch nicht getestet.",
    failureStage: test?.failureStage ?? null,
    failureReason: test?.failureReason ?? null,
    warnings: test?.warnings ?? [],
    evidence: test?.evidence ?? [],
    diagnostics: test?.diagnostics ?? null,
    totalTokens: test?.aiUsage?.totalTokens ?? 0,
    totalUsd: test?.aiUsage?.totalUsd ?? 0,
  };
}

function evaluationReportMarkdown(report: MedicationEvaluationReport): string {
  const percent = (value: number | null) =>
    value === null ? "n/a" : `${(value * 100).toFixed(1)} %`;
  const confidence = (value: number | null) =>
    value === null ? "n/a" : `${Math.round(value * 100)} %`;
  const duration = (value: number | null) =>
    value === null ? "n/a" : `${(value / 1000).toFixed(1)} s`;
  const tableText = (value: string) =>
    value.replace(/\|/g, "\\|").replace(/\s+/g, " ").trim() || "—";
  const expectedLabels: Record<MedicationEvaluationExpectation, string> = {
    intake: "Intake",
    no_intake: "No intake",
    unlabeled: "Unlabeled",
  };
  const actualLabels: Record<MedicationEvaluationActual, string> = {
    intake: "Intake",
    no_intake: "No intake",
    inconclusive: "Inconclusive",
    not_tested: "Not tested",
  };
  const classificationLabels: Record<
    MedicationEvaluationClassification,
    string
  > = {
    true_positive: "True positive",
    true_negative: "True negative",
    false_positive: "False positive",
    false_negative: "False negative",
    unscored: "Unscored",
  };

  return [
    "---",
    "schemaVersion: 1",
    'reportType: "medication-intake-test-video-evaluation"',
    `generatedAt: ${JSON.stringify(report.generatedAt)}`,
    `recordings: ${report.totals.recordings}`,
    `scored: ${report.totals.scored}`,
    `accuracy: ${JSON.stringify(report.totals.accuracy)}`,
    `totalTokens: ${report.totals.totalTokens}`,
    `totalUsd: ${report.totals.totalUsd}`,
    "---",
    "",
    "# Medication-intake test-video evaluation",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Summary",
    "",
    `- Recordings: ${report.totals.recordings}`,
    `- Labeled: ${report.totals.labeled}`,
    `- Tested: ${report.totals.tested}`,
    `- Scored: ${report.totals.scored}`,
    `- Correct: ${report.totals.correct}`,
    `- Accuracy: ${percent(report.totals.accuracy)}`,
    `- Inconclusive: ${report.totals.inconclusive}`,
    `- Not tested: ${report.totals.notTested}`,
    `- Unlabeled: ${report.totals.unlabeled}`,
    `- Processing time: ${duration(report.totals.totalProcessingDurationMs)}`,
    `- Average processing time: ${duration(report.totals.averageProcessingDurationMs)}`,
    `- Usage: ${report.totals.totalTokens} tokens; estimated $${report.totals.totalUsd.toFixed(6)}`,
    "",
    "## Confusion matrix",
    "",
    "| Expected / Actual | Intake | No intake |",
    "| --- | ---: | ---: |",
    `| Intake | ${report.totals.truePositive} TP | ${report.totals.falseNegative} FN |`,
    `| No intake | ${report.totals.falsePositive} FP | ${report.totals.trueNegative} TN |`,
    "",
    "## Test cases",
    "",
    "| Video | Expected medication | Expected fall | Actual | Classification | AI confidence | Time | Tokens | Cost |",
    "| --- | --- | ---: | --- | --- | ---: | ---: | ---: | ---: |",
    ...report.cases.map(
      (item) =>
        `| ${tableText(item.title)} | ${expectedLabels[item.expected]} (${item.expectedMedicationProbability} %) | ${item.expectedFallProbability} % | ${actualLabels[item.actual]} | ${classificationLabels[item.classification]} | ${confidence(item.aiConfidence)} | ${duration(item.processingDurationMs)} | ${item.totalTokens} | $${item.totalUsd.toFixed(6)} |`
    ),
    "",
    ...report.cases.flatMap((item) => [
      `### ${item.title.replace(/\s+/g, " ").trim()}`,
      "",
      `- Recording ID: \`${item.recordingId}\``,
      `- Expected medication intake: ${item.expectedMedicationProbability} % (${expectedLabels[item.expected]})`,
      `- Expected fall: ${item.expectedFallProbability} %`,
      `- Actual: ${actualLabels[item.actual]}${
        item.actualStatus ? ` (${medicationTestStatusLabel(item.actualStatus)})` : ""
      }`,
      `- Classification: ${classificationLabels[item.classification]}`,
      `- Local confidence: ${confidence(item.localConfidence)}`,
      `- AI confidence: ${confidence(item.aiConfidence)}`,
      `- Frames: ${item.capturedFrames} captured; ${item.yoloAnalyzedFrames} processed by YOLO`,
      `- Selected frames: ${
        item.selectedFrameIndices.length
          ? item.selectedFrameIndices.join(", ")
          : "none"
      }`,
      `- DeepAI passes: ${item.deepAiVerificationAttempts}`,
      `- Processing time: ${duration(item.processingDurationMs)}`,
      `- Failure stage: ${item.failureStage || "none"}`,
      `- Failure reason: ${item.failureReason || "none"}`,
      item.diagnostics
        ? `- Diagnostics: ${item.diagnostics.storedFrames} stored frames; ${item.diagnostics.personDetectedFrames} with a person; ${item.diagnostics.poseCandidateFrames} pose candidates; ${item.diagnostics.failedYoloBatches}/${item.diagnostics.yoloBatches} failed YOLO batches`
        : "- Diagnostics: not stored",
      `- Usage: ${item.totalTokens} tokens; estimated $${item.totalUsd.toFixed(6)}`,
      "",
      "Expected detection:",
      "",
      item.expectedText.trim() || "_Not specified._",
      "",
      "Outcome:",
      "",
      item.conclusion,
      "",
      "Technical summary:",
      "",
      item.summary,
      "",
      ...(item.warnings.length
        ? ["Warnings:", "", ...item.warnings.map((value) => `- ${value}`), ""]
        : []),
      ...(item.evidence.length
        ? ["Evidence:", "", ...item.evidence.map((value) => `- ${value}`), ""]
        : []),
    ]),
  ].join("\n");
}

export async function generateMedicationEvaluationReport(): Promise<MedicationEvaluationReport> {
  const recordings = await listRecordings();
  const cases = recordings.map(reportCase);
  const scoredCases = cases.filter((item) => item.correct !== null);
  const processingCases = cases.filter(
    (item) => item.processingDurationMs !== null
  );
  const totalProcessingDurationMs = processingCases.reduce(
    (total, item) => total + (item.processingDurationMs || 0),
    0
  );
  const totals: MedicationEvaluationReport["totals"] = {
    recordings: cases.length,
    labeled: cases.filter((item) => item.expected !== "unlabeled").length,
    tested: cases.filter((item) => item.testedAt !== null).length,
    scored: scoredCases.length,
    correct: scoredCases.filter((item) => item.correct === true).length,
    accuracy: scoredCases.length
      ? scoredCases.filter((item) => item.correct === true).length /
        scoredCases.length
      : null,
    truePositive: cases.filter(
      (item) => item.classification === "true_positive"
    ).length,
    trueNegative: cases.filter(
      (item) => item.classification === "true_negative"
    ).length,
    falsePositive: cases.filter(
      (item) => item.classification === "false_positive"
    ).length,
    falseNegative: cases.filter(
      (item) => item.classification === "false_negative"
    ).length,
    inconclusive: cases.filter((item) => item.actual === "inconclusive").length,
    notTested: cases.filter((item) => item.actual === "not_tested").length,
    unlabeled: cases.filter((item) => item.expected === "unlabeled").length,
    totalTokens: cases.reduce((total, item) => total + item.totalTokens, 0),
    totalUsd:
      Math.round(
        cases.reduce((total, item) => total + item.totalUsd, 0) * 1e12
      ) / 1e12,
    totalProcessingDurationMs,
    averageProcessingDurationMs: processingCases.length
      ? totalProcessingDurationMs / processingCases.length
      : null,
  };
  const report: MedicationEvaluationReport = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    reportFileName: MEDICATION_EVALUATION_REPORT_FILE,
    markdownUrl: "/api/test-recordings/evaluation-report/markdown",
    totals,
    cases,
  };
  await mkdir(directory(), { recursive: true });
  const token = randomUUID();
  const temporaryJsonPath = path.join(
    directory(),
    `${MEDICATION_EVALUATION_REPORT_JSON_FILE}.${token}.updating`
  );
  const temporaryMarkdownPath = path.join(
    directory(),
    `${MEDICATION_EVALUATION_REPORT_FILE}.${token}.updating`
  );
  try {
    await writeFile(
      temporaryJsonPath,
      `${JSON.stringify(report, null, 2)}\n`,
      { flag: "wx", mode: 0o600 }
    );
    await writeFile(temporaryMarkdownPath, evaluationReportMarkdown(report), {
      flag: "wx",
      mode: 0o600,
    });
    await rename(
      temporaryJsonPath,
      path.join(directory(), MEDICATION_EVALUATION_REPORT_JSON_FILE)
    );
    await rename(
      temporaryMarkdownPath,
      path.join(directory(), MEDICATION_EVALUATION_REPORT_FILE)
    );
    return report;
  } catch (error) {
    await Promise.allSettled([
      remove(temporaryJsonPath),
      remove(temporaryMarkdownPath),
    ]);
    throw error;
  }
}

export function medicationEvaluationReportMarkdownPath(): string {
  return path.join(directory(), MEDICATION_EVALUATION_REPORT_FILE);
}

export async function updateRecordingAnnotation(
  id: string,
  value: unknown
): Promise<TestRecording> {
  if (!isObject(value)) {
    throw new RecordingStorageError("Annotation ist ungültig.", 400);
  }
  const recording = await getRecording(id);
  const title = requiredText(value.title, "title", 120);
  const expectedDetection = optionalText(
    value.expectedDetection,
    MAX_EXPECTED_DETECTION_CHARACTERS
  );
  const inferredProbabilities = inferredExpectedProbabilities(
    title,
    expectedDetection
  );
  const updated: TestRecording = {
    ...recording,
    schemaVersion: 4,
    name: title,
    notes:
      value.notes === undefined
        ? recording.notes
        : optionalText(value.notes, 1_000),
    expectedDetection,
    expectedMedicationProbability:
      value.expectedMedicationProbability === undefined
        ? inferredProbabilities.medication
        : boundedNumber(
            value.expectedMedicationProbability,
            "Erwartete Medikamenteneinnahme",
            0,
            100
          ),
    expectedFallProbability:
      value.expectedFallProbability === undefined
        ? inferredProbabilities.fall
        : boundedNumber(value.expectedFallProbability, "Erwarteter Sturz", 0, 100),
    annotationFileName: expectedAnnotationFileName(recording),
  };
  delete updated.videoUrl;
  delete updated.screenshotUrl;
  delete updated.annotationUrl;

  const token = randomUUID();
  const temporaryMetadataPath = path.join(
    directory(),
    `${recording.id}.${token}.json-updating`
  );
  const temporaryAnnotationPath = path.join(
    directory(),
    `${recording.id}.${token}.md-updating`
  );
  try {
    await writeFile(
      temporaryMetadataPath,
      `${JSON.stringify(updated, null, 2)}\n`,
      { flag: "wx", mode: 0o600 }
    );
    await writeFile(temporaryAnnotationPath, markdownText(updated), {
      flag: "wx",
      mode: 0o600,
    });
    await rename(temporaryAnnotationPath, annotationPath(updated));
    await rename(temporaryMetadataPath, metadataPath(updated.id));
  } catch (error) {
    await Promise.allSettled([
      remove(temporaryMetadataPath),
      remove(temporaryAnnotationPath),
      writeFile(
        metadataPath(recording.id),
        `${JSON.stringify(recording, null, 2)}\n`,
        { mode: 0o600 }
      ),
      writeFile(annotationPath(recording), markdownText(recording), {
        mode: 0o600,
      }),
    ]);
    throw error;
  }
  return withUrls(updated);
}

export async function updateRecordingMedicationTest(
  id: string,
  value: unknown,
  diagnosticsValue?: unknown
): Promise<TestRecording> {
  const recording = await getRecording(id);
  const parsedTestResult = medicationTestResult(value);
  if (!parsedTestResult) {
    throw new RecordingStorageError("Medikamententest ist ungültig.", 400);
  }
  const previousDiagnostics = recording.lastMedicationTest?.diagnostics;
  let nextDiagnosticsDirectory: string | null = null;
  let nextDiagnostics: MedicationTestDiagnosticsSummary | null = null;

  if (diagnosticsValue !== undefined) {
    const upload = parseDiagnosticsUpload(diagnosticsValue);
    const diagnosticsId = randomUUID();
    const finalDirectory = diagnosticsDirectoryPath(id, diagnosticsId);
    const temporaryDirectory = path.join(
      directory(),
      `${id}.${diagnosticsId}.medication-diagnostics-uploading`
    );
    try {
      await mkdir(temporaryDirectory, { recursive: false, mode: 0o700 });
      const storedFrames: MedicationTestDiagnosticFrame[] = [];
      for (const frame of upload.frames) {
        const imageFileName = `frame-${String(frame.frameIndex).padStart(
          4,
          "0"
        )}.jpg`;
        await writeFile(path.join(temporaryDirectory, imageFileName), frame.image, {
          flag: "wx",
          mode: 0o600,
        });
        storedFrames.push({
          frameIndex: frame.frameIndex,
          capturedAt: frame.capturedAt,
          offsetMs: frame.offsetMs,
          imageFileName,
          yolo: frame.yolo,
          score: frame.score,
          selectedForEvidence: frame.selectedForEvidence,
          evidence: frame.evidence,
        });
      }
      const storedDiagnostics: MedicationTestDiagnostics = {
        schemaVersion: 1,
        recordingId: id,
        testedAt: parsedTestResult.testedAt,
        algorithm: upload.algorithm,
        logs: upload.logs,
        frames: storedFrames,
      };
      await writeFile(
        path.join(temporaryDirectory, "diagnostics.json"),
        `${JSON.stringify(storedDiagnostics, null, 2)}\n`,
        { flag: "wx", mode: 0o600 }
      );
      await rename(temporaryDirectory, finalDirectory);
      nextDiagnosticsDirectory = finalDirectory;

      const yoloBatchLogs = upload.logs.filter(
        (entry) =>
          entry.stage === "YOLO" &&
          /YOLO-Batch \d+/.test(entry.message) &&
          (entry.level === "success" || entry.level === "error")
      );
      const personDetectedFrames = upload.frames.filter((frame) => {
        const detections = frame.yolo?.detections;
        return (
          Array.isArray(detections) &&
          detections.some(
            (detection) =>
              isObject(detection) && detection.class_name === "person"
          )
        );
      }).length;
      const scoredFrames = upload.frames.filter(
        (frame) => typeof frame.score?.score === "number"
      );
      const bestFrame = scoredFrames.reduce<
        (typeof scoredFrames)[number] | null
      >(
        (best, frame) =>
          !best || Number(frame.score?.score) > Number(best.score?.score)
            ? frame
            : best,
        null
      );
      nextDiagnostics = {
        diagnosticsId,
        storedFrames: upload.frames.length,
        yoloBatches: yoloBatchLogs.length,
        failedYoloBatches: yoloBatchLogs.filter(
          (entry) => entry.level === "error"
        ).length,
        personDetectedFrames,
        poseCandidateFrames: upload.frames.filter(
          (frame) => typeof frame.score?.handDistance === "number"
        ).length,
        maxLocalScore:
          typeof bestFrame?.score?.score === "number"
            ? bestFrame.score.score
            : null,
        maxLocalScoreFrameIndex: bestFrame?.frameIndex ?? null,
      };
    } catch (error) {
      await rm(temporaryDirectory, { recursive: true, force: true });
      await rm(finalDirectory, { recursive: true, force: true });
      throw error;
    }
  }

  const lastMedicationTest: MedicationIntakeTestResult = {
    ...parsedTestResult,
    schemaVersion: 2,
    diagnostics: nextDiagnostics,
  };
  const updated: TestRecording = {
    ...recording,
    schemaVersion: 4,
    annotationFileName: expectedAnnotationFileName(recording),
    lastMedicationTest,
  };
  delete updated.videoUrl;
  delete updated.screenshotUrl;
  delete updated.annotationUrl;

  const token = randomUUID();
  const temporaryMetadataPath = path.join(
    directory(),
    `${recording.id}.${token}.json-updating`
  );
  const temporaryAnnotationPath = path.join(
    directory(),
    `${recording.id}.${token}.md-updating`
  );
  try {
    await writeFile(
      temporaryMetadataPath,
      `${JSON.stringify(updated, null, 2)}\n`,
      { flag: "wx", mode: 0o600 }
    );
    await writeFile(temporaryAnnotationPath, markdownText(updated), {
      flag: "wx",
      mode: 0o600,
    });
    await rename(temporaryAnnotationPath, annotationPath(updated));
    await rename(temporaryMetadataPath, metadataPath(updated.id));
  } catch (error) {
    await Promise.allSettled([
      remove(temporaryMetadataPath),
      remove(temporaryAnnotationPath),
      ...(nextDiagnosticsDirectory
        ? [rm(nextDiagnosticsDirectory, { recursive: true, force: true })]
        : []),
      writeFile(
        metadataPath(recording.id),
        `${JSON.stringify(recording, null, 2)}\n`,
        { mode: 0o600 }
      ),
      writeFile(annotationPath(recording), markdownText(recording), {
        mode: 0o600,
      }),
    ]);
    throw error;
  }

  if (
    previousDiagnostics &&
    previousDiagnostics.diagnosticsId !== nextDiagnostics?.diagnosticsId
  ) {
    try {
      await rm(
        diagnosticsDirectoryPath(id, previousDiagnostics.diagnosticsId),
        { recursive: true, force: true }
      );
    } catch (error) {
      console.warn("Could not remove previous medication diagnostics", error);
    }
  }

  return withUrls(updated);
}

export async function getRecordingMedicationTestDiagnostics(
  id: string
): Promise<MedicationTestDiagnostics> {
  const recording = await getRecording(id);
  const diagnostics = recording.lastMedicationTest?.diagnostics;
  if (!diagnostics) {
    throw new RecordingStorageError("Testdiagnostik nicht gefunden.", 404);
  }
  let value: unknown;
  try {
    value = JSON.parse(
      await readFile(
        diagnosticsJsonPath(recording.id, diagnostics.diagnosticsId),
        "utf8"
      )
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new RecordingStorageError("Testdiagnostik nicht gefunden.", 404);
    }
    throw error;
  }
  if (
    !isObject(value) ||
    value.schemaVersion !== 1 ||
    value.recordingId !== recording.id ||
    !Array.isArray(value.frames)
  ) {
    throw new RecordingStorageError("Testdiagnostik ist beschädigt.");
  }
  const stored = value as unknown as MedicationTestDiagnostics;
  return {
    ...stored,
    frames: stored.frames.map((frame) => ({
      ...frame,
      imageUrl: `/api/test-recordings/${encodeURIComponent(
        recording.id
      )}/medication-test/frames/${frame.frameIndex}`,
    })),
  };
}

export async function recordingMedicationDiagnosticFramePath(
  id: string,
  frameIndexValue: string
): Promise<string> {
  const frameIndex = Number(frameIndexValue);
  if (!Number.isSafeInteger(frameIndex) || frameIndex < 0 || frameIndex > 1_000) {
    throw new RecordingStorageError("Diagnoseframe nicht gefunden.", 404);
  }
  const recording = await getRecording(id);
  const diagnostics = recording.lastMedicationTest?.diagnostics;
  if (!diagnostics) {
    throw new RecordingStorageError("Diagnoseframe nicht gefunden.", 404);
  }
  const stored = await getRecordingMedicationTestDiagnostics(id);
  const frame = stored.frames.find((entry) => entry.frameIndex === frameIndex);
  const expectedFileName = `frame-${String(frameIndex).padStart(4, "0")}.jpg`;
  if (
    !frame ||
    frame.imageFileName !== expectedFileName ||
    path.basename(frame.imageFileName) !== frame.imageFileName
  ) {
    throw new RecordingStorageError("Diagnoseframe nicht gefunden.", 404);
  }
  return path.join(
    diagnosticsDirectoryPath(recording.id, diagnostics.diagnosticsId),
    expectedFileName
  );
}

export function recordingVideoPath(recording: TestRecording): string {
  return videoPath(recording);
}

export function recordingScreenshotPath(recording: TestRecording): string {
  if (!recording.screenshotFileName) {
    throw new RecordingStorageError("Screenshot nicht gefunden.", 404);
  }
  return screenshotPath(recording);
}

export function recordingAnnotationPath(recording: TestRecording): string {
  if (!recording.annotationFileName) {
    throw new RecordingStorageError("Markdown-Annotation nicht gefunden.", 404);
  }
  return annotationPath(recording);
}

export async function recordingFileSize(filePath: string): Promise<number> {
  return (await stat(filePath)).size;
}

export function recordingReadStream(
  filePath: string,
  range?: { start: number; end: number }
) {
  return createReadStream(filePath, range);
}

export async function deleteRecording(id: string): Promise<void> {
  const recording = await getRecording(id);
  const results = await Promise.allSettled([
    remove(videoPath(recording)),
    ...(recording.screenshotFileName
      ? [remove(screenshotPath(recording))]
      : []),
    ...(recording.annotationFileName
      ? [remove(annotationPath(recording))]
      : []),
    ...(recording.lastMedicationTest?.diagnostics
      ? [
          rm(
            diagnosticsDirectoryPath(
              recording.id,
              recording.lastMedicationTest.diagnostics.diagnosticsId
            ),
            { recursive: true, force: true }
          ),
        ]
      : []),
  ]);
  const failure = results.find(
    (result): result is PromiseRejectedResult => result.status === "rejected"
  );
  if (failure) throw failure.reason;
  await remove(metadataPath(id));
}
