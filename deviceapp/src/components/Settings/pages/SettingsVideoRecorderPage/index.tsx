import { AppIcon, DeviceShortcuts } from "@/components/DeviceUI";
import {
  Anchor,
  Button,
  DataTable,
  NativeInput,
  NativeSelect,
  NativeTextArea,
  Pressable,
} from "@/components/DeviceUI";
import { pairedDeviceHeaders } from "@/lib/devicePairing";
import { getCameraUserMedia } from "@/lib/cameraActivity";
import {
  IconCamera,
  IconCircleFilled,
  IconDeviceFloppy,
  IconDownload,
  IconFileText,
  IconPencil,
  IconPhoto,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPower,
  IconTrash,
  IconVideo,
  IconX,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  deleteTestVideoRecording,
  generateTestVideoEvaluationReport,
  loadTestVideoMedicationDiagnostics,
  listTestVideoRecordings,
  testAnnotationDownloadUrl,
  testScreenshotDownloadUrl,
  testVideoDownloadUrl,
  testVideoEvaluationReportDownloadUrl,
  testVideoMedicationDiagnosticsDownloadUrl,
  uploadTestVideoRecording,
  updateTestVideoRecordingAnnotation,
  updateTestVideoRecordingMedicationTest,
} from "@/lib/testRecordingApi";
import {
  DETECTION_FLOWS,
  createDetectionRun,
  deepAiEvidenceLimitForAttempt,
  MAX_DEEPAI_VERIFICATION_ATTEMPTS,
  normalizedProbability,
  statusForVerification,
  verificationReviewReason,
  type DetectionRun,
} from "@/lib/backgroundDetection";
import type {
  MedicationEvaluationReport,
  MedicationIntakeTestResult,
  MedicationTestDiagnosticFrameScore,
  MedicationTestDiagnostics,
  MedicationTestDiagnosticsUpload,
  MedicationTestFailureStage,
  TestVideoRecording,
} from "@/lib/testRecordingTypes";
import {
  cropFromImage,
  loadImage,
} from "@/components/AiScanner/VideoScanner/cropImage";
import DetectionLiveLog, {
  type DetectionDiagnosticFrame,
  type DetectionLogEntry,
  type DetectionLogLevel,
} from "@/components/AiScanner/VideoScanner/DetectionLiveLog";
import { type SelectedEvidenceFrame } from "@/components/AiScanner/VideoScanner/evidenceFrameSelector";
import {
  expandMedicationEvidenceSelection,
  resolveMedicationEvidenceFrame,
  selectMedicationEvidenceFrames,
} from "@/components/AiScanner/VideoScanner/medicationEvidenceFrames";
import {
  compareIntakeFrameScoring,
  selectLikelyIntakeFrames,
  type IntakeFrameScore,
} from "@/components/AiScanner/VideoScanner/videoScan.intakeFrames";
import { CONF_THRESH } from "@/components/AiScanner/VideoScanner/videoScan.shared";
import SettingsPagePanel from "../SettingsPagePanel";
import MedicationTestDiagnosticsPanel from "./MedicationTestDiagnosticsPanel";
import styles from "./page.module.scss";

const MAX_RECORDING_DURATION_MS = 5 * 60 * 1000;
const MAX_DETECTION_LOG_ENTRIES = 120;
const MEDICATION_REPLAY_FRAME_INTERVAL_MS =
  DETECTION_FLOWS.medicationIntake.sampleIntervalMs;
const MEDICATION_REPLAY_MAX_DURATION_MS =
  DETECTION_FLOWS.medicationIntake.observationMs;
const MEDICATION_YOLO_FRAME_STRIDE =
  DETECTION_FLOWS.medicationIntake.yoloFrameStride;
const MIME_TYPE_PREFERENCES = [
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
  "video/mp4;codecs=avc1.42E01E",
  "video/mp4",
];

type StatusMessage = {
  kind: "info" | "success" | "error";
  text: string;
};

type CapturedScreenshot = {
  blob: Blob;
  width: number;
  height: number;
};

type LibraryView = "videos" | "screenshots";
type DiagnosticFrameFilter = "relevant" | "errors" | "all";

const RECORDING_PRESETS = [
  {
    label: "Einnahme",
    title: "Medikament wurde eingenommen",
    expectedDetection:
      "**Expected: intake**\n\nDie Person führt das Medikament sichtbar zum Mund und nimmt es ein.",
    medication: 100,
    fall: 0,
  },
  {
    label: "Keine Einnahme",
    title: "Medikament wurde nicht eingenommen",
    expectedDetection:
      "**Expected: no_intake**\n\nEs findet keine vollständige Medikamenteneinnahme statt.",
    medication: 0,
    fall: 0,
  },
  {
    label: "Unklare Einnahme",
    title: "Medikamenteneinnahme ist verdeckt",
    expectedDetection:
      "**Expected: intake (uncertain)**\n\nDie Einnahme findet statt, ist aber teilweise verdeckt oder schwer sichtbar.",
    medication: 65,
    fall: 0,
  },
  {
    label: "Sturz",
    title: "Sturz im Kamerabild",
    expectedDetection:
      "**Sturz bestätigt**\n\nDie Person fällt und bleibt anschließend am Boden liegen.",
    medication: 0,
    fall: 100,
  },
] as const;

type RecordingSession = {
  name: string;
  notes: string;
  expectedDetection: string;
  expectedMedicationProbability: number;
  expectedFallProbability: number;
  createdAt: string;
  startedAt: string;
  startedAtPerformance: number;
  cameraLabel: string | null;
  width: number | null;
  height: number | null;
  frameRate: number | null;
  failureMessage: string | null;
  initialScreenshotPromise: Promise<CapturedScreenshot>;
  screenshotPromise: Promise<CapturedScreenshot>;
};

type ReplayFrame = {
  image: string;
  capturedAt: string;
  frameIndex: number;
};

type YoloFrameResult = {
  detections?: any[];
  error?: string;
};

type DeepAiResult = Record<string, unknown> & {
  probability?: number;
  evidence?: string[];
  alternatives?: string[];
  aiUsage?: {
    model?: string;
    totalTokens?: number;
    cost?: { totalUsd?: number };
  };
};

function combinedReplayResult(
  first: DeepAiResult,
  second: DeepAiResult,
): DeepAiResult {
  const firstUsage = first.aiUsage;
  const secondUsage = second.aiUsage;
  if (
    typeof firstUsage?.totalTokens !== "number" ||
    typeof firstUsage.cost?.totalUsd !== "number" ||
    typeof secondUsage?.totalTokens !== "number" ||
    typeof secondUsage.cost?.totalUsd !== "number"
  ) {
    return second;
  }

  return {
    ...second,
    aiUsage: {
      ...secondUsage,
      totalTokens: firstUsage.totalTokens + secondUsage.totalTokens,
      cost: {
        ...secondUsage.cost,
        totalUsd: firstUsage.cost.totalUsd + secondUsage.cost.totalUsd,
      },
    },
  };
}

type VideoReplayMetadata = {
  sourceDurationMs: number;
  width: number;
  height: number;
};

function errorMessage(error: unknown) {
  return error instanceof Error && error.message.trim()
    ? error.message
    : "Unbekannter Fehler";
}

function stringValues(value: unknown, maximum = 5): string[] {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === "string")
        .slice(0, maximum)
    : [];
}

function explanationFromResult(result: DeepAiResult) {
  const reason = typeof result.reason === "string" ? result.reason.trim() : "";
  const answer = typeof result.answer === "string" ? result.answer.trim() : "";
  return reason || answer || "Keine Zusammenfassung verfügbar.";
}

function conclusionFromResult(result: DeepAiResult) {
  const answer = typeof result.answer === "string" ? result.answer.trim() : "";
  const reason = typeof result.reason === "string" ? result.reason.trim() : "";
  return answer || reason || "Keine Schlussfolgerung verfügbar.";
}

function persistedFrameScore(
  score: IntakeFrameScore | undefined,
): MedicationTestDiagnosticFrameScore | null {
  if (!score) return null;
  return {
    score: score.score,
    spatialScore: score.spatialScore,
    temporalScore: score.temporalScore,
    approachScore: score.approachScore,
    retreatScore: score.retreatScore,
    sequenceCompleteness: score.sequenceCompleteness,
    temporalContext: score.temporalContext,
    temporalPhase: score.temporalPhase,
    handDistance: score.handDistance,
    mouthConfidence: score.mouthConfidence,
    handConfidence: score.handConfidence,
    closeness: score.closeness,
    activeHand: score.activeHand,
    sameHandContinuity: score.sameHandContinuity,
    leftHandDistance: score.leftHandDistance,
    rightHandDistance: score.rightHandDistance,
    leftHandConfidence: score.leftHandConfidence,
    rightHandConfidence: score.rightHandConfidence,
    leftHandCloseness: score.leftHandCloseness,
    rightHandCloseness: score.rightHandCloseness,
    approachFrameIndex: score.approachFrameIndex,
    contactFrameIndex: score.contactFrameIndex,
    retreatFrameIndex: score.retreatFrameIndex,
    scoringMode: score.scoringMode,
    keypointSchema: score.keypointSchema,
    selected: score.selected,
  };
}

async function compressedDiagnosticImage(dataUrl: string) {
  const image = await loadImage(dataUrl);
  const maxEdge = 640;
  const scale = Math.min(1, maxEdge / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext("2d", { alpha: false });
  if (!context)
    throw new Error("Diagnoseframe konnte nicht komprimiert werden.");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.72);
}

function formatUsd(value: number) {
  return new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: value < 0.01 ? 4 : 2,
    maximumFractionDigits: value < 0.01 ? 6 : 2,
  }).format(value);
}

function medicationTestStatusLabel(
  status: MedicationIntakeTestResult["status"],
) {
  const labels: Record<MedicationIntakeTestResult["status"], string> = {
    confirmed: "Bestätigt",
    probable: "Wahrscheinlich",
    uncertain: "Unsicher",
    not_detected: "Nicht erkannt",
    failed: "Fehlgeschlagen",
  };
  return labels[status];
}

function medicationTestFailureStageLabel(
  stage: MedicationTestFailureStage | null,
) {
  if (!stage) return "Unbekannt";
  const labels: Record<MedicationTestFailureStage, string> = {
    video: "Video einlesen",
    yolo: "YOLO-Analyse",
    evidence: "Evidenzauswahl",
    verification: "AI-Verifikation",
    persistence: "Diagnose speichern",
  };
  return labels[stage];
}

function medicationTestConfidence(test: MedicationIntakeTestResult) {
  if (test.aiConfidence !== null) {
    return {
      percentage: Math.round(test.aiConfidence * 100),
      source: "DeepAI-Konfidenz",
    };
  }
  if (test.localConfidence !== null) {
    return {
      percentage: Math.round(test.localConfidence * 100),
      source: "Lokale YOLO-Konfidenz",
    };
  }
  return null;
}

function evaluationClassificationLabel(
  classification: MedicationEvaluationReport["cases"][number]["classification"],
) {
  const labels: Record<typeof classification, string> = {
    true_positive: "Richtig positiv",
    true_negative: "Richtig negativ",
    false_positive: "Falsch positiv",
    false_negative: "Falsch negativ",
    unscored: "Nicht bewertet",
  };
  return labels[classification];
}

function evaluationOutcomeLabel(
  outcome: MedicationEvaluationReport["cases"][number]["actual"],
) {
  const labels: Record<typeof outcome, string> = {
    intake: "Einnahme",
    no_intake: "Keine Einnahme",
    inconclusive: "Unklar",
    not_tested: "Nicht getestet",
  };
  return labels[outcome];
}

function evaluationExpectationLabel(
  expectation: MedicationEvaluationReport["cases"][number]["expected"],
) {
  const labels: Record<typeof expectation, string> = {
    intake: "Einnahme",
    no_intake: "Keine Einnahme",
    unlabeled: "Ohne Label",
  };
  return labels[expectation];
}

function formatEvaluationDuration(value: number | null) {
  return value === null ? "–" : formatDuration(value);
}

function clampExpectedProbability(value: number) {
  return Number.isFinite(value)
    ? Math.max(0, Math.min(100, Math.round(value)))
    : 0;
}

function inferExpectedProbabilities(title: string, markdown: string) {
  const text = `${title}\n${markdown}`
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[`*_#>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const uncertainty =
    /(?:verdeckt|nicht sichtbar|unklar|unsicher|schwer erkennbar|occluded|uncertain)/.test(
      text,
    );
  const explicitPercentage = (scenario: "medication" | "fall") => {
    const prefix =
      scenario === "medication"
        ? "(?:medikament(?:en)?(?:einnahme)?|medikation|einnahme|intake|medication)"
        : "(?:sturz|sturzerkennung|umfallen|fall)";
    const match = new RegExp(`${prefix}\\s*[:=]?\\s*(\\d{1,3})\\s*%`).exec(
      text,
    );
    return match ? clampExpectedProbability(Number(match[1])) : null;
  };
  const medicationNegative = [
    /expected\s*:\s*(?:no[_ -]?intake|not[_ -]?detected|negative|false)/,
    /(?:keine?|ohne)\s+(?:medikamenten?einnahme|medikation|einnahme|intake)/,
    /(?:medikamenten?einnahme|medikation|einnahme|intake)\s+(?:wird\s+|wurde\s+|ist\s+)?(?:nicht|kein|false|negativ)/,
    /no[_ -]?(?:medication|intake)/,
  ].some((pattern) => pattern.test(text));
  const medicationPositive =
    /(?:erfolgreiche?\s+einnahme|medikamenten?einnahme|medikationseinnahme|medication intake|expected\s*:\s*(?:intake|confirmed|positive|true))/.test(
      text,
    );
  const fallNegative = [
    /expected\s*:\s*(?:no[_ -]?fall|not[_ -]?detected|negative|false)/,
    /(?:kein|keine|ohne)\s+(?:sturz|umfallen|fall)/,
    /(?:sturz|umfallen|fall)\s+(?:wird\s+|wurde\s+|ist\s+)?(?:nicht|kein|false|negativ)/,
    /not[_ -]?(?:fallen|fall|detected)/,
  ].some((pattern) => pattern.test(text));
  const fallPositive =
    /(?:sturz|sturzen|umfallen|hingefallen|fall detected|expected\s*:\s*(?:fall|confirmed|positive|true))/.test(
      text,
    );

  return {
    medication:
      explicitPercentage("medication") ??
      (medicationNegative
        ? 0
        : medicationPositive
        ? uncertainty
          ? 65
          : 90
        : 0),
    fall:
      explicitPercentage("fall") ??
      (fallNegative ? 0 : fallPositive ? (uncertainty ? 65 : 90) : 0),
  };
}

async function replayVideoFrames(input: {
  videoUrl: string;
  fallbackDurationMs?: number;
  signal: AbortSignal;
  onFrame: (frame: ReplayFrame) => void;
}): Promise<VideoReplayMetadata> {
  const video = document.createElement("video");
  video.preload = "auto";
  video.muted = true;
  video.playsInline = true;
  video.setAttribute("aria-hidden", "true");
  video.style.cssText =
    "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;";
  document.body.appendChild(video);

  try {
    await new Promise<void>((resolve, reject) => {
      const ready = () => {
        cleanup();
        resolve();
      };
      const failed = () => {
        cleanup();
        reject(new Error("Das Testvideo konnte nicht gelesen werden."));
      };
      const aborted = () => {
        cleanup();
        reject(new DOMException("Test wurde abgebrochen.", "AbortError"));
      };
      const cleanup = () => {
        video.removeEventListener("loadedmetadata", ready);
        video.removeEventListener("error", failed);
        input.signal.removeEventListener("abort", aborted);
      };
      video.addEventListener("loadedmetadata", ready, { once: true });
      video.addEventListener("error", failed, { once: true });
      input.signal.addEventListener("abort", aborted, { once: true });
      video.src = input.videoUrl;
      video.load();
    });

    const browserDurationMs =
      Number.isFinite(video.duration) && video.duration > 0
        ? Math.round(video.duration * 1000)
        : null;
    const persistedDurationMs =
      typeof input.fallbackDurationMs === "number" &&
      Number.isFinite(input.fallbackDurationMs) &&
      input.fallbackDurationMs > 0
        ? Math.round(input.fallbackDurationMs)
        : null;
    const sourceDurationMs = Math.min(
      MEDICATION_REPLAY_MAX_DURATION_MS,
      browserDurationMs ?? persistedDurationMs ?? 0,
    );
    if (!Number.isFinite(sourceDurationMs) || sourceDurationMs <= 0) {
      throw new Error("Das Testvideo hat keine verwertbare Dauer.");
    }
    if (!video.videoWidth || !video.videoHeight) {
      throw new Error("Das Testvideo hat kein verwertbares Bild.");
    }

    const maxEdge = 1280;
    const scale = Math.min(
      1,
      maxEdge / Math.max(video.videoWidth, video.videoHeight),
    );
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context)
      throw new Error("Testframes konnten nicht vorbereitet werden.");

    await new Promise<void>((resolve, reject) => {
      let requestId: number | null = null;
      let finished = false;
      let nextSampleAtMs = 0;
      const startedAt = Date.now();
      const cleanup = () => {
        if (requestId !== null) cancelAnimationFrame(requestId);
        video.pause();
        video.removeEventListener("ended", finish);
        input.signal.removeEventListener("abort", abort);
      };
      const finish = () => {
        if (finished) return;
        finished = true;
        cleanup();
        resolve();
      };
      const abort = () => {
        if (finished) return;
        finished = true;
        cleanup();
        reject(new DOMException("Test wurde abgebrochen.", "AbortError"));
      };
      const fail = (error: unknown) => {
        if (finished) return;
        finished = true;
        cleanup();
        reject(error);
      };
      const sample = () => {
        if (finished) return;
        const elapsedMs = Math.min(
          sourceDurationMs,
          Math.max(0, Math.round(video.currentTime * 1000)),
        );
        if (elapsedMs >= nextSampleAtMs) {
          context.drawImage(video, 0, 0, width, height);
          input.onFrame({
            image: canvas.toDataURL("image/jpeg", 0.84),
            capturedAt: new Date(startedAt + elapsedMs).toISOString(),
            frameIndex: Math.floor(
              nextSampleAtMs / MEDICATION_REPLAY_FRAME_INTERVAL_MS,
            ),
          });
          nextSampleAtMs =
            (Math.floor(elapsedMs / MEDICATION_REPLAY_FRAME_INTERVAL_MS) + 1) *
            MEDICATION_REPLAY_FRAME_INTERVAL_MS;
        }
        if (elapsedMs >= sourceDurationMs - 10 || video.ended) {
          finish();
          return;
        }
        requestId = requestAnimationFrame(sample);
      };

      video.addEventListener("ended", finish, { once: true });
      input.signal.addEventListener("abort", abort, { once: true });
      void video.play().then(sample).catch(fail);
    });

    return { sourceDurationMs, width, height };
  } finally {
    video.removeAttribute("src");
    video.load();
    video.remove();
  }
}

function captureVideoFrame(video: HTMLVideoElement) {
  const sourceWidth = video.videoWidth;
  const sourceHeight = video.videoHeight;
  if (!sourceWidth || !sourceHeight || video.readyState < 2) {
    return Promise.reject(
      new Error("Für den Screenshot ist noch kein Kamerabild verfügbar."),
    );
  }

  const scale = Math.min(1, 1920 / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) {
    return Promise.reject(
      new Error("Screenshot konnte nicht erstellt werden."),
    );
  }

  context.drawImage(video, 0, 0, width, height);
  return new Promise<CapturedScreenshot>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Screenshot konnte nicht erstellt werden."));
          return;
        }
        resolve({ blob, width, height });
      },
      "image/jpeg",
      0.88,
    );
  });
}

function supportedMimeType() {
  if (typeof MediaRecorder === "undefined") return "";
  if (typeof MediaRecorder.isTypeSupported !== "function") return "";

  return (
    MIME_TYPE_PREFERENCES.find((mimeType) =>
      MediaRecorder.isTypeSupported(mimeType),
    ) ?? ""
  );
}

function formatDuration(durationMs: number) {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function formatBytes(sizeBytes: number) {
  if (sizeBytes <= 0) return "0 KB";

  if (sizeBytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(sizeBytes / 1024))} KB`;
  }

  return `${(sizeBytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("de-DE", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatCount(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function cameraErrorMessage(error: unknown) {
  if (!(error instanceof DOMException)) {
    return "Die Kamera konnte nicht gestartet werden.";
  }

  if (error.name === "NotAllowedError" || error.name === "SecurityError") {
    return "Der Kamerazugriff wurde abgelehnt. Bitte die Berechtigung im Browser erlauben.";
  }

  if (error.name === "NotFoundError") {
    return "Es wurde keine Kamera gefunden.";
  }

  if (error.name === "NotReadableError") {
    return "Die Kamera ist nicht verfügbar oder wird bereits von einer anderen Anwendung verwendet.";
  }

  if (error.name === "OverconstrainedError") {
    return "Die ausgewählte Kamera unterstützt die angeforderten Einstellungen nicht.";
  }

  return "Die Kamera konnte nicht gestartet werden.";
}

function storageErrorMessage(error: unknown) {
  return error instanceof Error && error.message.trim()
    ? error.message
    : "Die Aufnahme konnte nicht über die Entwicklungs-API gespeichert werden.";
}

export default function SettingsVideoRecorderPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const mountedRef = useRef(false);
  const activeSessionRef = useRef<RecordingSession | null>(null);
  const medicationReplayAbortRef = useRef<AbortController | null>(null);
  const medicationReplayLogBufferRef = useRef<DetectionLogEntry[]>([]);
  const evaluationModalCloseRef = useRef<HTMLButtonElement>(null);

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [recording, setRecording] = useState(false);
  const [saving, setSaving] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [expectedDetection, setExpectedDetection] = useState("");
  const [expectedMedicationProbability, setExpectedMedicationProbability] =
    useState(0);
  const [expectedFallProbability, setExpectedFallProbability] = useState(0);
  const [status, setStatus] = useState<StatusMessage | null>(null);
  const [recordings, setRecordings] = useState<TestVideoRecording[]>([]);
  const [recordingsLoading, setRecordingsLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [editingNotes, setEditingNotes] = useState("");
  const [editingExpectedDetection, setEditingExpectedDetection] = useState("");
  const [
    editingExpectedMedicationProbability,
    setEditingExpectedMedicationProbability,
  ] = useState(0);
  const [editingExpectedFallProbability, setEditingExpectedFallProbability] =
    useState(0);
  const [libraryView, setLibraryView] = useState<LibraryView>("videos");
  const [libraryQuery, setLibraryQuery] = useState("");
  const [medicationReplayRun, setMedicationReplayRun] =
    useState<DetectionRun | null>(null);
  const [medicationReplayLogs, setMedicationReplayLogs] = useState<
    DetectionLogEntry[]
  >([]);
  const [medicationReplayFrame, setMedicationReplayFrame] =
    useState<DetectionDiagnosticFrame | null>(null);
  const [medicationReplayEvidenceFrames, setMedicationReplayEvidenceFrames] =
    useState<DetectionDiagnosticFrame[]>([]);
  const [medicationReplayResult, setMedicationReplayResult] =
    useState<DeepAiResult | null>(null);
  const [medicationReplayRecordingId, setMedicationReplayRecordingId] =
    useState<string | null>(null);
  const [medicationReplayCapturedFrames, setMedicationReplayCapturedFrames] =
    useState(0);
  const [medicationReplayProcessing, setMedicationReplayProcessing] =
    useState(false);
  const [medicationReplayCapturing, setMedicationReplayCapturing] =
    useState(false);
  const [medicationReplaySidebarOpen, setMedicationReplaySidebarOpen] =
    useState(false);
  const [medicationReplayDimensions, setMedicationReplayDimensions] = useState({
    width: 1280,
    height: 720,
  });
  const [evaluationReport, setEvaluationReport] =
    useState<MedicationEvaluationReport | null>(null);
  const [evaluationRunning, setEvaluationRunning] = useState(false);
  const [evaluationDetailsRecordingId, setEvaluationDetailsRecordingId] =
    useState<string | null>(null);
  const [diagnosticsByRecordingId, setDiagnosticsByRecordingId] = useState<
    Record<string, MedicationTestDiagnostics>
  >({});
  const [diagnosticsLoadingId, setDiagnosticsLoadingId] = useState<
    string | null
  >(null);
  const [diagnosticsErrors, setDiagnosticsErrors] = useState<
    Record<string, string>
  >({});
  const [diagnosticFrameFilter, setDiagnosticFrameFilter] =
    useState<DiagnosticFrameFilter>("relevant");
  const [evaluationProgress, setEvaluationProgress] = useState<{
    current: number;
    total: number;
    title: string;
  } | null>(null);

  const totalRecordingSize = useMemo(
    () =>
      recordings.reduce(
        (total, item) =>
          total + item.sizeBytes + (item.screenshotSizeBytes ?? 0),
        0,
      ),
    [recordings],
  );
  const screenshotRecordings = useMemo(
    () => recordings.filter((item) => Boolean(item.screenshotUrl)),
    [recordings],
  );
  const evaluationCasesByRecordingId = useMemo(
    () =>
      new Map(
        (evaluationReport?.cases ?? []).map((item) => [item.recordingId, item]),
      ),
    [evaluationReport],
  );
  const visibleRecordings = useMemo(() => {
    const source =
      libraryView === "screenshots" ? screenshotRecordings : recordings;
    const query = libraryQuery.trim().toLocaleLowerCase("de-DE");
    if (!query) return source;
    return source.filter((item) =>
      [item.id, item.name, item.expectedDetection, item.notes]
        .join("\n")
        .toLocaleLowerCase("de-DE")
        .includes(query),
    );
  }, [libraryQuery, libraryView, recordings, screenshotRecordings]);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;

    try {
      const nextDevices = (
        await navigator.mediaDevices.enumerateDevices()
      ).filter((device) => device.kind === "videoinput");

      if (!mountedRef.current) return;
      setDevices(nextDevices);
      setSelectedDeviceId((currentId) => {
        if (nextDevices.some((device) => device.deviceId === currentId)) {
          return currentId;
        }

        return nextDevices[0]?.deviceId ?? "";
      });
    } catch {
      // Device enumeration is optional; getUserMedia still uses the default.
    }
  }, []);

  const applyRecordingPreset = (preset: (typeof RECORDING_PRESETS)[number]) => {
    setName(preset.title);
    setExpectedDetection(preset.expectedDetection);
    setExpectedMedicationProbability(preset.medication);
    setExpectedFallProbability(preset.fall);
    setStatus(null);
  };

  const resetRecordingForm = () => {
    setName("");
    setNotes("");
    setExpectedDetection("");
    setExpectedMedicationProbability(0);
    setExpectedFallProbability(0);
    setStatus(null);
  };

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const releaseCameraTracks = () => {
    const stream = streamRef.current;
    streamRef.current = null;
    stream?.getTracks().forEach((track) => track.stop());

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    mountedRef.current = true;

    const loadRecordings = async () => {
      try {
        const storedRecordings = await listTestVideoRecordings();
        if (mountedRef.current) setRecordings(storedRecordings);
        try {
          const report = await generateTestVideoEvaluationReport();
          if (mountedRef.current) setEvaluationReport(report);
        } catch {
          // The video library remains usable if only report generation fails.
        }
      } catch {
        if (mountedRef.current) {
          setStatus({
            kind: "error",
            text: "Die lokalen Testvideos konnten nicht von der Entwicklungs-API geladen werden.",
          });
        }
      } finally {
        if (mountedRef.current) setRecordingsLoading(false);
      }
    };

    const handleDeviceChange = () => {
      void refreshDevices();
    };

    void loadRecordings();
    void refreshDevices();
    navigator.mediaDevices?.addEventListener?.(
      "devicechange",
      handleDeviceChange,
    );

    return () => {
      mountedRef.current = false;
      clearTimer();
      medicationReplayAbortRef.current?.abort();
      medicationReplayAbortRef.current = null;

      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch {
          // The browser may already be finalizing the recorder.
        }
      }

      releaseCameraTracks();
      navigator.mediaDevices?.removeEventListener?.(
        "devicechange",
        handleDeviceChange,
      );
    };
  }, [refreshDevices]);

  useEffect(() => {
    if (!recording && !saving) return;

    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [recording, saving]);

  useEffect(() => {
    if (!evaluationDetailsRecordingId) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusFrame = window.requestAnimationFrame(() => {
      evaluationModalCloseRef.current?.focus();
    });
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.body.style.overflow = previousOverflow;
    };
  }, [evaluationDetailsRecordingId]);

  const stopCamera = () => {
    if (recording || saving) return;
    releaseCameraTracks();
    setCameraActive(false);
    setStatus({ kind: "info", text: "Kamera ausgeschaltet." });
  };

  const startCamera = async () => {
    setStatus(null);

    if (!window.isSecureContext) {
      setStatus({
        kind: "error",
        text: "Kamerazugriff ist nur über HTTPS oder localhost möglich.",
      });
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus({
        kind: "error",
        text: "Dieser Browser unterstützt keinen Kamerazugriff.",
      });
      return;
    }

    setCameraStarting(true);
    releaseCameraTracks();
    setCameraActive(false);

    try {
      const stream = await getCameraUserMedia({
        audio: false,
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
          ...(selectedDeviceId
            ? { deviceId: { exact: selectedDeviceId } }
            : {}),
        },
      });

      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      const videoTrack = stream.getVideoTracks()[0];
      videoTrack?.addEventListener(
        "ended",
        () => {
          if (streamRef.current !== stream || !mountedRef.current) return;
          const activeSession = activeSessionRef.current;
          if (activeSession && recorderRef.current?.state !== "inactive") {
            activeSession.failureMessage =
              "Die Kameraverbindung wurde während der Aufnahme unterbrochen.";
          }
          streamRef.current = null;
          if (videoRef.current) videoRef.current.srcObject = null;
          setCameraActive(false);
          setStatus({
            kind: "error",
            text: "Die Kameraverbindung wurde unterbrochen.",
          });
        },
        { once: true },
      );

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setCameraActive(true);
      setStatus({ kind: "success", text: "Kamera ist bereit." });
      await refreshDevices();
    } catch (error) {
      releaseCameraTracks();
      setCameraActive(false);
      setStatus({ kind: "error", text: cameraErrorMessage(error) });
    } finally {
      if (mountedRef.current) setCameraStarting(false);
    }
  };

  const finishRecording = () => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === "inactive") return;

    clearTimer();
    setRecording(false);
    setSaving(true);

    const session = activeSessionRef.current;
    const preview = videoRef.current;
    if (session && preview) {
      session.screenshotPromise = captureVideoFrame(preview).catch(
        () => session.initialScreenshotPromise,
      );
    }

    try {
      recorder.stop();
    } catch {
      activeSessionRef.current = null;
      recorderRef.current = null;
      chunksRef.current = [];
      setSaving(false);
      setStatus({
        kind: "error",
        text: "Die Aufnahme konnte nicht abgeschlossen werden.",
      });
    }
  };

  const finalizeRecording = async (
    recorder: MediaRecorder,
    session: RecordingSession,
  ) => {
    clearTimer();
    if (mountedRef.current) {
      setRecording(false);
      setSaving(true);
    }
    const durationMs = Math.max(
      0,
      Math.round(performance.now() - session.startedAtPerformance),
    );
    const chunks = chunksRef.current;
    chunksRef.current = [];
    const mimeType =
      recorder.mimeType ||
      chunks.find((chunk) => chunk.type)?.type ||
      "video/webm";
    const blob = new Blob(chunks, { type: mimeType });

    if (session.failureMessage) {
      if (mountedRef.current) {
        setSaving(false);
        setElapsedMs(durationMs);
        setStatus({
          kind: "error",
          text: `${session.failureMessage} Die unvollständige Aufnahme wurde nicht gespeichert.`,
        });
      }
      if (activeSessionRef.current === session) activeSessionRef.current = null;
      recorderRef.current = null;
      return;
    }

    if (blob.size === 0) {
      if (mountedRef.current) {
        setSaving(false);
        setElapsedMs(durationMs);
        setStatus({
          kind: "error",
          text: "Die Aufnahme enthält keine Videodaten und wurde nicht gespeichert.",
        });
      }
      if (activeSessionRef.current === session) activeSessionRef.current = null;
      recorderRef.current = null;
      return;
    }

    try {
      const screenshot = await session.screenshotPromise;
      if (!screenshot.blob.size) {
        throw new Error(
          "Der Screenshot ist leer. Video und Screenshot wurden nicht gespeichert.",
        );
      }

      const storedRecording = await uploadTestVideoRecording({
        name: session.name,
        notes: session.notes,
        expectedDetection: session.expectedDetection,
        expectedMedicationProbability: session.expectedMedicationProbability,
        expectedFallProbability: session.expectedFallProbability,
        createdAt: session.createdAt,
        startedAt: session.startedAt,
        durationMs,
        mimeType,
        width: session.width,
        height: session.height,
        frameRate: session.frameRate,
        cameraLabel: session.cameraLabel,
        blob,
        screenshotBlob: screenshot.blob,
        screenshotWidth: screenshot.width,
        screenshotHeight: screenshot.height,
      });

      if (mountedRef.current) {
        setRecordings((current) => [
          storedRecording,
          ...current.filter((item) => item.id !== storedRecording.id),
        ]);
        setName("");
        setNotes("");
        setExpectedDetection("");
        setExpectedMedicationProbability(0);
        setExpectedFallProbability(0);
        setStatus({
          kind: "success",
          text: `„${storedRecording.name}“ wurde mit Video, Screenshot und Markdown in der lokalen Testbibliothek gespeichert.`,
        });
        window.requestAnimationFrame(() => {
          document
            .getElementById(`recording-${storedRecording.id}`)
            ?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      }
    } catch (error) {
      if (mountedRef.current) {
        setStatus({ kind: "error", text: storageErrorMessage(error) });
      }
    } finally {
      if (activeSessionRef.current === session) activeSessionRef.current = null;
      recorderRef.current = null;
      if (mountedRef.current) {
        setSaving(false);
        setElapsedMs(durationMs);
      }
    }
  };

  const startRecording = () => {
    setStatus(null);

    const stream = streamRef.current;
    if (!stream || !cameraActive) {
      if (!stream) setCameraActive(false);
      setStatus({
        kind: "error",
        text: "Bitte zuerst die Kamera starten.",
      });
      return;
    }

    if (typeof MediaRecorder === "undefined") {
      setStatus({
        kind: "error",
        text: "Dieser Browser unterstützt keine Videoaufnahmen.",
      });
      return;
    }

    const videoTrack = stream.getVideoTracks()[0];
    const trackSettings = videoTrack?.getSettings();
    const preview = videoRef.current;
    if (!preview || !preview.videoWidth || !preview.videoHeight) {
      setStatus({
        kind: "error",
        text: "Das Kamerabild ist noch nicht bereit. Bitte kurz warten und erneut versuchen.",
      });
      return;
    }

    const initialScreenshotPromise = captureVideoFrame(preview);
    void initialScreenshotPromise.catch(() => undefined);
    const createdAt = new Date().toISOString();
    const session: RecordingSession = {
      name: name.trim() || `Testvideo ${formatDate(createdAt)}`,
      notes: notes.trim(),
      expectedDetection: expectedDetection.trim(),
      expectedMedicationProbability,
      expectedFallProbability,
      createdAt,
      startedAt: createdAt,
      startedAtPerformance: performance.now(),
      cameraLabel: videoTrack?.label || null,
      width: trackSettings?.width ?? null,
      height: trackSettings?.height ?? null,
      frameRate: trackSettings?.frameRate ?? null,
      failureMessage: null,
      initialScreenshotPromise,
      screenshotPromise: initialScreenshotPromise,
    };

    try {
      const mimeType = supportedMimeType();
      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined,
      );
      chunksRef.current = [];
      recorderRef.current = recorder;
      activeSessionRef.current = session;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        session.failureMessage =
          "Während der Videoaufnahme ist ein Fehler aufgetreten.";
        if (mountedRef.current) {
          setStatus({
            kind: "error",
            text: session.failureMessage,
          });
        }
      };
      recorder.onstop = () => {
        void finalizeRecording(recorder, session);
      };

      setElapsedMs(0);
      setRecording(true);
      recorder.start(1000);
      setStatus({ kind: "info", text: "Aufnahme läuft." });
      timerRef.current = window.setInterval(() => {
        const nextElapsed = Math.round(
          performance.now() - session.startedAtPerformance,
        );
        if (mountedRef.current) setElapsedMs(nextElapsed);

        if (nextElapsed >= MAX_RECORDING_DURATION_MS) {
          finishRecording();
        }
      }, 200);
    } catch {
      activeSessionRef.current = null;
      recorderRef.current = null;
      chunksRef.current = [];
      setRecording(false);
      setStatus({
        kind: "error",
        text: "Die Videoaufnahme konnte nicht gestartet werden.",
      });
    }
  };

  const downloadAsset = (url: string, fileName: string) => {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  const downloadRecording = (item: TestVideoRecording) => {
    downloadAsset(testVideoDownloadUrl(item), item.fileName);
  };

  const downloadScreenshot = (item: TestVideoRecording) => {
    const downloadUrl = testScreenshotDownloadUrl(item);
    if (!downloadUrl || !item.screenshotFileName) return;
    downloadAsset(downloadUrl, item.screenshotFileName);
  };

  const downloadAnnotation = (item: TestVideoRecording) => {
    const downloadUrl = testAnnotationDownloadUrl(item);
    if (!downloadUrl || !item.annotationFileName) return;
    downloadAsset(downloadUrl, item.annotationFileName);
  };

  const downloadEvaluationReport = () => {
    downloadAsset(
      testVideoEvaluationReportDownloadUrl(),
      evaluationReport?.reportFileName ||
        "medication-intake-evaluation-report.md",
    );
  };

  const loadMedicationDiagnostics = async (
    item: TestVideoRecording,
    force = false,
  ) => {
    if (
      (!force && diagnosticsByRecordingId[item.id]) ||
      diagnosticsLoadingId === item.id ||
      !item.lastMedicationTest?.diagnostics
    ) {
      return;
    }
    setDiagnosticsLoadingId(item.id);
    setDiagnosticsErrors((current) => ({ ...current, [item.id]: "" }));
    try {
      const diagnostics = await loadTestVideoMedicationDiagnostics(item);
      setDiagnosticsByRecordingId((current) => ({
        ...current,
        [item.id]: diagnostics,
      }));
    } catch (error) {
      setDiagnosticsErrors((current) => ({
        ...current,
        [item.id]: errorMessage(error),
      }));
    } finally {
      setDiagnosticsLoadingId((current) =>
        current === item.id ? null : current,
      );
    }
  };

  const downloadMedicationDiagnostics = (item: TestVideoRecording) => {
    const url = testVideoMedicationDiagnosticsDownloadUrl(item);
    if (!url) return;
    downloadAsset(url, `${item.id}-medication-diagnostics.json`);
  };

  const editRecording = (item: TestVideoRecording) => {
    setEditingId(item.id);
    setEditingTitle(item.name);
    setEditingNotes(item.notes);
    setEditingExpectedDetection(item.expectedDetection || "");
    setEditingExpectedMedicationProbability(item.expectedMedicationProbability);
    setEditingExpectedFallProbability(item.expectedFallProbability);
    setStatus(null);
    window.requestAnimationFrame(() => {
      document
        .getElementById(`recording-${item.id}`)
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditingTitle("");
    setEditingNotes("");
    setEditingExpectedDetection("");
    setEditingExpectedMedicationProbability(0);
    setEditingExpectedFallProbability(0);
  };

  const saveRecordingAnnotation = async (item: TestVideoRecording) => {
    const title = editingTitle.trim();
    if (!title) {
      setStatus({ kind: "error", text: "Bitte einen Titel eingeben." });
      return;
    }

    setUpdatingId(item.id);
    setStatus(null);
    try {
      const updated = await updateTestVideoRecordingAnnotation(item.id, {
        title,
        notes: editingNotes.trim(),
        expectedDetection: editingExpectedDetection.trim(),
        expectedMedicationProbability: editingExpectedMedicationProbability,
        expectedFallProbability: editingExpectedFallProbability,
      });
      setRecordings((current) =>
        current.map((recordingItem) =>
          recordingItem.id === updated.id ? updated : recordingItem,
        ),
      );
      try {
        setEvaluationReport(await generateTestVideoEvaluationReport());
      } catch {
        // Annotation saving remains successful if report refresh fails.
      }
      cancelEditing();
      setStatus({
        kind: "success",
        text: `Testvideo-Details wurden in ${updated.annotationFileName} gespeichert.`,
      });
    } catch (error) {
      setStatus({ kind: "error", text: storageErrorMessage(error) });
    } finally {
      setUpdatingId(null);
    }
  };

  const appendMedicationReplayLog = useCallback(
    (
      stage: string,
      message: string,
      level: DetectionLogLevel = "info",
      details?: DetectionLogEntry["details"],
    ) => {
      const timestamp = new Date().toISOString();
      const id = `${timestamp}-${Math.random().toString(36).slice(2)}`;
      const entry = { id, timestamp, level, stage, message, details };
      medicationReplayLogBufferRef.current = [
        ...medicationReplayLogBufferRef.current,
        entry,
      ].slice(-MAX_DETECTION_LOG_ENTRIES);
      setMedicationReplayLogs((currentEntries) =>
        [...currentEntries, entry].slice(-MAX_DETECTION_LOG_ENTRIES),
      );
    },
    [],
  );

  const runMedicationReplay = async (
    item: TestVideoRecording,
    options: { skipConfirmation?: boolean; deferReportRefresh?: boolean } = {},
  ): Promise<MedicationIntakeTestResult | null> => {
    if (medicationReplayProcessing) return null;
    if (
      !options.skipConfirmation &&
      !window.confirm(
        `„${item.name}“ mit der Medikamenten-Erkennung testen? Bis zu 60 Sekunden werden mit 15 FPS erfasst; YOLO verarbeitet jeden dritten Frame (5 FPS). Bei „Mehr Bilder benötigt“ werden zusätzliche Zwischenframes verwendet. Die ausgewählten Bilder werden kostenpflichtig an die serverseitige AI-Verifikation gesendet. YOLO-Frames, Rohdaten, Scores, Protokoll, Token und Kosten werden lokal gespeichert.`,
      )
    ) {
      return null;
    }

    const processingStartedAt = performance.now();
    const controller = new AbortController();
    medicationReplayAbortRef.current = controller;
    const run = createDetectionRun(
      DETECTION_FLOWS.medicationIntake,
      "test_recording",
    );
    const capturedFrames: ReplayFrame[] = [];
    const yoloAnalysis: YoloFrameResult[] = [];
    const yoloQueue: ReplayFrame[] = [];
    let yoloChain = Promise.resolve();
    let yoloBatchCount = 0;
    let failedYoloBatches = 0;
    let sourceDurationMs = 0;
    let sourceWidth = item.width || 1280;
    let sourceHeight = item.height || 720;
    let latestFrameScores: IntakeFrameScore[] = [];
    let latestEvidenceFrames: DetectionDiagnosticFrame[] = [];
    let currentFailureStage: MedicationTestFailureStage = "video";
    let persistenceStarted = false;
    let currentSelectedFrameIndices: number[] = [];
    let currentLocalConfidence: number | null = null;
    let legacyPeakScore: number | null = null;
    let handAwarePeakScore: number | null = null;
    let scoringPeakDelta: number | null = null;
    const diagnosticWarnings: string[] = [];
    const successfulYoloFrames = () =>
      yoloAnalysis.filter((frame) => frame && !frame.error).length;

    setMedicationReplayRun(run);
    setMedicationReplayRecordingId(item.id);
    medicationReplayLogBufferRef.current = [];
    setMedicationReplayLogs([]);
    setMedicationReplayFrame(null);
    setMedicationReplayEvidenceFrames([]);
    setMedicationReplayResult(null);
    setMedicationReplayCapturedFrames(0);
    setMedicationReplayProcessing(true);
    setMedicationReplayCapturing(true);
    setMedicationReplaySidebarOpen(true);
    setMedicationReplayDimensions({
      width: item.width || 1280,
      height: item.height || 720,
    });
    appendMedicationReplayLog(
      "Trigger",
      "Gespeichertes Testvideo als Medikamenten-Szenario gestartet.",
      "success",
      {
        recordingId: item.id,
        source: "test_recording",
        captureFps: 15,
        yoloFrameStride: MEDICATION_YOLO_FRAME_STRIDE,
        yoloFps: 5,
      },
    );

    const flushYoloBatch = () => {
      const batch = yoloQueue.splice(
        0,
        DETECTION_FLOWS.medicationIntake.yoloBatchSize,
      );
      if (!batch.length) return;
      const batchNumber = ++yoloBatchCount;
      yoloChain = yoloChain.then(async () => {
        try {
          const response = await fetch("/api/yolo", {
            method: "POST",
            headers: pairedDeviceHeaders({ "Content-Type": "application/json" }),
            body: JSON.stringify({
              detect: "yolo",
              images: batch.map((frame) => frame.image),
            }),
            signal: controller.signal,
          });
          if (!response.ok) {
            throw new Error(`YOLO lieferte HTTP ${response.status}.`);
          }
          const data = (await response.json()) as {
            analysis?: YoloFrameResult[];
          };
          batch.forEach((frame, index) => {
            yoloAnalysis[frame.frameIndex] = data.analysis?.[index] || {
              error: "YOLO returned no result for frame",
            };
          });

          const batchScores = selectLikelyIntakeFrames(data.analysis || [], 1, {
            sampleIntervalMs:
              MEDICATION_REPLAY_FRAME_INTERVAL_MS *
              MEDICATION_YOLO_FRAME_STRIDE,
          }).frameScores;
          const best = batchScores.reduce<(typeof batchScores)[number] | null>(
            (currentBest, score) =>
              !currentBest || score.score > currentBest.score
                ? score
                : currentBest,
            null,
          );
          if (best) {
            const frame = batch[best.frameIndex];
            if (frame) {
              setMedicationReplayFrame({
                image: frame.image,
                frameIndex: frame.frameIndex,
                capturedAt: frame.capturedAt,
                detections: data.analysis?.[best.frameIndex]?.detections || [],
                label: "Relevantester Testframe mit YOLO-Overlay",
                details: {
                  phase: "lokale YOLO-Analyse des Testvideos",
                  yoloBatch: batchNumber,
                  lokalerScore: `${best.score.toFixed(1)} / 100`,
                  räumlicherScore: `${best.spatialScore.toFixed(1)} / 100`,
                  zeitlicherScore: `${best.temporalScore.toFixed(1)} / 100`,
                  bewegungsphase: best.temporalPhase,
                  sequenzVollständigkeit: `${Math.round(
                    best.sequenceCompleteness * 100,
                  )} %`,
                  handKopfAbstand:
                    best.handDistance === null
                      ? "nicht verfügbar"
                      : `${best.handDistance.toFixed(1)} px`,
                  poseSchema: best.keypointSchema,
                },
              });
            }
          }
          appendMedicationReplayLog(
            "YOLO",
            `YOLO-Batch ${batchNumber} verarbeitet.`,
            "success",
            {
              batchSize: batch.length,
              analyzedFrames: successfulYoloFrames(),
            },
          );
        } catch (error) {
          failedYoloBatches += 1;
          diagnosticWarnings.push(
            `YOLO-Batch ${batchNumber} fehlgeschlagen: ${errorMessage(error)}`,
          );
          batch.forEach((frame) => {
            yoloAnalysis[frame.frameIndex] = { error: errorMessage(error) };
          });
          appendMedicationReplayLog(
            "YOLO",
            `YOLO-Batch ${batchNumber} fehlgeschlagen.`,
            "error",
            { batchSize: batch.length, error: errorMessage(error) },
          );
        }
      });
    };

    const persistResult = async (
      result: DeepAiResult,
      selectedFrameIndices: number[],
      localConfidence: number | null,
      statusOverride?: MedicationIntakeTestResult["status"],
      failure?: {
        stage: MedicationTestFailureStage;
        reason: string;
      },
    ) => {
      const persistedAiUsage =
        typeof result.aiUsage?.model === "string" &&
        typeof result.aiUsage.totalTokens === "number" &&
        typeof result.aiUsage.cost?.totalUsd === "number"
          ? {
              model: result.aiUsage.model,
              totalTokens: result.aiUsage.totalTokens,
              totalUsd: result.aiUsage.cost.totalUsd,
            }
          : null;
      const testResult: MedicationIntakeTestResult = {
        schemaVersion: 2,
        testedAt: new Date().toISOString(),
        sourceDurationMs,
        processingDurationMs: Math.max(
          0,
          Math.round(performance.now() - processingStartedAt),
        ),
        capturedFrames: capturedFrames.length,
        yoloAnalyzedFrames: successfulYoloFrames(),
        selectedFrameIndices,
        deepAiVerificationAttempts:
          typeof result.deepAiVerificationAttempts === "number"
            ? Math.max(
                0,
                Math.min(
                  MAX_DEEPAI_VERIFICATION_ATTEMPTS,
                  Math.round(result.deepAiVerificationAttempts),
                ),
              )
            : result.aiUsage
            ? 1
            : 0,
        localConfidence,
        status: statusOverride || statusForVerification("intake", result),
        aiConfidence: normalizedProbability(result.probability),
        conclusion: conclusionFromResult(result),
        summary: explanationFromResult(result),
        failureStage: failure?.stage ?? null,
        failureReason: failure?.reason ?? null,
        warnings: Array.from(new Set(diagnosticWarnings)).slice(0, 12),
        evidence: stringValues(result.evidence),
        alternatives: stringValues(result.alternatives, 3),
        verification:
          typeof result.sameHandContinuity === "number"
            ? {
                organizerRecognized: result.organizerRecognized === true,
                extractionObserved: result.extractionObserved === true,
                mouthContactObserved: result.mouthContactObserved === true,
                sameHandContinuity: Math.max(
                  0,
                  Math.min(100, Math.round(result.sameHandContinuity)),
                ),
                discardObserved: result.discardObserved === true,
                stationaryFaceTouch: result.stationaryFaceTouch === true,
                contradictoryEvidence: stringValues(
                  result.contradictoryEvidence,
                  5,
                ),
              }
            : null,
        diagnostics: null,
        aiUsage: persistedAiUsage,
      };

      persistenceStarted = true;
      currentFailureStage = "persistence";
      appendMedicationReplayLog(
        "API",
        "YOLO-Frames und Diagnosedaten werden lokal gespeichert.",
        "info",
        {
          yoloFrames: yoloAnalysis.filter(Boolean).length,
          logEntries: medicationReplayLogBufferRef.current.length,
        },
      );
      const diagnosticFrames: MedicationTestDiagnosticsUpload["frames"] = [];
      for (
        let frameIndex = 0;
        frameIndex < yoloAnalysis.length;
        frameIndex += 1
      ) {
        const yolo = yoloAnalysis[frameIndex];
        const frame = capturedFrames[frameIndex];
        if (!yolo || !frame) continue;
        diagnosticFrames.push({
          frameIndex,
          capturedAt: frame.capturedAt,
          offsetMs: Math.min(
            sourceDurationMs,
            frameIndex * MEDICATION_REPLAY_FRAME_INTERVAL_MS,
          ),
          image: await compressedDiagnosticImage(frame.image),
          yolo,
          score: persistedFrameScore(latestFrameScores[frameIndex]),
          selectedForEvidence: selectedFrameIndices.includes(frameIndex),
          evidence: latestEvidenceFrames
            .filter((entry) => entry.frameIndex === frameIndex)
            .map((entry) => ({
              label: entry.label,
              details: entry.details,
            })),
        });
      }
      const diagnostics: MedicationTestDiagnosticsUpload = {
        algorithm: {
          captureIntervalMs: MEDICATION_REPLAY_FRAME_INTERVAL_MS,
          captureFps: Math.round(1_000 / MEDICATION_REPLAY_FRAME_INTERVAL_MS),
          yoloFrameStride: MEDICATION_YOLO_FRAME_STRIDE,
          yoloFps: Math.round(
            1_000 /
              MEDICATION_REPLAY_FRAME_INTERVAL_MS /
              MEDICATION_YOLO_FRAME_STRIDE,
          ),
          yoloBatchSize: DETECTION_FLOWS.medicationIntake.yoloBatchSize,
          yoloKeypointConfidenceThreshold: CONF_THRESH,
          poseGeometry:
            "hand-aware-v2: separate left/right approach-contact-retreat tracks",
          scoringMode: "hand-aware-v2",
          baselineScoringMode: "legacy",
          legacyPeakScore,
          handAwarePeakScore,
          scoringPeakDelta,
          coco17MouthShoulderOffsetFactor: 0.38,
          coco17WristPersonWidthNormalization: 0.34,
          coco17WristPersonHeightNormalization: 0.25,
          contactEvidenceNeighborStride: MEDICATION_YOLO_FRAME_STRIDE,
          eventEvidenceSourceLookbackStrideFactors: "14,9",
          eventEvidenceStages: "source,source,approach,contact,withdrawal",
          observationLimitMs: MEDICATION_REPLAY_MAX_DURATION_MS,
          temporalWindowMs: 1_000,
          spatialScoreWeight: 0.7,
          temporalScoreWeight: 0.3,
          evidenceMinFrames:
            DETECTION_FLOWS.medicationIntake.evidence.minFrames,
          evidenceMaxFrames:
            DETECTION_FLOWS.medicationIntake.evidence.maxFrames,
          evidenceRelevanceWeight: 0.5,
          evidenceQualityWeight: 0.25,
          evidenceDiversityWeight: 0.15,
          evidenceTemporalDistanceWeight: 0.1,
          deepAiMaxAttempts: MAX_DEEPAI_VERIFICATION_ATTEMPTS,
          sourceWidth,
          sourceHeight,
        },
        logs: medicationReplayLogBufferRef.current.map(
          ({ timestamp, level, stage, message, details }) => ({
            timestamp,
            level,
            stage,
            message,
            details,
          }),
        ),
        frames: diagnosticFrames,
      };
      const updated = await updateTestVideoRecordingMedicationTest(
        item.id,
        testResult,
        diagnostics,
      );
      setRecordings((current) =>
        current.map((recording) =>
          recording.id === updated.id ? updated : recording,
        ),
      );
      setDiagnosticsByRecordingId((current) => {
        const next = { ...current };
        delete next[item.id];
        return next;
      });
      if (evaluationDetailsRecordingId === item.id) {
        setEvaluationDetailsRecordingId(null);
      }
      appendMedicationReplayLog(
        "API",
        "Testergebnis, YOLO-Frames und Diagnose-Sidecar wurden lokal gespeichert.",
        "success",
        {
          status: testResult.status,
          totalTokens: testResult.aiUsage?.totalTokens ?? null,
          estimatedCostUsd: testResult.aiUsage?.totalUsd ?? null,
        },
      );
      if (!options.deferReportRefresh) {
        try {
          setEvaluationReport(await generateTestVideoEvaluationReport());
        } catch (error) {
          appendMedicationReplayLog(
            "API",
            "Evaluationsbericht konnte nicht aktualisiert werden.",
            "warning",
            { error: errorMessage(error) },
          );
        }
      }
      return testResult;
    };

    try {
      appendMedicationReplayLog(
        "Aufnahme",
        "Testvideo wird mit der Medikamenten-Rate wiedergegeben.",
        "info",
        {
          targetFps: 1000 / MEDICATION_REPLAY_FRAME_INTERVAL_MS,
          maximumDurationSeconds: MEDICATION_REPLAY_MAX_DURATION_MS / 1000,
        },
      );
      const metadata = await replayVideoFrames({
        videoUrl: item.videoUrl,
        fallbackDurationMs: item.durationMs,
        signal: controller.signal,
        onFrame: (frame) => {
          const indexedFrame = {
            ...frame,
            frameIndex: capturedFrames.length,
          };
          capturedFrames.push(indexedFrame);
          if (indexedFrame.frameIndex % MEDICATION_YOLO_FRAME_STRIDE === 0) {
            yoloQueue.push(indexedFrame);
            if (
              yoloQueue.length >= DETECTION_FLOWS.medicationIntake.yoloBatchSize
            ) {
              flushYoloBatch();
            }
          }
          if (
            capturedFrames.length === 1 ||
            capturedFrames.length %
              DETECTION_FLOWS.medicationIntake.yoloBatchSize ===
              0
          ) {
            setMedicationReplayCapturedFrames(capturedFrames.length);
            appendMedicationReplayLog(
              "Aufnahme",
              `${capturedFrames.length} Frames aus dem Testvideo übernommen.`,
              "info",
              {
                capturedFrames: capturedFrames.length,
                captureFps: 15,
                yoloFrameStride: MEDICATION_YOLO_FRAME_STRIDE,
                queuedYoloFrames:
                  Math.floor(
                    (capturedFrames.length - 1) / MEDICATION_YOLO_FRAME_STRIDE,
                  ) + 1,
              },
            );
          }
        },
      });
      sourceDurationMs = metadata.sourceDurationMs;
      setMedicationReplayCapturing(false);
      sourceWidth = metadata.width;
      sourceHeight = metadata.height;
      setMedicationReplayDimensions({
        width: sourceWidth,
        height: sourceHeight,
      });
      flushYoloBatch();
      await yoloChain;
      yoloAnalysis.length = capturedFrames.length;
      setMedicationReplayCapturedFrames(capturedFrames.length);
      appendMedicationReplayLog(
        "Aufnahme",
        "Testvideo vollständig wiedergegeben.",
        "success",
        {
          capturedFrames: capturedFrames.length,
          sourceDurationMs,
          measuredFps:
            sourceDurationMs > 0
              ? Math.round(
                  (capturedFrames.length / sourceDurationMs) * 100_000,
                ) / 100
              : null,
        },
      );

      currentFailureStage = "evidence";
      const sourceImages = capturedFrames.map((frame) => frame.image);
      const scoringComparison = compareIntakeFrameScoring(
        yoloAnalysis,
        Math.round(3_000 / MEDICATION_REPLAY_FRAME_INTERVAL_MS),
        {
          sampleIntervalMs: MEDICATION_REPLAY_FRAME_INTERVAL_MS,
          frameStride: MEDICATION_YOLO_FRAME_STRIDE,
        },
      );
      const intakeSelection = scoringComparison.handAware;
      legacyPeakScore = scoringComparison.legacy.event?.score ?? 0;
      handAwarePeakScore = scoringComparison.handAware.event?.score ?? 0;
      scoringPeakDelta = scoringComparison.peakScoreDelta;
      appendMedicationReplayLog(
        "Lokaler Algorithmus",
        "Handbewusste Ereignisbewertung mit dem bisherigen Scorer verglichen.",
        "info",
        {
          legacyPeakScore: Math.round(legacyPeakScore * 100) / 100,
          handAwarePeakScore: Math.round(handAwarePeakScore * 100) / 100,
          peakScoreDelta: Math.round(scoringPeakDelta * 100) / 100,
          trackedHand: intakeSelection.event?.hand ?? "none",
          approachFrameIndex: intakeSelection.event?.approachFrameIndex ?? null,
          contactFrameIndex: intakeSelection.event?.contactFrameIndex ?? null,
          retreatFrameIndex: intakeSelection.event?.retreatFrameIndex ?? null,
          sameHandContinuity:
            Math.round((intakeSelection.event?.sameHandContinuity ?? 0) * 100) /
            100,
        },
      );
      const localConfidence = intakeSelection.frameScores.length
        ? Math.max(...intakeSelection.frameScores.map((score) => score.score)) /
          100
        : null;
      latestFrameScores = intakeSelection.frameScores;
      currentLocalConfidence = localConfidence;
      const personDetectedFrameCount = yoloAnalysis.filter((frame) =>
        (frame?.detections || []).some(
          (detection: any) => detection?.class_name === "person",
        ),
      ).length;
      const poseCandidateFrameCount = intakeSelection.frameScores.filter(
        (score) => score.handDistance !== null,
      ).length;
      if (!personDetectedFrameCount) {
        diagnosticWarnings.push(
          "YOLO hat in keinem analysierten Frame eine Person erkannt.",
        );
      } else if (!poseCandidateFrameCount) {
        diagnosticWarnings.push(
          "YOLO hat Personen erkannt, aber keine ausreichend sichere Hand-/Kopf-Pose für das lokale Einnahmesignal.",
        );
      }
      if (
        item.expectedMedicationProbability >= 50 &&
        (localConfidence ?? 0) < 0.35
      ) {
        diagnosticWarnings.push(
          "Die Ground Truth erwartet eine Einnahme, der maximale lokale YOLO-Score liegt aber unter 35 %.",
        );
      }
      if (
        item.expectedMedicationProbability < 50 &&
        (localConfidence ?? 0) >= 0.5
      ) {
        diagnosticWarnings.push(
          "Die Ground Truth erwartet keine Einnahme, der lokale YOLO-Score liegt aber bei mindestens 50 %.",
        );
      }
      const personCandidateIndices = intakeSelection.selectedIndices.filter(
        (frameIndex) =>
          (yoloAnalysis[frameIndex]?.detections || []).some(
            (detection: any) =>
              detection?.class_name === "person" && detection.box,
          ),
      );
      const evidenceCandidateIndices = personCandidateIndices.length
        ? personCandidateIndices
        : intakeSelection.selectedIndices;
      const selectedEvidence = await selectMedicationEvidenceFrames({
        images: sourceImages,
        frameScores: intakeSelection.frameScores,
        candidateIndices: evidenceCandidateIndices,
        minimumFrames: DETECTION_FLOWS.medicationIntake.evidence.minFrames,
        maximumFrames: DETECTION_FLOWS.medicationIntake.evidence.maxFrames,
        yoloFrameStride: MEDICATION_YOLO_FRAME_STRIDE,
      });
      const prepareEvidence = async (
        selections: SelectedEvidenceFrame[],
        verificationAttempt: number,
      ) => {
        const images: string[] = [];
        const frames: DetectionDiagnosticFrame[] = [];
        for (const selected of selections) {
          const frame = capturedFrames[selected.frameIndex];
          const evidenceResolution = resolveMedicationEvidenceFrame({
            analysis: yoloAnalysis,
            frameIndex: selected.frameIndex,
            yoloFrameStride: MEDICATION_YOLO_FRAME_STRIDE,
            allowIntermediate: verificationAttempt > 1,
          });
          const detections = evidenceResolution?.detections || [];
          const persons = detections.filter(
            (detection: any) =>
              detection?.class_name === "person" && detection.box,
          );
          if (!frame || !persons.length) continue;
          const largestPerson = persons.reduce((largest: any, person: any) => {
            const area =
              (person.box.x2 - person.box.x1) * (person.box.y2 - person.box.y1);
            const largestArea =
              (largest.box.x2 - largest.box.x1) *
              (largest.box.y2 - largest.box.y1);
            return area > largestArea ? person : largest;
          }, persons[0]);
          const image = await loadImage(frame.image);
          const crop = cropFromImage(image, largestPerson.box);
          if (!crop) continue;

          images.push(crop);
          const localScore = intakeSelection.frameScores.find(
            (score) =>
              score.frameIndex === selected.frameIndex &&
              score.handDistance !== null,
          );
          frames.push({
            image: frame.image,
            deepAiImage: crop,
            frameIndex: frame.frameIndex,
            capturedAt: frame.capturedAt,
            detections,
            label: `${
              evidenceResolution?.interpolated ? "Zwischenframe" : "YOLO-Frame"
            } #${frame.frameIndex + 1} für DeepAI-Pass ${verificationAttempt}`,
            details: {
              relevanz: `${Math.round(selected.relevance * 100)} %`,
              bildqualität: `${Math.round(selected.quality * 100)} %`,
              lokalerScore: evidenceResolution?.interpolated
                ? `${(selected.relevance * 100).toFixed(
                    1,
                  )} / 100 (interpoliert)`
                : typeof localScore?.score === "number"
                ? `${localScore.score.toFixed(1)} / 100`
                : "nicht verfügbar",
              räumlicherScore:
                typeof localScore?.spatialScore === "number"
                  ? `${localScore.spatialScore.toFixed(1)} / 100`
                  : "nicht verfügbar",
              zeitlicherScore:
                typeof localScore?.temporalScore === "number"
                  ? `${localScore.temporalScore.toFixed(1)} / 100`
                  : "nicht verfügbar",
              bewegungsphase: localScore?.temporalPhase || "nicht verfügbar",
              poseSchema: localScore?.keypointSchema || "nicht verfügbar",
              sequenzVollständigkeit:
                typeof localScore?.sequenceCompleteness === "number"
                  ? `${Math.round(localScore.sequenceCompleteness * 100)} %`
                  : "nicht verfügbar",
              ...(evidenceResolution?.interpolated
                ? {
                    evidenzQuelle: "Zwischenframe mit interpolierter YOLO-Box",
                    yoloAnker: evidenceResolution.anchorFrameIndices
                      .map((index) => `#${index + 1}`)
                      .join(", "),
                  }
                : { evidenzQuelle: "direkter YOLO-Frame" }),
              deepAiPass: `Pass #${verificationAttempt}`,
              deepAiCrop: `Crop #${images.length}`,
            },
          });
        }
        return { images, frames };
      };
      const logEvidenceFrames = (
        frames: DetectionDiagnosticFrame[],
        verificationAttempt: number,
      ) => {
        frames.forEach((evidenceFrame, index) => {
          appendMedicationReplayLog(
            "Evidenz",
            `${evidenceFrame.label} wird an DeepAI übergeben.`,
            "info",
            {
              deepAiPass: verificationAttempt,
              deepAiCrop: index + 1,
              sourceFrame: evidenceFrame.frameIndex + 1,
              relevance: evidenceFrame.details?.relevanz || null,
              quality: evidenceFrame.details?.bildqualität || null,
              localScore: evidenceFrame.details?.lokalerScore || null,
              temporalScore: evidenceFrame.details?.zeitlicherScore || null,
              temporalPhase: evidenceFrame.details?.bewegungsphase || null,
            },
          );
        });
      };
      const initialEvidence = await prepareEvidence(selectedEvidence, 1);
      let evidenceSelections = selectedEvidence;
      let selectedFrameIndices = initialEvidence.frames.map(
        (frame) => frame.frameIndex,
      );
      currentSelectedFrameIndices = selectedFrameIndices;
      appendMedicationReplayLog(
        "Evidenz",
        "Relevante Testframes ausgewählt.",
        "success",
        {
          candidates: evidenceCandidateIndices.length,
          selectedFrames: selectedFrameIndices.join(", ") || "keine",
          selectedCount: selectedFrameIndices.length,
          temporalScoring: true,
          temporalWindowMs: 1_000,
          localConfidence:
            localConfidence === null ? null : Math.round(localConfidence * 100),
        },
      );
      let evidenceImages = initialEvidence.images;
      latestEvidenceFrames = initialEvidence.frames;
      setMedicationReplayEvidenceFrames(initialEvidence.frames);
      logEvidenceFrames(initialEvidence.frames, 1);

      const mostRelevant =
        selectedEvidence.reduce<SelectedEvidenceFrame | null>(
          (best, candidate) =>
            !best ||
            candidate.relevance > best.relevance ||
            (candidate.relevance === best.relevance &&
              candidate.quality > best.quality)
              ? candidate
              : best,
          null,
        );
      if (mostRelevant) {
        const frame = capturedFrames[mostRelevant.frameIndex];
        if (frame) {
          setMedicationReplayFrame({
            image: frame.image,
            frameIndex: frame.frameIndex,
            capturedAt: frame.capturedAt,
            detections: yoloAnalysis[frame.frameIndex]?.detections || [],
            label: "Bestes ausgewähltes Test-Evidenzbild mit YOLO-Overlay",
            details: {
              entscheidung: "Relevanz, Bildqualität und Vielfalt",
              relevanz: `${Math.round(mostRelevant.relevance * 100)} %`,
              bildqualität: `${Math.round(mostRelevant.quality * 100)} %`,
            },
          });
        }
      }

      if (!evidenceImages.length) {
        const yoloFailedForEveryBatch =
          yoloBatchCount > 0 && failedYoloBatches === yoloBatchCount;
        const result: DeepAiResult = {
          tookMedication: false,
          probability: 0,
          needsMoreImages: yoloFailedForEveryBatch,
          evidence: [],
          alternatives: [],
          answer:
            "Es konnten keine geeigneten Personenbilder im Testvideo ausgewählt werden.",
          reason: yoloFailedForEveryBatch
            ? "Die lokale Pose-Erkennung war für dieses Testvideo nicht verfügbar. Das Ergebnis ist kein negativer Medikamentennachweis."
            : "Die lokale Pose-Erkennung lieferte keine verwertbare Personen-Evidenz für eine Medikamenteneinnahme.",
        };
        diagnosticWarnings.push(
          yoloFailedForEveryBatch
            ? "Alle YOLO-Batches sind fehlgeschlagen; es konnte keine lokale Evidenz erzeugt werden."
            : "Es wurde keine verwertbare Personen-Evidenz ausgewählt.",
        );
        setMedicationReplayResult(result);
        appendMedicationReplayLog(
          "Verifikation",
          yoloFailedForEveryBatch
            ? "YOLO war nicht verfügbar: keine kostenpflichtige AI-Verifikation gestartet."
            : "Keine Personen-Evidenz: keine kostenpflichtige AI-Verifikation gestartet.",
          yoloFailedForEveryBatch ? "error" : "warning",
        );
        return await persistResult(
          result,
          selectedFrameIndices,
          localConfidence,
          yoloFailedForEveryBatch ? "failed" : "uncertain",
          yoloFailedForEveryBatch
            ? {
                stage: "yolo",
                reason:
                  "Alle YOLO-Batches sind fehlgeschlagen; DeepAI wurde nicht gestartet.",
              }
            : {
                stage: "evidence",
                reason:
                  "Es konnte keine verwertbare Personen-Evidenz für die AI-Verifikation erzeugt werden.",
              },
        );
      }

      currentFailureStage = "verification";
      const verifyEvidence = async (
        images: string[],
        frames: DetectionDiagnosticFrame[],
        attempt: number,
        verificationFocus: "standard" | "contradiction",
      ) => {
        appendMedicationReplayLog(
          "Verifikation",
          attempt === 1
            ? "Ausgewählte Personen-Crops werden serverseitig verifiziert."
            : `DeepAI erhält zusätzliche Evidenz für Verifikation ${attempt} von ${MAX_DEEPAI_VERIFICATION_ATTEMPTS}.`,
          "info",
          { attempt, evidenceFrames: images.length },
        );
        const verificationResponse = await fetch("/api/analyzevideo", {
          method: "POST",
          headers: pairedDeviceHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            images,
            detect: "intake",
            verificationFocus,
            frameMetadata: frames.map((frame) => ({
              frameIndex: frame.frameIndex,
              offsetMs: frame.frameIndex * MEDICATION_REPLAY_FRAME_INTERVAL_MS,
              capturedAt: frame.capturedAt,
            })),
          }),
          signal: controller.signal,
        });
        if (!verificationResponse.ok) {
          throw new Error(
            `AI-Verifikation lieferte HTTP ${verificationResponse.status}.`,
          );
        }
        return (await verificationResponse.json()) as DeepAiResult;
      };

      let verificationFrames = initialEvidence.frames;
      let result = await verifyEvidence(
        evidenceImages,
        verificationFrames,
        1,
        "standard",
      );
      let verificationAttempts = 1;
      while (
        (result.needsMoreImages === true ||
          (verificationAttempts === 1 &&
            verificationReviewReason("intake", result) !== null)) &&
        verificationAttempts < MAX_DEEPAI_VERIFICATION_ATTEMPTS
      ) {
        const modelRequestedMoreEvidence = result.needsMoreImages === true;
        const reviewReason =
          verificationAttempts === 1
            ? verificationReviewReason("intake", result)
            : modelRequestedMoreEvidence
            ? "model_request"
            : null;
        const contradictionReview = reviewReason === "positive_contradiction";
        diagnosticWarnings.push(
          contradictionReview
            ? `Das positive Ergebnis von Pass ${verificationAttempts} wird automatisch auf Widersprüche wie Wegwerfen oder Handwechsel geprüft.`
            : modelRequestedMoreEvidence
            ? `DeepAI forderte nach Pass ${verificationAttempts} zusätzliche Bilder an.`
            : `Das Ergebnis von Pass ${verificationAttempts} lag im unsicheren Bereich von 35–69 %; deshalb wurde automatisch ein zweiter Pass gestartet.`,
        );
        appendMedicationReplayLog(
          "Verifikation",
          contradictionReview
            ? "Positives Einnahmeergebnis: Zusätzliche Frames werden gezielt auf Wegwerfen, Handwechsel und fehlende Objektkontinuität geprüft."
            : modelRequestedMoreEvidence
            ? "DeepAI benötigt mehr Bilder. Gespeicherte Zwischenframes werden bevorzugt ergänzt."
            : "Unsicheres Einnahmeergebnis: Ein zweiter Pass erhält zusätzliche Zwischenframes.",
          "warning",
          {
            attempt: verificationAttempts,
            currentEvidenceFrames: evidenceImages.length,
            totalTokens: result.aiUsage?.totalTokens ?? null,
            estimatedCostUsd: result.aiUsage?.cost?.totalUsd ?? null,
          },
        );
        const nextAttempt = verificationAttempts + 1;
        const expandedEvidenceLimit = deepAiEvidenceLimitForAttempt(
          DETECTION_FLOWS.medicationIntake.evidence.maxFrames,
          nextAttempt,
        );
        const expandedSelection = await expandMedicationEvidenceSelection({
          images: sourceImages,
          analysis: yoloAnalysis,
          frameScores: intakeSelection.frameScores,
          candidateIndices: intakeSelection.selectedIndices,
          currentSelections: evidenceSelections,
          maximumFrames: expandedEvidenceLimit,
          yoloFrameStride: MEDICATION_YOLO_FRAME_STRIDE,
        });
        const expandedEvidence = await prepareEvidence(
          expandedSelection,
          nextAttempt,
        );
        if (expandedEvidence.images.length > evidenceImages.length) {
          evidenceSelections = expandedSelection;
          evidenceImages = expandedEvidence.images;
          verificationFrames = expandedEvidence.frames;
          selectedFrameIndices = Array.from(
            new Set([
              ...selectedFrameIndices,
              ...expandedEvidence.frames.map((frame) => frame.frameIndex),
            ]),
          );
          currentSelectedFrameIndices = selectedFrameIndices;
          latestEvidenceFrames = [
            ...latestEvidenceFrames,
            ...expandedEvidence.frames,
          ];
          setMedicationReplayEvidenceFrames((currentFrames) => [
            ...currentFrames,
            ...expandedEvidence.frames,
          ]);
          logEvidenceFrames(expandedEvidence.frames, nextAttempt);
          result = combinedReplayResult(
            result,
            await verifyEvidence(
              evidenceImages,
              verificationFrames,
              nextAttempt,
              contradictionReview ? "contradiction" : "standard",
            ),
          );
          verificationAttempts = nextAttempt;
        } else {
          diagnosticWarnings.push(
            "DeepAI benötigte weitere Bilder, aber es waren keine zusätzlichen YOLO- oder Zwischenframes verfügbar.",
          );
          appendMedicationReplayLog(
            "Verifikation",
            "DeepAI benötigt mehr Bilder, aber es waren keine weiteren YOLO- oder Zwischenframes verfügbar.",
            "warning",
            {
              currentEvidenceFrames: evidenceImages.length,
              expandedEvidenceLimit,
              nextAttempt,
            },
          );
          break;
        }
      }
      result = { ...result, deepAiVerificationAttempts: verificationAttempts };
      setMedicationReplayResult(result);
      appendMedicationReplayLog(
        "Verifikation",
        result.needsMoreImages === true
          ? "Serverseitige AI-Verifikation abgeschlossen; weitere YOLO-Evidenz war nicht verfügbar."
          : "Serverseitige AI-Verifikation abgeschlossen.",
        result.needsMoreImages === true ? "warning" : "success",
        {
          attempt: verificationAttempts,
          probability:
            typeof result.probability === "number" ? result.probability : null,
          totalTokens: result.aiUsage?.totalTokens ?? null,
          estimatedCostUsd: result.aiUsage?.cost?.totalUsd ?? null,
        },
      );
      return await persistResult(result, selectedFrameIndices, localConfidence);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        appendMedicationReplayLog(
          "Flow",
          "Medikamenten-Test wurde abgebrochen.",
          "warning",
        );
      } else {
        const failureReason = errorMessage(error);
        const failureStage: MedicationTestFailureStage = persistenceStarted
          ? "persistence"
          : currentFailureStage;
        diagnosticWarnings.push(
          `Test in Stufe „${failureStage}“ fehlgeschlagen: ${failureReason}`,
        );
        appendMedicationReplayLog(
          "Flow",
          "Medikamenten-Test fehlgeschlagen.",
          "error",
          { stage: failureStage, error: failureReason },
        );
        setStatus({
          kind: "error",
          text: `Medikamenten-Test in „${failureStage}“ fehlgeschlagen: ${failureReason}`,
        });
        if (!persistenceStarted) {
          const failedResult: DeepAiResult = {
            probability: 0,
            answer: `Test in der Stufe „${failureStage}“ fehlgeschlagen.`,
            reason: failureReason,
            evidence: [],
            alternatives: [],
          };
          setMedicationReplayResult(failedResult);
          try {
            return await persistResult(
              failedResult,
              currentSelectedFrameIndices,
              currentLocalConfidence,
              "failed",
              { stage: failureStage, reason: failureReason },
            );
          } catch (persistenceError) {
            appendMedicationReplayLog(
              "API",
              "Fehlerdiagnose konnte nicht gespeichert werden.",
              "error",
              { error: errorMessage(persistenceError) },
            );
          }
        }
      }
      return null;
    } finally {
      if (medicationReplayAbortRef.current === controller) {
        medicationReplayAbortRef.current = null;
      }
      if (mountedRef.current) setMedicationReplayProcessing(false);
      if (mountedRef.current) setMedicationReplayCapturing(false);
    }
  };

  const runAutomatedEvaluation = async () => {
    if (evaluationRunning || medicationReplayProcessing) return;
    let currentReport: MedicationEvaluationReport;
    try {
      currentReport = await generateTestVideoEvaluationReport();
      setEvaluationReport(currentReport);
    } catch (error) {
      setStatus({
        kind: "error",
        text: `Erwartete Ergebnisse konnten nicht ausgewertet werden: ${errorMessage(
          error,
        )}`,
      });
      return;
    }
    const medicationRecordingIds = new Set(
      currentReport.cases
        .filter((item) => item.expected !== "unlabeled")
        .map((item) => item.recordingId),
    );
    const labeledRecordings = recordings.filter((item) =>
      medicationRecordingIds.has(item.id),
    );
    if (!labeledRecordings.length) {
      setStatus({
        kind: "error",
        text: "Keine Medikamenten-Erwartung erkannt. Verwende zum Beispiel „Expected: intake“ oder „Expected: no_intake“.",
      });
      return;
    }
    if (
      !window.confirm(
        `${labeledRecordings.length} beschriftete Testvideos nacheinander auswerten? Für Videos mit geeigneter YOLO-Evidenz wird die kostenpflichtige DeepAI-Verifikation verwendet.`,
      )
    ) {
      return;
    }

    setEvaluationRunning(true);
    setStatus({
      kind: "info",
      text: `Automatische Auswertung für ${labeledRecordings.length} Videos gestartet.`,
    });
    let completed = 0;
    try {
      for (let index = 0; index < labeledRecordings.length; index += 1) {
        const item = labeledRecordings[index];
        setEvaluationProgress({
          current: index + 1,
          total: labeledRecordings.length,
          title: item.name,
        });
        const result = await runMedicationReplay(item, {
          skipConfirmation: true,
          deferReportRefresh: true,
        });
        if (result) completed += 1;
      }
      const report = await generateTestVideoEvaluationReport();
      setEvaluationReport(report);
      setStatus({
        kind: completed === labeledRecordings.length ? "success" : "error",
        text: `${completed} von ${labeledRecordings.length} Videos ausgewertet. Der Markdown-Bericht wurde lokal gespeichert.`,
      });
    } catch (error) {
      setStatus({
        kind: "error",
        text: `Automatische Auswertung fehlgeschlagen: ${errorMessage(error)}`,
      });
    } finally {
      setEvaluationRunning(false);
      setEvaluationProgress(null);
    }
  };

  const renderRecordingEvaluation = (
    evaluationItem: MedicationEvaluationReport["cases"][number],
    recording: TestVideoRecording,
  ) => (
    <>
      <section
        className={`${styles.evaluationCase} ${
          evaluationItem.correct === false ? styles.evaluationCaseFailed : ""
        } ${
          evaluationItem.correct === null ? styles.evaluationCaseUnscored : ""
        }`}
      >
        <Pressable
          type="button"
          className={`${styles.evaluationCaseSummary} ${styles.evaluationOpenButton}`}
          onClick={() => {
            setEvaluationDetailsRecordingId(recording.id);
            if (evaluationItem.diagnostics) {
              void loadMedicationDiagnostics(recording);
            }
          }}
          aria-haspopup="dialog"
        >
          <span className={styles.evaluationCaseHeader}>
            <strong>Automatische Medikamenten-Evaluation</strong>
            <span>
              {evaluationClassificationLabel(evaluationItem.classification)}
            </span>
          </span>
          <span className={styles.evaluationCaseOverview}>
            Erwartet: {evaluationExpectationLabel(evaluationItem.expected)} (
            {evaluationItem.expectedMedicationProbability} %) · Ergebnis:{" "}
            {evaluationOutcomeLabel(evaluationItem.actual)} · AI{" "}
            {evaluationItem.aiConfidence === null
              ? "–"
              : `${Math.round(evaluationItem.aiConfidence * 100)} %`}
          </span>
          <span className={styles.evaluationCaseMeta}>
            {formatEvaluationDuration(evaluationItem.processingDurationMs)} ·{" "}
            {evaluationItem.selectedFrameIndices.length} Evidenzframes ·{" "}
            {evaluationItem.deepAiVerificationAttempts} DeepAI-Pässe ·{" "}
            {evaluationItem.totalTokens.toLocaleString("de-DE")} Tokens ·{" "}
            {formatUsd(evaluationItem.totalUsd)}
          </span>
          <span className={styles.evaluationCaseDisclosure}>
            Auswertung und Diagnose im Vollbild öffnen
          </span>
        </Pressable>
      </section>

      {evaluationDetailsRecordingId === recording.id
        ? createPortal(
            <div
              className={styles.evaluationModalBackdrop}
              onMouseDown={(event) => {
                if (event.currentTarget === event.target) {
                  setEvaluationDetailsRecordingId(null);
                }
              }}
            >
              <section
                className={styles.evaluationModal}
                role="dialog"
                aria-modal="true"
                aria-labelledby={`evaluation-modal-title-${recording.id}`}
              >
                <DeviceShortcuts back={() => setEvaluationDetailsRecordingId(null)} />
                <header className={styles.evaluationModalHeader}>
                  <div>
                    <span>Automatische Medikamenten-Evaluation</span>
                    <h2 id={`evaluation-modal-title-${recording.id}`}>
                      {recording.name}
                    </h2>
                    <p>
                      Erwartet:{" "}
                      {evaluationExpectationLabel(evaluationItem.expected)} ·
                      Ergebnis: {evaluationOutcomeLabel(evaluationItem.actual)}
                    </p>
                    <div
                      className={styles.recordingIdentifier}
                      aria-label={`Video-ID ${recording.id}`}
                    >
                      <span>Video-ID</span>
                      <code>{recording.id}</code>
                    </div>
                  </div>
                  <div className={styles.evaluationModalHeaderActions}>
                    <strong>
                      {evaluationClassificationLabel(
                        evaluationItem.classification,
                      )}
                    </strong>
                    <Button kind="secondary"
                      ref={evaluationModalCloseRef}
                      type="button"
                      onClick={() => setEvaluationDetailsRecordingId(null)}
                      aria-label="Evaluationsdetails schließen"
                    >
                      <AppIcon icon={IconX} />
                      Schließen
                    </Button>
                  </div>
                </header>
                <div className={styles.evaluationModalBody}>
                  <div className={styles.evaluationCaseDetails}>
                    <dl className={styles.evaluationDetailGrid}>
                      <div>
                        <dt>Getestet</dt>
                        <dd>
                          {evaluationItem.testedAt
                            ? formatDate(evaluationItem.testedAt)
                            : "Noch nicht getestet"}
                        </dd>
                      </div>
                      <div>
                        <dt>Teststatus</dt>
                        <dd>
                          {evaluationItem.actualStatus
                            ? medicationTestStatusLabel(
                                evaluationItem.actualStatus,
                              )
                            : "Nicht getestet"}
                        </dd>
                      </div>
                      <div>
                        <dt>Lokale Konfidenz</dt>
                        <dd>
                          {evaluationItem.localConfidence === null
                            ? "–"
                            : `${Math.round(
                                evaluationItem.localConfidence * 100,
                              )} %`}
                        </dd>
                      </div>
                      <div>
                        <dt>AI-Konfidenz</dt>
                        <dd>
                          {evaluationItem.aiConfidence === null
                            ? "–"
                            : `${Math.round(
                                evaluationItem.aiConfidence * 100,
                              )} %`}
                        </dd>
                      </div>
                      <div>
                        <dt>Erfasste Frames</dt>
                        <dd>{evaluationItem.capturedFrames}</dd>
                      </div>
                      <div>
                        <dt>YOLO-Frames</dt>
                        <dd>{evaluationItem.yoloAnalyzedFrames}</dd>
                      </div>
                      <div>
                        <dt>Evidenzframes</dt>
                        <dd>
                          {evaluationItem.selectedFrameIndices.length
                            ? evaluationItem.selectedFrameIndices.join(", ")
                            : "–"}
                        </dd>
                      </div>
                      <div>
                        <dt>DeepAI-Pässe</dt>
                        <dd>{evaluationItem.deepAiVerificationAttempts}</dd>
                      </div>
                    </dl>

                    <div className={styles.evaluationDetailBlock}>
                      <strong>Erwartete Erkennung</strong>
                      <p>
                        {evaluationItem.expectedText ||
                          "Noch nicht beschrieben."}
                      </p>
                    </div>

                    <div className={styles.evaluationDetailBlock}>
                      <strong>Schlussfolgerung</strong>
                      <p>{evaluationItem.conclusion}</p>
                    </div>

                    <div className={styles.evaluationDetailBlock}>
                      <strong>Technische Zusammenfassung</strong>
                      <p>{evaluationItem.summary}</p>
                    </div>

                    {evaluationItem.failureReason ? (
                      <div className={styles.evaluationFailure} role="alert">
                        <strong>
                          Fehlgeschlagen in „
                          {medicationTestFailureStageLabel(
                            evaluationItem.failureStage,
                          )}
                          “
                        </strong>
                        <p>{evaluationItem.failureReason}</p>
                      </div>
                    ) : null}

                    {evaluationItem.warnings.length ? (
                      <div className={styles.evaluationWarnings}>
                        <strong>Warnungen</strong>
                        <ul>
                          {evaluationItem.warnings.map((warning, index) => (
                            <li
                              key={`${evaluationItem.recordingId}-warning-${index}`}
                            >
                              {warning}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {evaluationItem.evidence.length ? (
                      <div className={styles.evaluationDetailBlock}>
                        <strong>Evidenz</strong>
                        <ul>
                          {evaluationItem.evidence.map((evidence, index) => (
                            <li key={`${evaluationItem.recordingId}-${index}`}>
                              {evidence}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {evaluationItem.diagnostics ? (
                      <MedicationTestDiagnosticsPanel
                        summary={evaluationItem.diagnostics}
                        diagnostics={
                          diagnosticsByRecordingId[
                            evaluationItem.recordingId
                          ] ?? null
                        }
                        loading={
                          diagnosticsLoadingId === evaluationItem.recordingId
                        }
                        error={
                          diagnosticsErrors[evaluationItem.recordingId] || ""
                        }
                        filter={diagnosticFrameFilter}
                        onFilterChange={setDiagnosticFrameFilter}
                        onLoad={() =>
                          void loadMedicationDiagnostics(recording, true)
                        }
                        onDownload={() =>
                          downloadMedicationDiagnostics(recording)
                        }
                      />
                    ) : null}

                    <div className={styles.evaluationDetailActions}>
                      <Button
                        type="button"
                        kind="primary"
                        onClick={() => {
                          setEvaluationDetailsRecordingId(null);
                          void runMedicationReplay(recording);
                        }}
                        disabled={
                          evaluationRunning ||
                          medicationReplayProcessing ||
                          updatingId === recording.id
                        }
                      >
                        <AppIcon icon={IconPlayerPlayFilled} />
                        {medicationReplayRecordingId === recording.id &&
                        medicationReplayProcessing
                          ? "Einzeltest läuft …"
                          : evaluationItem.testedAt
                          ? "Einzeltest erneut ausführen"
                          : "Einzeltest ausführen"}
                      </Button>
                      <Anchor
                        className={styles.evaluationVideoLink}
                        href={recording.videoUrl}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Video ${recording.name} öffnen`}
                      >
                        <AppIcon icon={IconVideo} />
                        Video öffnen
                      </Anchor>
                      <Button
                        type="button"
                        kind="secondary"
                        onClick={() => {
                          setEvaluationDetailsRecordingId(null);
                          editRecording(recording);
                        }}
                        disabled={
                          updatingId === recording.id ||
                          editingId === recording.id
                        }
                      >
                        <AppIcon icon={IconPencil} />
                        Testvideo bearbeiten
                      </Button>
                    </div>
                  </div>
                </div>
              </section>
            </div>,
            document.body,
          )
        : null}
    </>
  );

  const deleteRecording = async (item: TestVideoRecording) => {
    if (
      !window.confirm(
        `„${item.name}“ mit Video, Screenshot, Markdown und gespeicherten Erkennungsdiagnosen wirklich lokal löschen?`,
      )
    )
      return;

    setDeletingId(item.id);
    setStatus(null);
    try {
      await deleteTestVideoRecording(item.id);
      setRecordings((current) =>
        current.filter((recordingItem) => recordingItem.id !== item.id),
      );
      setDiagnosticsByRecordingId((current) => {
        const next = { ...current };
        delete next[item.id];
        return next;
      });
      if (evaluationDetailsRecordingId === item.id) {
        setEvaluationDetailsRecordingId(null);
      }
      try {
        setEvaluationReport(await generateTestVideoEvaluationReport());
      } catch {
        // Deletion remains successful if report refresh fails.
      }
      if (editingId === item.id) cancelEditing();
      setStatus({
        kind: "success",
        text: "Video, Screenshot, Metadaten, Markdown und Erkennungsdiagnosen wurden gelöscht.",
      });
    } catch {
      setStatus({
        kind: "error",
        text: "Die Aufnahme konnte nicht gelöscht werden.",
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <SettingsPagePanel
      headingId="video-recorder-heading"
      eyebrow="Szenariotests"
      title="Testvideos aufnehmen"
    >
      <div className={styles.content}>
        <div id="new-test-recording" className={styles.captureGrid}>
          <section className={styles.previewCard} aria-label="Kameravorschau">
            <div className={styles.previewShell}>
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
                aria-label="Live-Kameravorschau"
              />
              {!cameraActive ? (
                <div className={styles.previewPlaceholder}>
                  <AppIcon icon={IconCamera} />
                  <span>Kamera ist ausgeschaltet</span>
                </div>
              ) : null}
              {recording ? (
                <div className={styles.recordingBadge} aria-hidden="true">
                  <span aria-hidden="true" />
                  Aufnahme läuft
                </div>
              ) : null}
              <div
                className={styles.timer}
                aria-live="off"
                aria-label={`Aufnahmedauer ${formatDuration(elapsedMs)}`}
              >
                {formatDuration(elapsedMs)}
              </div>
            </div>

            <div className={styles.cameraActions}>
              {cameraActive ? (
                <Button
                  type="button"
                  kind="secondary"
                  onClick={stopCamera}
                  disabled={recording || saving}
                >
                  <AppIcon icon={IconPower} />
                  Kamera stoppen
                </Button>
              ) : (
                <Button
                  type="button"
                  kind="secondary"
                  onClick={startCamera}
                  disabled={cameraStarting || saving}
                >
                  <AppIcon icon={IconCamera} />
                  {cameraStarting
                    ? "Kamera wird gestartet …"
                    : "Kamera starten"}
                </Button>
              )}

              <Button
                type="button"
                kind="danger"
                onClick={recording ? finishRecording : startRecording}
                disabled={
                  (!recording && !cameraActive) || saving || cameraStarting
                }
              >
                <AppIcon icon={recording ? IconPlayerStopFilled : IconCircleFilled} />
                {saving
                  ? "Wird gespeichert …"
                  : recording
                  ? "Aufnahme stoppen"
                  : "Aufnahme starten"}
              </Button>
            </div>
          </section>

          <section
            className={styles.setupCard}
            aria-labelledby="recording-setup"
          >
            <div className={styles.setupHeader}>
              <div>
                <h2 id="recording-setup">Neue Aufnahme</h2>
                <p>Maximale Aufnahmedauer: 5 Minuten</p>
              </div>
              <Button kind="secondary"
                type="button"
                onClick={resetRecordingForm}
                disabled={recording || saving}
              >
                Formular leeren
              </Button>
            </div>

            <fieldset className={styles.recordingPresets}>
              <legend>Schnellvorlage</legend>
              <div>
                {RECORDING_PRESETS.map((preset) => (
                  <Button kind="secondary"
                    key={preset.label}
                    type="button"
                    onClick={() => applyRecordingPreset(preset)}
                    disabled={recording || saving}
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
              <small>
                Füllt Titel, Ground Truth und Beschreibung; alles bleibt
                bearbeitbar.
              </small>
            </fieldset>

            <label className={styles.field}>
              <span>Titel</span>
              <NativeInput
                value={name}
                onChange={(event) => setName(event.currentTarget.value)}
                placeholder="z. B. Sturz neben dem Bett"
                disabled={recording || saving}
                maxLength={120}
              />
            </label>

            <label className={styles.field}>
              <span>Erwartete Erkennung (Markdown)</span>
              <NativeTextArea
                value={expectedDetection}
                onChange={(event) =>
                  setExpectedDetection(event.currentTarget.value)
                }
                placeholder={
                  "z. B. **Sturz bestätigt**\n\nPerson liegt nach schneller Abwärtsbewegung am Boden."
                }
                disabled={recording || saving}
                rows={5}
                maxLength={8192}
              />
            </label>

            <div className={styles.expectedProbabilitySection}>
              <div className={styles.expectedProbabilityGrid}>
                <label className={styles.field}>
                  <span>Erwartete Medikamenteneinnahme (%)</span>
                  <NativeInput
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={expectedMedicationProbability}
                    onChange={(event) =>
                      setExpectedMedicationProbability(
                        clampExpectedProbability(
                          event.currentTarget.valueAsNumber,
                        ),
                      )
                    }
                    disabled={recording || saving}
                  />
                </label>
                <label className={styles.field}>
                  <span>Erwarteter Sturz (%)</span>
                  <NativeInput
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={expectedFallProbability}
                    onChange={(event) =>
                      setExpectedFallProbability(
                        clampExpectedProbability(
                          event.currentTarget.valueAsNumber,
                        ),
                      )
                    }
                    disabled={recording || saving}
                  />
                </label>
              </div>
              <Button
                type="button"
                kind="secondary"
                onClick={() => {
                  const inferred = inferExpectedProbabilities(
                    name,
                    expectedDetection,
                  );
                  setExpectedMedicationProbability(inferred.medication);
                  setExpectedFallProbability(inferred.fall);
                }}
                disabled={recording || saving}
              >
                Aus Titel und Markdown ableiten
              </Button>
            </div>

            <label className={styles.field}>
              <span>Kamera</span>
              <NativeSelect
                value={selectedDeviceId}
                onChange={(event) =>
                  setSelectedDeviceId(event.currentTarget.value)
                }
                disabled={cameraActive || cameraStarting || recording || saving}
              >
                {devices.length ? (
                  devices.map((device, index) => (
                    <option
                      key={device.deviceId || index}
                      value={device.deviceId}
                    >
                      {device.label || `Kamera ${index + 1}`}
                    </option>
                  ))
                ) : (
                  <option value="">Standardkamera</option>
                )}
              </NativeSelect>
              {cameraActive ? (
                <small>Kamera stoppen, um das Gerät zu wechseln.</small>
              ) : null}
            </label>

            <label className={styles.field}>
              <span>Notizen (optional)</span>
              <NativeTextArea
                value={notes}
                onChange={(event) => setNotes(event.currentTarget.value)}
                placeholder="Ablauf oder erwartetes Ergebnis"
                disabled={recording || saving}
                rows={4}
                maxLength={1000}
              />
            </label>
          </section>
        </div>

        {status ? (
          <div
            className={`${styles.status} ${styles[status.kind]}`}
            role={status.kind === "error" ? "alert" : "status"}
          >
            {status.text}
          </div>
        ) : null}

        <section
          id="medication-evaluation"
          className={styles.evaluationReport}
          aria-labelledby="medication-evaluation-heading"
        >
          <div className={styles.evaluationHeader}>
            <div>
              <h2 id="medication-evaluation-heading">
                Automatische Medikamenten-Evaluation
              </h2>
              <p>
                Führt alle beschrifteten Videos sequenziell durch YOLO,
                Evidenzauswahl und DeepAI und vergleicht das Ergebnis mit der
                erwarteten Erkennung.
              </p>
            </div>
            <div className={styles.evaluationActions}>
              <Button
                type="button"
                kind="primary"
                onClick={() => void runAutomatedEvaluation()}
                disabled={
                  evaluationRunning ||
                  medicationReplayProcessing ||
                  !recordings.length
                }
              >
                <AppIcon icon={IconPlayerPlayFilled} />
                {evaluationRunning
                  ? "Evaluation läuft …"
                  : "Beschriftete Videos auswerten"}
              </Button>
              <Button
                type="button"
                kind="primary"
                onClick={downloadEvaluationReport}
                disabled={!evaluationReport || evaluationRunning}
              >
                <AppIcon icon={IconFileText} />
                Markdown-Bericht
              </Button>
            </div>
          </div>

          {evaluationProgress ? (
            <div className={styles.evaluationProgress} role="status">
              <div>
                <strong>
                  Video {evaluationProgress.current} von{" "}
                  {evaluationProgress.total}
                </strong>
                <span>{evaluationProgress.title}</span>
              </div>
              <progress
                value={evaluationProgress.current}
                max={evaluationProgress.total}
              />
            </div>
          ) : null}

          {evaluationReport ? (
            <>
              <dl className={styles.evaluationMetrics}>
                <div>
                  <dt>Genauigkeit</dt>
                  <dd>
                    {evaluationReport.totals.accuracy === null
                      ? "–"
                      : `${(evaluationReport.totals.accuracy * 100).toFixed(
                          1,
                        )} %`}
                  </dd>
                </div>
                <div>
                  <dt>Bewertet</dt>
                  <dd>
                    {evaluationReport.totals.scored} /{" "}
                    {evaluationReport.totals.recordings}
                  </dd>
                </div>
                <div>
                  <dt>Richtig</dt>
                  <dd>{evaluationReport.totals.correct}</dd>
                </div>
                <div>
                  <dt>FP / FN</dt>
                  <dd>
                    {evaluationReport.totals.falsePositive} /{" "}
                    {evaluationReport.totals.falseNegative}
                  </dd>
                </div>
                <div>
                  <dt>Unklar</dt>
                  <dd>{evaluationReport.totals.inconclusive}</dd>
                </div>
                <div>
                  <dt>Ohne Label</dt>
                  <dd>{evaluationReport.totals.unlabeled}</dd>
                </div>
                <div>
                  <dt>Tokens</dt>
                  <dd>
                    {evaluationReport.totals.totalTokens.toLocaleString(
                      "de-DE",
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Kosten</dt>
                  <dd>{formatUsd(evaluationReport.totals.totalUsd)}</dd>
                </div>
              </dl>

              <div className={styles.evaluationMatrix}>
                <strong>Konfusionsmatrix</strong>
                <DataTable>
                  <thead>
                    <tr>
                      <th>Erwartet / erkannt</th>
                      <th>Einnahme</th>
                      <th>Keine Einnahme</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th>Einnahme</th>
                      <td>{evaluationReport.totals.truePositive} TP</td>
                      <td>{evaluationReport.totals.falseNegative} FN</td>
                    </tr>
                    <tr>
                      <th>Keine Einnahme</th>
                      <td>{evaluationReport.totals.falsePositive} FP</td>
                      <td>{evaluationReport.totals.trueNegative} TN</td>
                    </tr>
                  </tbody>
                </DataTable>
              </div>

              <p className={styles.evaluationLibraryHint}>
                Die Einzelergebnisse sind jetzt direkt beim jeweiligen Video in
                der lokalen Testbibliothek zu finden.
                <Anchor href="#recording-library">Zur Testbibliothek</Anchor>
              </p>
            </>
          ) : (
            <p className={styles.evaluationEmpty}>
              Noch kein Evaluationsbericht vorhanden.
            </p>
          )}
        </section>

        <section className={styles.library} aria-labelledby="recording-library">
          <div className={styles.libraryHeader}>
            <div>
              <h2 id="recording-library">Lokale Testbibliothek</h2>
              <p>
                Videos, Screenshots sowie JSON- und Markdown-Metadaten für
                spätere Szenariotests.
              </p>
            </div>
            <strong>
              {formatCount(recordings.length, "Video", "Videos")} ·{" "}
              {formatCount(
                screenshotRecordings.length,
                "Screenshot",
                "Screenshots",
              )}{" "}
              · {formatBytes(totalRecordingSize)}
            </strong>
          </div>

          <div className={styles.libraryTabs} aria-label="Medientyp auswählen">
            <Button
              type="button"
              kind="secondary"
              aria-pressed={libraryView === "videos"}
              aria-controls="recording-library-items"
              onClick={() => setLibraryView("videos")}
            >
              <AppIcon icon={IconVideo} />
              Videos
            </Button>
            <Button
              type="button"
              kind="secondary"
              aria-pressed={libraryView === "screenshots"}
              aria-controls="recording-library-items"
              onClick={() => setLibraryView("screenshots")}
            >
              <AppIcon icon={IconPhoto} />
              Screenshots
            </Button>
          </div>

          <div className={styles.libraryToolbar}>
            <label>
              <span>Testvideos durchsuchen</span>
              <NativeInput
                type="search"
                value={libraryQuery}
                onChange={(event) => setLibraryQuery(event.currentTarget.value)}
                placeholder="Video-ID, Titel, Ground Truth oder Notiz"
              />
            </label>
            <span>
              {visibleRecordings.length} von{" "}
              {libraryView === "screenshots"
                ? screenshotRecordings.length
                : recordings.length}{" "}
              sichtbar
            </span>
          </div>

          {recordingsLoading ? (
            <div className={styles.emptyLibrary}>
              Testbibliothek wird geladen …
            </div>
          ) : visibleRecordings.length ? (
            <div id="recording-library-items" className={styles.recordingList}>
              {visibleRecordings.map((item) => {
                const evaluationItem = evaluationCasesByRecordingId.get(
                  item.id,
                );
                return (
                  <article
                    key={item.id}
                    id={`recording-${item.id}`}
                    className={styles.recordingCard}
                    data-recording-id={item.id}
                    data-video-id={item.id}
                    aria-labelledby={`recording-title-${item.id}`}
                  >
                    {libraryView === "screenshots" && item.screenshotUrl ? (
                      <Anchor
                        className={styles.screenshotPreview}
                        href={item.screenshotUrl}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Screenshot ${item.name} in voller Größe öffnen`}
                      >
                        <img
                          src={item.screenshotUrl}
                          alt={`Screenshot zu ${item.name}`}
                          width={item.screenshotWidth ?? 1280}
                          height={item.screenshotHeight ?? 720}
                          loading="lazy"
                        />
                        <span>
                          <AppIcon icon={IconPhoto} />
                          Original öffnen
                        </span>
                      </Anchor>
                    ) : (
                      <video
                        src={item.videoUrl}
                        poster={item.screenshotUrl ?? undefined}
                        controls
                        muted
                        playsInline
                        preload="metadata"
                        aria-label={`Video ${item.name}, Video-ID ${item.id}`}
                      />
                    )}
                    <div className={styles.recordingDetails}>
                      <div className={styles.recordingTitle}>
                        <div>
                          <h3 id={`recording-title-${item.id}`}>{item.name}</h3>
                          <p>{formatDate(item.createdAt)}</p>
                        </div>
                        <span
                          aria-label={`Dauer ${formatDuration(
                            item.durationMs,
                          )}`}
                        >
                          {formatDuration(item.durationMs)}
                        </span>
                      </div>
                      <div
                        className={styles.recordingIdentifier}
                        aria-label={`Video-ID ${item.id}`}
                      >
                        <span>Video-ID</span>
                        <code>{item.id}</code>
                      </div>
                      {editingId === item.id ? (
                        <div className={styles.annotationEditor}>
                          <label className={styles.field}>
                            <span>Titel</span>
                            <NativeInput
                              value={editingTitle}
                              onChange={(event) =>
                                setEditingTitle(event.currentTarget.value)
                              }
                              maxLength={120}
                              disabled={updatingId === item.id}
                            />
                          </label>
                          <label className={styles.field}>
                            <span>Erwartete Erkennung (Markdown)</span>
                            <NativeTextArea
                              value={editingExpectedDetection}
                              onChange={(event) =>
                                setEditingExpectedDetection(
                                  event.currentTarget.value,
                                )
                              }
                              rows={7}
                              maxLength={8192}
                              disabled={updatingId === item.id}
                            />
                          </label>
                          <label className={styles.field}>
                            <span>Notizen</span>
                            <NativeTextArea
                              value={editingNotes}
                              onChange={(event) =>
                                setEditingNotes(event.currentTarget.value)
                              }
                              rows={4}
                              maxLength={1000}
                              disabled={updatingId === item.id}
                            />
                          </label>
                          <div className={styles.expectedProbabilitySection}>
                            <div className={styles.expectedProbabilityGrid}>
                              <label className={styles.field}>
                                <span>Erwartete Medikamenteneinnahme (%)</span>
                                <NativeInput
                                  type="number"
                                  min={0}
                                  max={100}
                                  step={1}
                                  value={editingExpectedMedicationProbability}
                                  onChange={(event) =>
                                    setEditingExpectedMedicationProbability(
                                      clampExpectedProbability(
                                        event.currentTarget.valueAsNumber,
                                      ),
                                    )
                                  }
                                  disabled={updatingId === item.id}
                                />
                              </label>
                              <label className={styles.field}>
                                <span>Erwarteter Sturz (%)</span>
                                <NativeInput
                                  type="number"
                                  min={0}
                                  max={100}
                                  step={1}
                                  value={editingExpectedFallProbability}
                                  onChange={(event) =>
                                    setEditingExpectedFallProbability(
                                      clampExpectedProbability(
                                        event.currentTarget.valueAsNumber,
                                      ),
                                    )
                                  }
                                  disabled={updatingId === item.id}
                                />
                              </label>
                            </div>
                            <Button
                              type="button"
                              kind="secondary"
                              onClick={() => {
                                const inferred = inferExpectedProbabilities(
                                  editingTitle,
                                  editingExpectedDetection,
                                );
                                setEditingExpectedMedicationProbability(
                                  inferred.medication,
                                );
                                setEditingExpectedFallProbability(
                                  inferred.fall,
                                );
                              }}
                              disabled={updatingId === item.id}
                            >
                              Aus Titel und Markdown ableiten
                            </Button>
                          </div>
                          <div className={styles.annotationActions}>
                            <Button
                              type="button"
                              kind="primary"
                              onClick={() => void saveRecordingAnnotation(item)}
                              disabled={updatingId === item.id}
                            >
                              <AppIcon icon={IconDeviceFloppy} />
                              {updatingId === item.id
                                ? "Wird gespeichert …"
                                : "Markdown speichern"}
                            </Button>
                            <Button
                              type="button"
                              kind="secondary"
                              onClick={cancelEditing}
                              disabled={updatingId === item.id}
                            >
                              <AppIcon icon={IconX} />
                              Abbrechen
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className={styles.expectedDetection}>
                          <strong>Erwartete Erkennung</strong>
                          <div className={styles.expectedProbabilities}>
                            <span>
                              Medikamenteneinnahme{" "}
                              {item.expectedMedicationProbability} %
                            </span>
                            <span>Sturz {item.expectedFallProbability} %</span>
                          </div>
                          <p>
                            {item.expectedDetection ||
                              "Noch nicht beschrieben."}
                          </p>
                        </div>
                      )}
                      {item.notes ? (
                        <p className={styles.notes}>{item.notes}</p>
                      ) : null}
                      {libraryView === "videos" ? (
                        evaluationItem ? (
                          renderRecordingEvaluation(evaluationItem, item)
                        ) : item.lastMedicationTest ? (
                          <div className={styles.medicationTestResult}>
                            <strong>Letzter Medikamenten-Test</strong>
                            {(() => {
                              const confidence = medicationTestConfidence(
                                item.lastMedicationTest,
                              );
                              return confidence ? (
                                <div className={styles.testConfidence}>
                                  <strong>{confidence.percentage} %</strong>
                                  <span>{confidence.source}</span>
                                </div>
                              ) : (
                                <div className={styles.testConfidence}>
                                  <strong>–</strong>
                                  <span>Konfidenz nicht verfügbar</span>
                                </div>
                              );
                            })()}
                            <p>
                              {formatDate(item.lastMedicationTest.testedAt)} ·{" "}
                              {medicationTestStatusLabel(
                                item.lastMedicationTest.status,
                              )}
                            </p>
                            <p>
                              <strong>Schlussfolgerung:</strong>{" "}
                              {item.lastMedicationTest.conclusion}
                            </p>
                            <p>{item.lastMedicationTest.summary}</p>
                            {item.lastMedicationTest.verification ? (
                              <>
                                <p>
                                  <strong>Objektfluss:</strong> Organizer{" "}
                                  {item.lastMedicationTest.verification
                                    .organizerRecognized
                                    ? "erkannt"
                                    : "nicht erkannt"}
                                  {" · "}Entnahme{" "}
                                  {item.lastMedicationTest.verification
                                    .extractionObserved
                                    ? "sichtbar"
                                    : "verdeckt/nicht sichtbar"}
                                  {" · "}Mundkontakt{" "}
                                  {item.lastMedicationTest.verification
                                    .mouthContactObserved
                                    ? "ja"
                                    : "nein"}
                                  {" · "}gleiche Hand{" "}
                                  {
                                    item.lastMedicationTest.verification
                                      .sameHandContinuity
                                  }{" "}
                                  %
                                  {item.lastMedicationTest.verification
                                    .discardObserved
                                    ? " · Wegwerfen erkannt"
                                    : ""}
                                </p>
                                {item.lastMedicationTest.verification
                                  .contradictoryEvidence.length ? (
                                  <p>
                                    <strong>Widersprüche:</strong>{" "}
                                    {item.lastMedicationTest.verification.contradictoryEvidence.join(
                                      " · ",
                                    )}
                                  </p>
                                ) : null}
                              </>
                            ) : null}
                            {item.lastMedicationTest.failureReason ? (
                              <p className={styles.inlineTestFailure}>
                                Fehler in „
                                {medicationTestFailureStageLabel(
                                  item.lastMedicationTest.failureStage,
                                )}
                                “: {item.lastMedicationTest.failureReason}
                              </p>
                            ) : null}
                            <span>
                              {item.lastMedicationTest.capturedFrames} Frames ·{" "}
                              {item.lastMedicationTest.yoloAnalyzedFrames} YOLO
                              ·{" "}
                              {item.lastMedicationTest.aiUsage
                                ? `${
                                    item.lastMedicationTest.aiUsage.totalTokens
                                  } Tokens · ${formatUsd(
                                    item.lastMedicationTest.aiUsage.totalUsd,
                                  )}`
                                : "ohne AI-Verifikation"}
                            </span>
                            {item.lastMedicationTest.diagnostics ? (
                              <span>
                                {
                                  item.lastMedicationTest.diagnostics
                                    .storedFrames
                                }{" "}
                                Diagnoseframes gespeichert ·{" "}
                                {
                                  item.lastMedicationTest.diagnostics
                                    .personDetectedFrames
                                }{" "}
                                mit Person
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <p className={styles.evaluationEmpty}>
                            Noch keine automatische Auswertung für dieses Video.
                          </p>
                        )
                      ) : null}
                      <dl className={styles.metadata}>
                        <div>
                          <dt>Größe</dt>
                          <dd>
                            {formatBytes(
                              libraryView === "screenshots"
                                ? item.screenshotSizeBytes ?? 0
                                : item.sizeBytes,
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt>Auflösung</dt>
                          <dd>
                            {(
                              libraryView === "screenshots"
                                ? item.screenshotWidth && item.screenshotHeight
                                : item.width && item.height
                            )
                              ? libraryView === "screenshots"
                                ? `${item.screenshotWidth} × ${item.screenshotHeight}`
                                : `${item.width} × ${item.height}`
                              : "Unbekannt"}
                          </dd>
                        </div>
                      </dl>
                      <div className={styles.recordingActions}>
                        <Button
                          type="button"
                          kind="primary"
                          onClick={() => void runMedicationReplay(item)}
                          disabled={
                            evaluationRunning ||
                            medicationReplayProcessing ||
                            updatingId === item.id
                          }
                        >
                          <AppIcon icon={IconPlayerPlayFilled} />
                          {medicationReplayRecordingId === item.id &&
                          medicationReplayProcessing
                            ? "Einzeltest läuft …"
                            : item.lastMedicationTest
                            ? "Einzeltest erneut ausführen"
                            : "Einzeltest ausführen"}
                        </Button>
                        <Button
                          type="button"
                          kind="secondary"
                          onClick={() => editRecording(item)}
                          disabled={
                            updatingId === item.id || editingId === item.id
                          }
                        >
                          <AppIcon icon={IconPencil} />
                          Details bearbeiten
                        </Button>
                        <Button
                          type="button"
                          kind="secondary"
                          onClick={() => downloadAnnotation(item)}
                          disabled={!item.annotationUrl}
                        >
                          <AppIcon icon={IconFileText} />
                          Markdown
                        </Button>
                        <Button
                          type="button"
                          kind="primary"
                          onClick={() =>
                            libraryView === "screenshots"
                              ? downloadScreenshot(item)
                              : downloadRecording(item)
                          }
                          aria-label={`${
                            libraryView === "screenshots"
                              ? "Screenshot"
                              : "Video"
                          } ${item.name} herunterladen`}
                        >
                          <AppIcon icon={IconDownload} />
                          {libraryView === "screenshots"
                            ? "Screenshot herunterladen"
                            : "Video herunterladen"}
                        </Button>
                        <Button
                          type="button"
                          kind="danger"
                          onClick={() => void deleteRecording(item)}
                          disabled={deletingId === item.id}
                          aria-label={`${item.name} löschen`}
                        >
                          <AppIcon icon={IconTrash} />
                          {deletingId === item.id
                            ? "Wird gelöscht …"
                            : "Löschen"}
                        </Button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className={styles.emptyLibrary}>
              <AppIcon icon={libraryView === "screenshots" ? IconPhoto : IconVideo} />
              <span>
                {libraryQuery.trim()
                  ? "Keine passenden Testvideos gefunden."
                  : libraryView === "screenshots"
                  ? "Noch keine Screenshots lokal gespeichert."
                  : "Noch keine Videos lokal gespeichert."}
              </span>
            </div>
          )}
        </section>

        <DetectionLiveLog
          open={medicationReplaySidebarOpen}
          entries={medicationReplayLogs}
          flow={DETECTION_FLOWS.medicationIntake}
          run={medicationReplayRun}
          scanning={medicationReplayCapturing}
          processing={medicationReplayProcessing}
          capturedFrames={medicationReplayCapturedFrames}
          frame={medicationReplayFrame}
          evidenceFrames={medicationReplayEvidenceFrames}
          result={medicationReplayResult}
          naturalWidth={medicationReplayDimensions.width}
          naturalHeight={medicationReplayDimensions.height}
          onClear={() => setMedicationReplayLogs([])}
          onClose={() => setMedicationReplaySidebarOpen(false)}
        />
      </div>
    </SettingsPagePanel>
  );
}
