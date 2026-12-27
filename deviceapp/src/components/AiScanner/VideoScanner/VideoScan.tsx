import { CONTINUOUS_SAMPLE_MS, continuousEvidenceLimit, type PoseIntakeFrame } from "../../MedicationIntake/continuousIntakeObservation";
import { getCameraUserMedia } from "@/lib/cameraActivity";
import { useDeviceAddressMode } from "@/components/DeviceAddress/context";
import { useIntakeBackground } from "../../MedicationIntake/useIntakeBackground";
import { measurePipelineStep } from "../../MedicationIntake/pipelineTiming";
import { useAppTimeZone } from "@/lib/useAppTimeZone";
import { readSelectedCamera, selectCamera } from "@/lib/cameraControl";
import { generateIntakePreviews, prepareIntakeBackground } from "../../MedicationIntake/generateIntakePreviews";
import { buildIntakeDiagnostics } from "../../MedicationIntake/intakeDiagnostics";
import { useMedicationIntake } from "../../MedicationIntake/useMedicationIntake";
import { recognizedIntake, IntakeObservationError, PRE_ROLL_MS } from "../../MedicationIntake/intakeObservation";
import React, { useContext, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import classNames from "classnames";
import { InlineLoading } from "@/components/DeviceUI";
import {
  useAnalyzeVideoMutation,
  useAnalyzeYoloMutation,
  useLogAiResultMutation,
} from "@/store/aiApi";
import { useCreateCalendarEntryMutation } from "@/store/calendarApi";
import { runtimeConfig } from "@/lib/runtimeConfig";
import { getDeviceCredential, pairedDeviceHeaders } from "@/lib/devicePairing";
import {
  buildDetectionEvent,
  configuredDetectionFlows,
  createDetectionRun,
  deepAiEvidenceLimitForAttempt,
  DETECTION_DEVELOPER_TEST_EVENT,
  MAX_DEEPAI_VERIFICATION_ATTEMPTS,
  shouldPauseFlow,
  verificationReviewReason,
  type DetectionAiUsage,
  type DetectionRun,
  type VerificationReviewReason,
} from "@/lib/backgroundDetection";
import { DeviceDataContext } from "../../DeviceData";
import { useGlobal } from "../../Wrapper/GlobalProvider";
import { useVideoCall } from "../../VideoCall";
import {
  type PauseCameraEventDetail,
  VIDEO_CALL_PAUSE_CAMERA_EVENT,
  VIDEO_CALL_RESUME_CAMERA_EVENT,
} from "../../VideoCall/mediaSession";
import { cropFromImage, loadImage } from "./cropImage";
import {
  type DetectionDiagnosticFrame,
  type DetectionLogEntry,
  type DetectionLogLevel,
} from "./DetectionLiveLog";
import ScenarioControls from "./ScenarioControls";
import ScenarioPanel from "./ScenarioPanel";
import useVideoScanSettingsContent from "./useVideoScanSettingsContent";
import {
  anonymizedSvgForDetections,
  compositeBaseAndSvgToPng,
} from "./videoScan.anonymize";
import {
  IntakeFrameScore,
  selectLikelyIntakeFrames,
} from "./videoScan.intakeFrames";
import { selectLikelyFallFrames } from "./videoScan.fallFrames";
import { getFallFrameScore } from "./videoScan.fallFrames";
import {
  selectEvidenceFrames,
  type SelectedEvidenceFrame,
} from "./evidenceFrameSelector";
import {
  expandMedicationEvidenceSelection,
  resolveMedicationEvidenceFrame,
  selectMedicationEvidenceFrames,
  medicationSceneCandidateIndices,
} from "./medicationEvidenceFrames";
import styles from "./videoScan.module.scss";
import {
  COMPANION_SCENARIO_CONFIRM_INTAKE_EVENT,
  COMPANION_SCENARIO_START_EVENT,
  publishCompanionScenarioState,
  type CompanionScenarioConfirmIntakeDetail,
  type CompanionScenarioStartDetail,
} from "../../CompanionBridge/events";
import {
  DeepAiDetectMode,
  formatNextIntakeDateTime,
  SCENARIO_TEXT,
  ScenarioId,
} from "./videoScan.shared";

const MAX_DETECTION_LOG_ENTRIES = 120;

type DeepAiVerificationResult = Record<string, unknown> & {
  probability?: number;
  tookMedication?: boolean;
  needsMoreImages?: boolean;
  aiUsage?: DetectionAiUsage;
};

function readableError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === "string" ? error : "Unbekannter Fehler";
}

function resolutionDimensions(
  resolution: "640x480" | "1280x720" | "1920x1080",
) {
  const [width, height] = resolution.split("x").map(Number);
  return { width, height };
}

function combinedAiUsage(
  first: DetectionAiUsage | undefined,
  second: DetectionAiUsage | undefined,
): DetectionAiUsage | undefined {
  if (!first) return second;
  if (!second) return first;

  return {
    ...second,
    inputTokens: first.inputTokens + second.inputTokens,
    cachedInputTokens: first.cachedInputTokens + second.cachedInputTokens,
    outputTokens: first.outputTokens + second.outputTokens,
    reasoningTokens: first.reasoningTokens + second.reasoningTokens,
    totalTokens: first.totalTokens + second.totalTokens,
    cost: {
      ...second.cost,
      inputUsd: first.cost.inputUsd + second.cost.inputUsd,
      cachedInputUsd: first.cost.cachedInputUsd + second.cost.cachedInputUsd,
      outputUsd: first.cost.outputUsd + second.cost.outputUsd,
      totalUsd: first.cost.totalUsd + second.cost.totalUsd,
    },
  };
}

function compactDetectionResult(
  result: Record<string, unknown> | null,
): Record<string, unknown> | null {
  if (!result) return null;
  const keys = [
    "probability",
    "tookMedication",
    "fallDetected",
    "needsMoreImages",
    "reason",
    "answer",
    "conclusion",
    "summary",
    "status",
  ];
  return Object.fromEntries(
    keys.flatMap((key) =>
      Object.hasOwn(result, key) ? [[key, result[key]]] : [],
    ),
  );
}

function scenarioPhase(input: {
  activeScenario: ScenarioId | null;
  latestStatus?: string;
  processing: boolean;
  scanning: boolean;
  error: string | null;
}) {
  if (!input.activeScenario) return "idle" as const;
  if (input.error) return "failed" as const;
  const status = input.latestStatus?.toLowerCase() || "";
  if (status.startsWith("scenario starts in ")) return "scheduled" as const;
  if (
    status === "finish" ||
    status === "chat finished" ||
    status === "above 50%" ||
    status === "below 50%" ||
    status === "fall detected" ||
    status === "no fall detected"
  ) {
    return "completed" as const;
  }
  if (input.processing || input.scanning || input.activeScenario) {
    return "running" as const;
  }
  return "idle" as const;
}

function chatStatus(controller: {
  conclusion: string | null;
  isConnecting: boolean;
  isWaiting: boolean;
  isAssistantTurnActive: boolean;
  isSpeaking: boolean;
  isRecording: boolean;
  error: string | null;
}): string {
  if (controller.error) return "error";
  if (controller.conclusion) return "completed";
  if (controller.isConnecting) return "connecting";
  if (controller.isWaiting) return "waiting";
  if (controller.isAssistantTurnActive) return "assistant-speaking";
  if (controller.isSpeaking) return "user-speaking";
  if (controller.isRecording) return "listening";
  return "ready";
}

const DetectionLiveLog = React.lazy(() => import("./DetectionLiveLog"));
const MedicationIntakeDemoView = React.lazy(() => import("./MedicationIntakeDemoView"));

type VideoScannerProps = {
  mode?: "scenarios" | "intake-demo";
};

export default function VideoScanner({ mode = "scenarios" }: VideoScannerProps) {
  const addressMode = useDeviceAddressMode();
  const { timeZone } = useAppTimeZone();
  const isIntakeDemo = mode === "intake-demo";
  const [intakeCaptureCameraOwned, setIntakeCameraOwned] = useState(false);
  const [backgroundCameraOwned, setBackgroundCameraOwned] = useState(false);
  const intakeCameraOwned = intakeCaptureCameraOwned || backgroundCameraOwned;
  const backgroundCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const intakeCameraOwnedRef = useRef(false);
  intakeCameraOwnedRef.current = intakeCameraOwned;
  const scheduledResultRef = useRef<DeepAiVerificationResult | null>(null);
  const scheduledAnalysisRef = useRef(false);
  const continuousAnalysisRef = useRef(false);
  const scheduledCupRemovedAtRef = useRef<string | null>(null);
  const scheduledTestRef = useRef(false);
  const aiLogDeviceId = getDeviceCredential()?.deviceId || runtimeConfig.avatarMedikiDeviceId;
  const SCENARIO_START_DELAY_SECONDS = 30;
  const WAITING_FOR_INTAKE_LED_PAYLOAD = {
    led: Array.from({ length: 28 }, (_, index) => [
      index + 1,
      index === 18 ? 100 : 0,
    ]),
    timeout: 30,
  } as const;
  const [videoInputDevices, setVideoInputDevices] = useState<any>([]);
  const [scanError, setScanError] = useState<boolean>();
  const [loading, setLoading] = useState<any>(true);
  const [cameraEnabled, setCameraEnabled] = useState<boolean>(false);
  const [selectedCameraDeviceId, setSelectedCameraDeviceId] =
    useState<string>();
  const [deepAiDetect, setDeepAiDetect] = useState<DeepAiDetectMode>("intake");
  const [autoMode, setAutoMode] = useState<boolean>(false);
  const [recordings, setRecordings] = useState<any>([]);
  const [croppedRecordings, setCroppedRecordings] = useState<any>([]);
  const [anonymize, setAnonymize] = useState<boolean>(false);
  const [longExposureDataUrl, setLongExposureDataUrl] = useState<string | null>(
    null,
  );
  const [anonymizedImages, setAnonymizedImages] = useState<string[]>([]);
  const [anonymizedImagesLoading, setAnonymizedImagesLoading] =
    useState<boolean>(false);
  const [selectedDeepAiFrameIndices, setSelectedDeepAiFrameIndices] = useState<
    number[]
  >([]);
  const [intakeFrameScores, setIntakeFrameScores] = useState<
    IntakeFrameScore[]
  >([]);
  const [activeScenario, setActiveScenario] = useState<ScenarioId | null>(null);
  const [scenarioStatusItems, setScenarioStatusItems] = useState<string[]>([]);
  const [scenarioChatHint, setScenarioChatHint] = useState<string>();
  const [chatAutoStartSignal, setChatAutoStartSignal] = useState<number>(0);
  const [delayScenarioStart, setDelayScenarioStart] = useState<boolean>(false);
  const [showMedicationOverview, setShowMedicationOverview] =
    useState<boolean>(false);
  const [scannerDimensions, setScannerDimensions] = useState<any>({
    width: 640,
    height: 480,
    facingMode: "portrait",
  });
  const [timer, setTimer] = useState(0);
  const [scanning, setScanning] = useState(false);
  const scheduledDiagnosticsRef = useRef<{ logs: DetectionLogEntry[]; analysis: any[]; scores: IntakeFrameScore[]; selectedIndices: number[]; selections: SelectedEvidenceFrame[] } | null>(null);
  const [detectionLogs, setDetectionLogs] = useState<DetectionLogEntry[]>([]);
  const [detectionSidebarOpen, setDetectionSidebarOpen] = useState(false);
  const [diagnosticFrame, setDiagnosticFrame] =
    useState<DetectionDiagnosticFrame | null>(null);
  const [deepAiEvidenceFrames, setDeepAiEvidenceFrames] = useState<
    DetectionDiagnosticFrame[]
  >([]);
  const [diagnosticRun, setDiagnosticRun] = useState<DetectionRun | null>(null);
  const [diagnosticResult, setDiagnosticResult] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [completedDeepAiVerification, setCompletedDeepAiVerification] =
    useState<{
      result: Record<string, unknown>;
      detectMode: DeepAiDetectMode;
    } | null>(null);
  const [intakeDemoStarted, setIntakeDemoStarted] = useState(false);
  const [intakeDemoAnalyzing, setIntakeDemoAnalyzing] = useState(false);
  const [intakeDemoError, setIntakeDemoError] = useState<string | null>(null);

  const appendDetectionLog = React.useCallback(
    (
      stage: string,
      message: string,
      level: DetectionLogLevel = "info",
      details?: DetectionLogEntry["details"],
    ) => {
      const timestamp = new Date().toISOString();
      const id = `${timestamp}-${Math.random().toString(36).slice(2)}`;
      scheduledDiagnosticsRef.current?.logs.push({ id, timestamp, level, stage, message, details });
      setDetectionLogs((currentEntries) =>
        [
          ...currentEntries,
          { id, timestamp, level, stage, message, details },
        ].slice(-MAX_DETECTION_LOG_ENTRIES),
      );
    },
    [],
  );

  const scale = 0.8;
  const increment = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const longCanvasRef = useRef<HTMLCanvasElement>(null);
  const currentDeviceDataRef = useRef<any>(null);
  const cameraRequestIdRef = useRef(0);
  const cameraNeededRef = useRef(false);
  const changeDeviceRef = useRef<
    (event: React.ChangeEvent<HTMLSelectElement>) => void
  >(() => {});
  const enableCameraRef = useRef<() => Promise<void> | void>(() => {});
  const disableCameraRef = useRef<() => Promise<void> | void>(() => {});
  const generateAnonymizedImagesRef = useRef<() => Promise<void> | void>(
    () => {},
  );
  const toggleScanRef = useRef<() => void>(() => {});
  const loadDeepAiRef = useRef<() => Promise<void> | void>(() => {});
  const voiceChatConclusionRef = useRef<(conclusionText?: string) => void>(
    () => {},
  );
  const voiceChatSessionStateChangeRef = useRef<(state: string) => void>(
    () => {},
  );
  const autoModeRef = useRef(false);
  const recordingsRef = useRef<string[]>([]);
  const recordingTimestampsRef = useRef<string[]>([]);
  const captureFailureCountRef = useRef(0);
  const selectedEvidenceRef = useRef<SelectedEvidenceFrame[]>([]);
  const preparedEvidenceRef = useRef<string[]>([]);
  const yoloEvidencePreparationRef = useRef<{
    analysis: any[];
    sourceRecordings: string[];
    detectMode: DeepAiDetectMode;
  } | null>(null);
  const activeDetectionRunRef = useRef<DetectionRun | null>(null);
  const pendingDetectionRunRef = useRef<DetectionRun | null>(null);
  const startDetectionRunRef = useRef<(run: DetectionRun) => void>(() => {});
  const medicationYoloQueueRef = useRef<
    Array<{
      image: string;
      capturedAt: string;
      frameIndex: number;
    }>
  >([]);
  const medicationYoloAnalysisRef = useRef<any[]>([]);
  const medicationYoloChainRef = useRef<Promise<void>>(Promise.resolve());
  const medicationYoloBatchCountRef = useRef(0);
  const liveBestIntakeScoreRef = useRef(-1);
  const fallMonitorFramesRef = useRef<
    Array<{
      image: string;
      capturedAt: string;
      analysis: any;
      score: number;
    }>
  >([]);
  const fallMonitorBusyRef = useRef(false);
  const fallCandidateCountRef = useRef(0);
  const fallCooldownUntilRef = useRef(0);
  const fallPausedByRunRef = useRef<string | null>(null);
  const fallDeveloperTestRunRef = useRef<DetectionRun | null>(null);
  const fallDeveloperTestStatsRef = useRef<{
    runId: string;
    sampledFrames: number;
    highestYoloScore: number;
  } | null>(null);
  const scenarioTimerIds = useRef<number[]>([]);
  const waitingForIntakeTimeRequestId = useRef(0);
  const activeScenarioRef = useRef<ScenarioId | null>(null);
  const resumeCameraAfterCallRef = useRef(false);
  const cameraPausedForCallRef = useRef(false);
  const startIntakeDeveloperTestRef = useRef<() => void>(() => {});
  const startRemoteScenarioRef = useRef<
    (scenarioId: ScenarioId, delayed: boolean) => void
  >(() => {});
  const confirmRemoteScenarioIntakeRef = useRef<() => boolean>(() => false);
  const intakeDemoFinishInProgressRef = useRef(false);

  const {
    setGlobalInfo,
    globalSettings,
    setSettingsImageAnalysisContent,
    setSettingsCameraContent,
    setCameraActive,
    setVoiceChatController,
    setSettingsDeepAiResult,
    intakeTimes,
    activeIntakeTime,
    setActiveIntakeTime,
    setIntakeTimes,
    todayEntries,
    patientId,
    voiceChatController: liveVoiceChatController,
  } = useGlobal();
  const { mockIncomingCall } = useVideoCall();

  const lowPerformanceMode = Boolean(globalSettings?.lowPerformanceMode);
  const intakeDetectionEnabled =
    globalSettings?.intakeDetectionEnabled === true;
  const intakeWithoutAnaboxTrigger = globalSettings?.intakeWithoutAnaboxTrigger === true;
  const fallDetectionEnabled = globalSettings?.fallDetectionEnabled === true && !intakeCaptureCameraOwned;
  const detectionFlows = useMemo(
    () => configuredDetectionFlows(globalSettings?.detectionDeveloperSettings),
    [globalSettings?.detectionDeveloperSettings],
  );
  const medicationFlow = useMemo(
    () =>
      isIntakeDemo
        ? { ...detectionFlows.medicationIntake, observationMs: 10_000 }
        : detectionFlows.medicationIntake,
    [detectionFlows.medicationIntake, isIntakeDemo],
  );
  const intakePersonTracking = {
    enabled: medicationFlow.intakeTracking?.enabled === true,
  };
  const fallFlow = detectionFlows.fall;
  const YOLO_RECORDING_DURATION_SECONDS = medicationFlow.observationMs / 1000;
  const YOLO_RECORDING_FRAMES_PER_SECOND =
    1000 / medicationFlow.sampleIntervalMs;
  const YOLO_RECORDING_INTERVAL_MS = medicationFlow.sampleIntervalMs;
  const YOLO_RECORDING_TOTAL_FRAMES = Math.round(
    medicationFlow.observationMs / medicationFlow.sampleIntervalMs,
  );
  const naturalHeight = scannerDimensions.height || 192;
  const naturalWidth = scannerDimensions.width || 256;
  const naturalHeightScale = naturalHeight * scale;
  const naturalWidthScale = naturalWidth * scale;
  const elapsedRecordingSeconds = timer / YOLO_RECORDING_FRAMES_PER_SECOND;
  const [
    rawYoloAnalysis,
    { data: aiResult, isLoading: aiLoading, reset: resetYoloAnalysis },
  ] = useAnalyzeYoloMutation();
  const [
    rawDeepAiAnalysis,
    {
      data: deepAiResult,
      isLoading: deepAiLoading,
      reset: resetDeepAiAnalysis,
    },
  ] = useAnalyzeVideoMutation();
  const runYoloAnalysis = (input: Parameters<typeof rawYoloAnalysis>[0]) => ({
    unwrap: () =>
      measurePipelineStep(
        "YOLO",
        () => rawYoloAnalysis(input).unwrap(),
        appendDetectionLog,
        { frames: input.images.length }
      ),
  });
  const runDeepAiAnalysis = (
    input: Parameters<typeof rawDeepAiAnalysis>[0]
  ) => ({
    unwrap: () =>
      measurePipelineStep(
        "DeepAI",
        () => rawDeepAiAnalysis(input).unwrap(),
        appendDetectionLog,
        {
          frames: input.images.length,
          focus: input.verificationFocus || "standard",
        }
      ),
  });
  const [logAiResult] = useLogAiResultMutation();
  const getScenarioDetectMode = (
    scenarioId: ScenarioId | null,
  ): DeepAiDetectMode => (scenarioId === "scenario7" ? "fall" : "intake");
  const getCurrentDeepAiDetect = (): DeepAiDetectMode =>
    activeScenarioRef.current
      ? getScenarioDetectMode(activeScenarioRef.current)
      : deepAiDetect;
  const getAnalysisTitle = (detectMode: DeepAiDetectMode) =>
    detectMode === "fall"
      ? "Sturz wird analysiert..."
      : "Einnahme wird analysiert...";

  useEffect(() => {
    setCameraActive(cameraEnabled);

    return () => {
      setCameraActive(false);
    };
  }, [cameraEnabled, setCameraActive]);

  useEffect(() => {
    const pauseCameraForCall = (event: Event) => {
      const detail = (event as CustomEvent<PauseCameraEventDetail>).detail;
      if (!detail) return;

      detail.claimed = true;
      cameraPausedForCallRef.current = true;
      resumeCameraAfterCallRef.current = Boolean(videoRef.current?.srcObject);
      Promise.resolve(disableCameraRef.current()).finally(detail.complete);
    };

    const resumeCameraAfterCall = () => {
      cameraPausedForCallRef.current = false;
      if (!resumeCameraAfterCallRef.current) return;
      resumeCameraAfterCallRef.current = false;
      void enableCameraRef.current();
    };

    window.addEventListener(VIDEO_CALL_PAUSE_CAMERA_EVENT, pauseCameraForCall);
    window.addEventListener(
      VIDEO_CALL_RESUME_CAMERA_EVENT,
      resumeCameraAfterCall,
    );

    return () => {
      window.removeEventListener(
        VIDEO_CALL_PAUSE_CAMERA_EVENT,
        pauseCameraForCall,
      );
      window.removeEventListener(
        VIDEO_CALL_RESUME_CAMERA_EVENT,
        resumeCameraAfterCall,
      );
    };
  }, []);

  useEffect(() => {
    return () => {
      if (increment.current) {
        window.clearInterval(increment.current);
        increment.current = null;
      }
      void stopReader();
    };
    // Stop the stream only when the scanner unmounts.
  }, []);

  async function stopReader() {
    cameraNeededRef.current = false;
    cameraRequestIdRef.current += 1;
    const videoElement = videoRef.current;
    if (videoElement && videoElement.srcObject) {
      const mediaStream = videoElement.srcObject as MediaStream;
      mediaStream.getTracks().forEach((track) => track.stop());
      videoElement.srcObject = null;
    }

    currentDeviceDataRef.current = null;
    setCameraEnabled(false);
    setLoading(false);
  }

  async function startReader(videoId?: any, resolution = fallFlow.resolution) {
    cameraNeededRef.current = true;
    const requestId = cameraRequestIdRef.current + 1;
    cameraRequestIdRef.current = requestId;
    try {
      appendDetectionLog("Kamera", "Kamera wird gestartet.", "info", {
        requestedDevice: videoId || selectedCameraDeviceId || "default",
        requestedResolution: resolution,
      });
      setLoading(true);
      setScanError(false);
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoDevices = devices.filter(
        (device) => device.kind === "videoinput",
      );

      setVideoInputDevices(videoDevices);

      if (
        requestId !== cameraRequestIdRef.current ||
        !cameraNeededRef.current
      ) {
        return;
      }

      if (canvasRef.current) {
        const ctx = canvasRef.current.getContext("2d");
        if (ctx) {
          ctx.clearRect(
            0,
            0,
            scannerDimensions.width,
            scannerDimensions.height,
          );
        }

        const nextVideoId =
          videoId || readSelectedCamera() || videoDevices[0]?.deviceId;
        const currentDeviceData = await streamVideo(nextVideoId, resolution);
        currentDeviceDataRef.current = currentDeviceData;
        await decodeNow(currentDeviceData, requestId);
      }
    } catch (error) {
      appendDetectionLog(
        "Kamera",
        "Kamera konnte nicht gestartet werden.",
        "error",
        {
          error: readableError(error),
        },
      );
      cameraNeededRef.current = false;
      setScanError(true);
      setCameraEnabled(false);
      setLoading(false);
    }
  }

  async function streamVideo(
    videoId: string | undefined,
    resolution: typeof fallFlow.resolution,
  ) {
    const size = lowPerformanceMode
      ? { width: 640, height: 480 }
      : resolutionDimensions(resolution);

    if (videoId) {
      return { video: { deviceId: { exact: videoId }, ...size } };
    }

    return { video: size };
  }

  // Reuse the latest camera settings without restarting a stream on every render.
  const startFallCamera = useEffectEvent(() => startReader(undefined, fallFlow.resolution));

  useEffect(() => {
    if (!fallDetectionEnabled) {
      const intakeObservationActive =
        activeDetectionRunRef.current?.flow.type === "medication_intake" &&
        scanning;
      if (!intakeObservationActive && !intakeCameraOwned) {
        if (videoRef.current?.srcObject || cameraNeededRef.current) {
          appendDetectionLog(
            "Kamera",
            "Kamera wird beendet: Keine Hintergrund-Sturzerkennung aktiv.",
            "info",
          );
        }
        void stopReader();
      }
      return;
    }

    if (
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === "function"
    ) {
      cameraNeededRef.current = true;
      if (!videoRef.current?.srcObject) {
        void startFallCamera();
      }
      return;
    }

    alert("getUserMedia not supported");
  }, [appendDetectionLog, fallDetectionEnabled, scanning, intakeCameraOwned]);

  useEffect(() => {
    const currentSize = currentDeviceDataRef.current?.video;
    const desiredSize = lowPerformanceMode
      ? { width: 640, height: 480 }
      : resolutionDimensions(fallFlow.resolution);
    const intakeRunActive =
      activeDetectionRunRef.current?.flow.type === "medication_intake";
    const resolutionAlreadyApplied =
      currentSize?.width === desiredSize.width &&
      currentSize.height === desiredSize.height;

    if (
      !videoRef.current?.srcObject ||
      !currentSize ||
      intakeRunActive ||
      resolutionAlreadyApplied
    ) {
      return;
    }

    appendDetectionLog(
      "Kamera",
      "Kamera wird für die geänderte Sturzerkennungs-Auflösung neu gestartet.",
      "info",
      { requestedResolution: fallFlow.resolution },
    );
    void (async () => {
      await stopReader();
      await startFallCamera();
    })();
  }, [appendDetectionLog, fallFlow.resolution, lowPerformanceMode]);

  function changeDevice(event: React.ChangeEvent<HTMLSelectElement>) {
    const videoId = event.target.value;
    void selectCamera(videoId).then(() => {
      setSelectedCameraDeviceId(videoId);
      void stopReader();
      void startReader(videoId);
    }).catch(() => setScanError(true));
  }

  const captureFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const currentDeviceData = currentDeviceDataRef.current;
    if (!video || !canvas || !currentDeviceData || video.readyState < 2) {
      return null;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.drawImage(
      video,
      0,
      0,
      currentDeviceData.video.width,
      currentDeviceData.video.height,
      0,
      0,
      currentDeviceData.video.width * scale,
      currentDeviceData.video.height * scale,
    );

    return canvas.toDataURL("image/jpeg", 0.84);
  };

  const flushMedicationYoloBatch = () => {
    const flow = medicationFlow;
    const batch = medicationYoloQueueRef.current.splice(0, flow.yoloBatchSize);
    if (!batch.length) return;

    const batchNumber = medicationYoloBatchCountRef.current + 1;
    medicationYoloBatchCountRef.current = batchNumber;
    medicationYoloChainRef.current = medicationYoloChainRef.current.then(
      async () => {
        try {
          const data = await runYoloAnalysis({
            images: batch.map(({ image }) => image),
            detect: "yolo",
          }).unwrap();
          const analysis = data.analysis || [];
          batch.forEach((frame, index) => {
            medicationYoloAnalysisRef.current[frame.frameIndex] = analysis[
              index
            ] || {
              imageIndex: frame.frameIndex,
              error: "YOLO returned no result for frame",
            };
          });

          const batchScores = selectLikelyIntakeFrames(analysis, 1, {
            sampleIntervalMs: flow.sampleIntervalMs * flow.yoloFrameStride,
            personTracking: intakePersonTracking,
          }).frameScores;
          const best = batchScores.reduce<IntakeFrameScore | null>(
            (currentBest, score) =>
              !currentBest || score.score > currentBest.score
                ? score
                : currentBest,
            null,
          );
          if (best && best.score >= liveBestIntakeScoreRef.current) {
            liveBestIntakeScoreRef.current = best.score;
            const source = batch[best.frameIndex];
            if (source) {
              setDiagnosticFrame({
                image: source.image,
                frameIndex: source.frameIndex,
                capturedAt: source.capturedAt,
                detections: analysis[best.frameIndex]?.detections || [],
                label: "Bisher relevantester Intake-Frame mit YOLO-Overlay",
                details: {
                  phase: "laufende lokale YOLO-Analyse",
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
                },
              });
            }
          }

          if (batchNumber === 1 || batchNumber % 10 === 0) {
            appendDetectionLog(
              "YOLO",
              `${batchNumber} lokale YOLO-Batches verarbeitet.`,
              "info",
              {
                batchSize: batch.length,
                analyzedFrames:
                  medicationYoloAnalysisRef.current.filter(Boolean).length,
              },
            );
          }
        } catch (error) {
          batch.forEach((frame) => {
            medicationYoloAnalysisRef.current[frame.frameIndex] = {
              imageIndex: frame.frameIndex,
              error: readableError(error),
            };
          });
          appendDetectionLog(
            "YOLO",
            `Lokaler YOLO-Batch ${batchNumber} fehlgeschlagen.`,
            "error",
            { batchSize: batch.length, error: readableError(error) },
          );
        }
      },
    );
  };

  const queueMedicationYoloFrame = (input: {
    image: string;
    capturedAt: string;
    frameIndex: number;
  }) => {
    medicationYoloQueueRef.current.push(input);
    if (medicationYoloQueueRef.current.length >= medicationFlow.yoloBatchSize) {
      flushMedicationYoloBatch();
    }
  };

  const scanFrame = () => {
    const flow = activeDetectionRunRef.current?.flow || medicationFlow;
    const targetFrames = Math.max(
      1,
      Math.round(flow.observationMs / flow.sampleIntervalMs),
    );
    const image = captureFrame();
    if (!image) {
      captureFailureCountRef.current += 1;
      if (
        captureFailureCountRef.current === 1 ||
        captureFailureCountRef.current % 10 === 0
      ) {
        appendDetectionLog(
          "Aufnahme",
          "Frame konnte nicht aufgenommen werden.",
          "warning",
          { consecutiveFailures: captureFailureCountRef.current },
        );
      }
      return;
    }
    captureFailureCountRef.current = 0;
    const capturedAt = new Date().toISOString();
    recordingTimestampsRef.current.push(capturedAt);
    recordingsRef.current.push(image);
    const capturedFrames = recordingTimestampsRef.current.length;
    if (capturedFrames === 1 || capturedFrames % 10 === 0) {
      if (!isIntakeDemo || liveBestIntakeScoreRef.current < 0) {
        setDiagnosticFrame({
          image,
          frameIndex: capturedFrames - 1,
          capturedAt: recordingTimestampsRef.current[capturedFrames - 1],
          detections: [],
          label: "Aktuellster aufgenommener Frame",
          details: {
            phase: "Kamera-Beobachtung",
            frame: `${capturedFrames}/${targetFrames}`,
            yolo: `jeder ${flow.yoloFrameStride}. Frame wird in ${flow.yoloBatchSize}er-Batches ausgewertet`,
          },
        });
      }
      appendDetectionLog(
        "Aufnahme",
        `${capturedFrames}/${targetFrames} Frames aufgenommen.`,
        "info",
        { capturedFrames, targetFrames },
      );
    }
    if (activeDetectionRunRef.current?.flow.type === "medication_intake") {
      const frameIndex = capturedFrames - 1;
      if (frameIndex % flow.yoloFrameStride === 0) {
        queueMedicationYoloFrame({ image, capturedAt, frameIndex });
      }
    }
    if (capturedFrames === 1 || capturedFrames % 10 === 0) {
      setRecordings([...recordingsRef.current]);
    }
  };

  const releaseActiveDetectionRun = () => {
    const completedRunId = activeDetectionRunRef.current?.id || null;
    activeDetectionRunRef.current = null;
    const pendingRun = pendingDetectionRunRef.current;
    if (!pendingRun) {
      if (!fallDetectionEnabled && !scanning && !intakeCameraOwnedRef.current) {
        void stopReader();
      }
      return;
    }

    pendingDetectionRunRef.current = null;
    appendDetectionLog(
      "Scheduler",
      "Wartender Detection-Flow wird jetzt gestartet.",
      "success",
      {
        completedRunId,
        pendingRunId: pendingRun.id,
        pendingFlow: pendingRun.flow.type,
        pendingPriority: pendingRun.flow.resources.priority,
      },
    );
    window.setTimeout(() => startDetectionRunRef.current(pendingRun), 0);
  };

  const completeIntakeDemoWithLocalPose = (
    analysis: any[] = medicationYoloAnalysisRef.current,
  ) => {
    const selection = selectLikelyIntakeFrames(
      analysis,
      Math.max(1, Math.round(3_000 / medicationFlow.sampleIntervalMs)),
      {
        sampleIntervalMs: medicationFlow.sampleIntervalMs,
        temporalWindowMs: 1_000,
        frameStride: medicationFlow.yoloFrameStride,
        personTracking: intakePersonTracking,
      },
    );
    const best = selection.frameScores.reduce<IntakeFrameScore | null>(
      (currentBest, score) =>
        !currentBest || score.score > currentBest.score ? score : currentBest,
      null,
    );
    const personFrames = analysis.filter((frame) =>
      (frame?.detections || []).some(
        (detection: any) => detection?.class_name === "person",
      ),
    ).length;
    const detected = Boolean(
      best &&
        best.handDistance !== null &&
        best.score >= 40 &&
        best.sequenceCompleteness >= 0.3 &&
        best.approachScore >= 0.2 &&
        best.retreatScore >= 0.2,
    );
    const probability = detected
      ? Math.max(
          70,
          Math.min(
            95,
            Math.round(
              (best?.score || 0) * 0.8 +
                (best?.sequenceCompleteness || 0) * 20,
            ),
          ),
        )
      : Math.max(0, Math.min(49, Math.round((best?.score || 0) * 0.65)));
    const result = {
      tookMedication: detected,
      probability,
      needsMoreImages: false,
      organizerRecognized: false,
      extractionObserved: false,
      mouthContactObserved: (best?.closeness || 0) >= 0.58,
      sameHandContinuity: Math.round(best?.sameHandContinuity || 0),
      discardObserved: false,
      stationaryFaceTouch:
        Boolean(best?.closeness && best.closeness >= 0.58) &&
        (best?.sequenceCompleteness || 0) < 0.3,
      contradictoryEvidence: [],
      evidence: [
        personFrames
          ? `Eine Person wurde in ${personFrames} Posen erkannt.`
          : "Es war keine ausreichend klare Person im Bild.",
        best && best.handDistance !== null
          ? "Der Abstand zwischen Hand und Mund wurde über die Bildfolge verfolgt."
          : "Hände und Mund waren nicht gemeinsam auswertbar.",
        detected
          ? "Annäherung, Mundkontakt und Rückbewegung bildeten eine zusammenhängende Sequenz."
          : "Es wurde keine vollständige Annäherungs-, Kontakt- und Rückbewegung erkannt.",
      ],
      reason: detected
        ? "Die lokale Posenanalyse hat eine zusammenhängende Hand-zum-Mund-Bewegung mit anschließender Rückbewegung erkannt."
        : "Die lokale Posenanalyse hat innerhalb der zehn Sekunden keine vollständige Einnahmesequenz erkannt.",
      answer: detected
        ? "Deine Einnahme wurde erkannt."
        : "Deine Einnahme wurde nicht erkannt.",
      verificationSource: "local_pose_fallback",
    };

    setIntakeFrameScores(selection.frameScores);
    if (best) {
      const image = recordingsRef.current[best.frameIndex];
      if (image) {
        setDiagnosticFrame({
          image,
          frameIndex: best.frameIndex,
          capturedAt:
            recordingTimestampsRef.current[best.frameIndex] ||
            new Date().toISOString(),
          detections: analysis[best.frameIndex]?.detections || [],
          label: "Relevanteste Pose der lokalen Demo-Auswertung",
          details: {
            lokalerScore: `${best.score.toFixed(1)} / 100`,
            sequenzVollständigkeit: `${Math.round(
              best.sequenceCompleteness * 100,
            )} %`,
          },
        });
      }
    }
    setDiagnosticResult(result);
    setCompletedDeepAiVerification({ result, detectMode: "intake" });
    appendDetectionLog(
      "Ergebnis",
      "Summit-Demo wurde mit der lokalen Posenanalyse abgeschlossen.",
      detected ? "success" : "warning",
      {
        probability,
        personFrames,
        peakScore: best?.score ?? null,
        sequenceCompleteness: best?.sequenceCompleteness ?? null,
      },
    );
  };

  const sendResults = async (images: string[], preparedAnalysis?: any[], requestedMode?: DeepAiDetectMode) => {
    const detectMode = requestedMode || getCurrentDeepAiDetect();
    if (!preparedAnalysis) resetYoloAnalysis();
    setSelectedDeepAiFrameIndices([]);
    setIntakeFrameScores([]);
    if (!isIntakeDemo && !(scheduledAnalysisRef.current && detectMode === "intake")) {
      setGlobalInfo({
        status: "analyzing",
        title: getAnalysisTitle(detectMode),
      });
    }

    if (!images.length) {
      appendDetectionLog(
        "YOLO",
        "Keine Frames für die lokale Analyse vorhanden.",
        "warning",
      );
      if (isIntakeDemo) {
        completeIntakeDemoWithLocalPose([]);
      } else {
        releaseActiveDetectionRun();
      }
      return;
    }

    appendDetectionLog(
      "YOLO",
      preparedAnalysis
        ? "Laufende lokale Frame-Analyse wird abgeschlossen."
        : "Lokale Frame-Analyse in begrenzten Batches gestartet.",
      "info",
      {
        mode: detectMode,
        frames: images.length,
        batchSize:
          activeDetectionRunRef.current?.flow.yoloBatchSize || images.length,
      },
    );

    try {
      let analysis = preparedAnalysis;
      if (!analysis) {
        analysis = [];
        const batchSize = Math.max(
          1,
          activeDetectionRunRef.current?.flow.yoloBatchSize || 10,
        );
        for (let offset = 0; offset < images.length; offset += batchSize) {
          const batch = images.slice(offset, offset + batchSize);
          const data = await runYoloAnalysis({
            images: batch,
            detect: "yolo",
          }).unwrap();
          analysis.push(...(data.analysis || []));
          if (scheduledDiagnosticsRef.current) scheduledDiagnosticsRef.current.analysis = analysis;
        }
      }
      if (scheduledDiagnosticsRef.current) scheduledDiagnosticsRef.current.analysis = analysis;
      appendDetectionLog(
        "YOLO",
        "Lokale Frame-Analyse abgeschlossen.",
        "success",
        {
          analyzedFrames: analysis.filter(Boolean).length,
          failedFrames: analysis.filter((frame) => frame?.error).length,
        },
      );
      const preparedImages = await cropPersons(
        { analysis },
        images,
        detectMode,
      );

      if (autoModeRef.current && preparedImages.length > 0) {
        await loadDeepAi(preparedImages, detectMode);
      } else if (autoModeRef.current) {
        appendDetectionLog(
          "Scheduler",
          "Exklusiver Flow beendet: keine verifizierbare Evidenz.",
          "warning",
        );
        if (isIntakeDemo) {
          completeIntakeDemoWithLocalPose(analysis);
        } else {
          releaseActiveDetectionRun();
        }
      }
    } catch (error) {
      appendDetectionLog(
        "YOLO",
        "Lokale Frame-Analyse fehlgeschlagen.",
        "error",
        {
          error: readableError(error),
        },
      );
      console.error("Failed to analyze YOLO frames:", error);
      if (isIntakeDemo) {
        completeIntakeDemoWithLocalPose(preparedAnalysis || []);
      } else {
        releaseActiveDetectionRun();
      }
    }
  };

  async function decodeNow(currentDeviceData: any, requestId: number) {
    const videoElement = videoRef.current;
    if (!videoElement) {
      cameraNeededRef.current = false;
      setScanError(true);
      setCameraEnabled(false);
      setLoading(false);
      return;
    }

    try {
      const stream = await getCameraUserMedia(
        currentDeviceData,
      );
      const requestIsCurrent =
        requestId === cameraRequestIdRef.current && cameraNeededRef.current;
      if (!requestIsCurrent) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      videoElement.srcObject = stream;
      const streamSettings = stream.getVideoTracks()[0].getSettings();
      const activeDeviceId =
        typeof streamSettings.deviceId === "string"
          ? streamSettings.deviceId
          : undefined;
      setScannerDimensions((currentDimensions: any) => ({
        ...currentDimensions,
        width: streamSettings.width,
        height: streamSettings.height,
        deviceId: activeDeviceId || currentDimensions.deviceId,
      }));
      if (activeDeviceId) {
        setSelectedCameraDeviceId(activeDeviceId);
      }

      await videoElement.play();
      if (
        requestId !== cameraRequestIdRef.current ||
        !cameraNeededRef.current
      ) {
        stream.getTracks().forEach((track) => track.stop());
        if (videoElement.srcObject === stream) {
          videoElement.srcObject = null;
        }
        return;
      }
      setCameraEnabled(true);
      appendDetectionLog("Kamera", "Kamera ist bereit.", "success", {
        width: streamSettings.width || 0,
        height: streamSettings.height || 0,
        device: activeDeviceId || "default",
      });
      setTimeout(() => {
        setLoading(false);
      }, 500);
    } catch (error) {
      if (requestId !== cameraRequestIdRef.current) return;
      appendDetectionLog("Kamera", "Kamerazugriff fehlgeschlagen.", "error", {
        error: readableError(error),
      });
      cameraNeededRef.current = false;
      setScanError(true);
      setCameraEnabled(false);
      setLoading(false);
      throw error;
    }
  }

  const classes = classNames(
    {
      [styles.isEnvironment]: true,
    },
    styles.scanner,
  );

  const clearScenarioTimers = () => {
    scenarioTimerIds.current.forEach((timerId) => window.clearTimeout(timerId));
    scenarioTimerIds.current = [];
  };

  useEffect(() => {
    activeScenarioRef.current = activeScenario;
  }, [activeScenario]);

  useEffect(() => {
    autoModeRef.current = autoMode;
  }, [autoMode]);

  useEffect(() => {
    const latestStatus = scenarioStatusItems.at(-1);
    const processing = aiLoading || deepAiLoading;
    publishCompanionScenarioState({
      activeScenario,
      title: activeScenario ? SCENARIO_TEXT[activeScenario].title : null,
      phase: scenarioPhase({
        activeScenario,
        latestStatus,
        processing,
        scanning,
        error:
          activeScenario === "scenario3" ? liveVoiceChatController.error : null,
      }),
      statusItems: scenarioStatusItems,
      delayEnabled: delayScenarioStart,
      cameraEnabled,
      scanning,
      processing,
      capturedFrames: recordings.length,
      canConfirmIntake:
        activeScenario === "scenario1" && scanning && !processing,
      detection: {
        mode: deepAiDetect,
        run: diagnosticRun
          ? {
              id: diagnosticRun.id,
              flow: diagnosticRun.flow.type,
              trigger: diagnosticRun.trigger,
              startedAt: diagnosticRun.startedAt,
            }
          : null,
        result: compactDetectionResult(diagnosticResult),
        logs: detectionLogs.slice(-30),
      },
      chat:
        activeScenario === "scenario3"
          ? {
              status: chatStatus(liveVoiceChatController),
              lastUserText: liveVoiceChatController.lastUserText,
              lastAiText: liveVoiceChatController.lastAiText,
              conclusion: liveVoiceChatController.conclusion,
              error: liveVoiceChatController.error,
            }
          : null,
      updatedAt: new Date().toISOString(),
    });
  }, [
    activeScenario,
    aiLoading,
    cameraEnabled,
    deepAiDetect,
    deepAiLoading,
    delayScenarioStart,
    detectionLogs,
    diagnosticResult,
    diagnosticRun,
    liveVoiceChatController,
    recordings.length,
    scanning,
    scenarioStatusItems,
  ]);

  const waitForMs = (delayMs: number) =>
    new Promise<void>((resolve) => {
      const timerId = window.setTimeout(() => {
        resolve();
      }, delayMs);
      scenarioTimerIds.current.push(timerId);
    });

  const appendScenarioStatus = (item: string) => {
    setScenarioStatusItems((currentItems) => {
      if (currentItems[currentItems.length - 1] === item) {
        return currentItems;
      }

      return [...currentItems, item];
    });
  };

  const setLatestScenarioStatus = (item: string) => {
    setScenarioStatusItems((currentItems) => {
      if (!currentItems.length) {
        return [item];
      }

      if (currentItems[currentItems.length - 1] === item) {
        return currentItems;
      }

      return [...currentItems.slice(0, -1), item];
    });
  };

  const formatScenarioStartCountdown = (seconds: number) =>
    `Scenario starts in ${seconds}s`;

  const scheduleScenarioStep = (
    delayMs: number,
    item: string,
    callback?: () => void,
  ) => {
    const timerId = window.setTimeout(() => {
      appendScenarioStatus(item);
      callback?.();
    }, delayMs);
    scenarioTimerIds.current.push(timerId);
  };

  const prepareScenario = (scenarioId: ScenarioId) => {
    clearScenarioTimers();
    waitingForIntakeTimeRequestId.current += 1;
    setActiveScenario(scenarioId);
    setScenarioStatusItems([]);
    setScenarioChatHint(undefined);
    setShowMedicationOverview(scenarioId === "scenario5");
    setDeepAiDetect(getScenarioDetectMode(scenarioId));
    resetDeepAiAnalysis();
    setDiagnosticResult(null);
    setCompletedDeepAiVerification(null);
  };

  const startScenarioWithOptionalDelay = (
    scenarioId: ScenarioId,
    callback: () => void,
    delayed = delayScenarioStart,
  ) => {
    prepareScenario(scenarioId);

    if (!delayed) {
      callback();
      return;
    }

    let secondsRemaining = SCENARIO_START_DELAY_SECONDS;
    appendScenarioStatus(formatScenarioStartCountdown(secondsRemaining));

    const intervalId = window.setInterval(() => {
      secondsRemaining -= 1;

      if (secondsRemaining <= 0) {
        window.clearInterval(intervalId);
        setLatestScenarioStatus("Scenario starting");
        callback();
        return;
      }

      setLatestScenarioStatus(formatScenarioStartCountdown(secondsRemaining));
    }, 1000);

    scenarioTimerIds.current.push(intervalId);
  };

  const runScenarioOne = () => {
    setGlobalInfo({
      status: "scene",
      title: "Szenario 1 gestartet: reguläre Medikamenteneinnahme",
    });
    appendScenarioStatus("Update intake time");
    void continueAfterWaitingForIntakeTime("scenario1");
  };

  const runScenarioTwo = () => {
    setGlobalInfo({
      status: "scene",
      title: "Szenario 2 gestartet: Entnahme ohne Einnahme",
    });
    appendScenarioStatus("Update intake time");
    appendScenarioStatus("Waiting for intake time");
    void continueAfterWaitingForIntakeTime("scenario2");
  };

  const runScenarioThree = () => {
    handleScenarioThreeChat();
  };

  const runScenarioFour = () => {
    setGlobalInfo({
      status: "scene",
      title: "Szenario 4 gestartet: vergessene Einnahme mit neuer Erinnerung",
    });
    appendScenarioStatus("Update intake time");
    appendScenarioStatus("Waiting for intake time");
    void continueAfterWaitingForIntakeTime("scenario4");
  };

  const runScenarioFive = () => {
    setShowMedicationOverview(true);
    setGlobalInfo({
      status: "scene",
      title: "Szenario 5 gestartet: Medikationsübersicht",
      details: `Kalenderdaten werden geladen...\nZeitpunkt: ${nextIntakeDateTimeLabel}`,
    });
    appendScenarioStatus("Finish");
  };

  const runScenarioSix = () => {
    setGlobalInfo({
      status: "warning",
      title: "Bitte nimm deine Medikamente jetzt ein",
      sound: "alarmclock.mp3",
    });
    appendScenarioStatus("Finish");
  };

  const runScenarioSeven = () => {
    setAutoMode(true);
    setGlobalInfo({
      status: "scene",
      title: "Szenario 7 gestartet: Sturzerkennung",
    });
    void handleStart();
  };

  useEffect(() => {
    return () => {
      clearScenarioTimers();
    };
  }, []);

  const startScanning = () => {
    const currentScenario = activeScenarioRef.current;
    const flow = activeDetectionRunRef.current?.flow || medicationFlow;
    const targetFrames = Math.max(
      1,
      Math.round(flow.observationMs / flow.sampleIntervalMs),
    );
    setScanning(true);
    appendDetectionLog("Aufnahme", "Kamera-Beobachtung gestartet.", "success", {
      intervalMs: flow.sampleIntervalMs,
      targetFrames,
      resolution: flow.resolution,
      captureFps: Math.round((1_000 / flow.sampleIntervalMs) * 100) / 100,
      yoloFrameStride: flow.yoloFrameStride,
      yoloFps:
        Math.round(
          (1_000 / flow.sampleIntervalMs / flow.yoloFrameStride) * 100,
        ) / 100,
    });
    if (currentScenario) {
      appendScenarioStatus("Recording");
    }
    if (currentScenario === "scenario1") {
      setGlobalInfo({
        status: "reminder",
        title: "Bitte nimm deine Medikamente jetzt ein",
        sound: "notification.mp3",
      });
    }

    increment.current = window.setInterval(() => {
      setTimer((currentTimer) => currentTimer + 1);
      scanFrame();
    }, flow.sampleIntervalMs);
  };

  const stopScanning = () => {
    if (increment.current) {
      window.clearInterval(increment.current);
      increment.current = null;
    }
    setScanning(false);
  };

  const stopBlockingDetectionsForFallTest = () => {
    const activeRun = activeDetectionRunRef.current;
    const pendingRun = pendingDetectionRunRef.current;
    if (!activeRun && !pendingRun && !scanning) return;

    stopScanning();
    activeDetectionRunRef.current = null;
    pendingDetectionRunRef.current = null;
    medicationYoloQueueRef.current = [];
    medicationYoloAnalysisRef.current = [];
    medicationYoloChainRef.current = Promise.resolve();
    resetDeepAiAnalysis();
    resetYoloAnalysis();
    appendDetectionLog(
      "Scheduler",
      "Laufende oder vorgemerkte Erkennungen wurden für den manuellen Sturztest beendet.",
      "warning",
      {
        interruptedRunId: activeRun?.id || null,
        interruptedFlow: activeRun?.flow.type || null,
        cancelledPendingRunId: pendingRun?.id || null,
      },
    );
  };

  const handleStart = async (run?: DetectionRun) => {
    if (scanning) {
      appendDetectionLog(
        "Flow",
        "Start ignoriert: Eine Aufnahme läuft bereits.",
        "warning",
      );
      return;
    }
    if (activeDetectionRunRef.current) {
      const requestedRun =
        run ||
        createDetectionRun(
          getCurrentDeepAiDetect() === "fall" ? fallFlow : medicationFlow,
          activeScenarioRef.current ? "scenario" : "manual",
        );
      if (
        requestedRun.flow.resources.priority >
        activeDetectionRunRef.current.flow.resources.priority
      ) {
        pendingDetectionRunRef.current = requestedRun;
        appendDetectionLog(
          "Scheduler",
          "Höher priorisierter Flow wartet auf den Abschluss der laufenden Verifikation.",
          "info",
          {
            pendingFlow: requestedRun.flow.type,
            pendingRunId: requestedRun.id,
            pendingPriority: requestedRun.flow.resources.priority,
            activeFlow: activeDetectionRunRef.current.flow.type,
            activePriority:
              activeDetectionRunRef.current.flow.resources.priority,
          },
        );
        setGlobalInfo({
          status: "info",
          title:
            "Medikamentenerkennung vorgemerkt. Sie startet direkt nach der laufenden Verifikation.",
        });
        return;
      }
      appendDetectionLog(
        "Scheduler",
        "Start nicht ausgeführt: Ein gleich oder höher priorisierter Flow ist bereits aktiv.",
        "warning",
        {
          requestedFlow: run?.flow.type || getCurrentDeepAiDetect(),
          activeFlow: activeDetectionRunRef.current.flow.type,
          activeRunId: activeDetectionRunRef.current.id,
        },
      );
      setGlobalInfo({
        status: "warning",
        title:
          "Die Erkennung verarbeitet noch einen vorherigen Kandidaten. Bitte erneut auslösen.",
      });
      return;
    }
    scheduledAnalysisRef.current = false;
    scheduledTestRef.current = false;
    const runToStart =
      run ||
      createDetectionRun(
        getCurrentDeepAiDetect() === "fall" ? fallFlow : medicationFlow,
        activeScenarioRef.current ? "scenario" : "manual",
      );
    activeDetectionRunRef.current = runToStart;
    setDiagnosticRun(runToStart);
    const requestedSize = resolutionDimensions(runToStart.flow.resolution);
    const currentSize = currentDeviceDataRef.current?.video;
    const needsResolutionChange =
      !lowPerformanceMode &&
      Boolean(currentSize) &&
      (currentSize.width !== requestedSize.width ||
        currentSize.height !== requestedSize.height);
    if (
      !cameraEnabled ||
      !videoRef.current?.srcObject ||
      needsResolutionChange
    ) {
      if (needsResolutionChange) await stopReader();
      await startReader(undefined, runToStart.flow.resolution);
    }
    resetDeepAiAnalysis();
    resetYoloAnalysis();
    setDiagnosticFrame(null);
    setDiagnosticResult(null);
    setCompletedDeepAiVerification(null);
    setDeepAiEvidenceFrames([]);
    appendDetectionLog("Flow", "Detection-Flow gestartet.", "success", {
      runId: activeDetectionRunRef.current.id,
      type: activeDetectionRunRef.current.flow.type,
      trigger: activeDetectionRunRef.current.trigger,
      observationSeconds:
        activeDetectionRunRef.current.flow.observationMs / 1000,
      priority: activeDetectionRunRef.current.flow.resources.priority,
      resourceMode: activeDetectionRunRef.current.flow.resources.mode,
      pausesLowerPriority:
        activeDetectionRunRef.current.flow.resources.pauseLowerPriority,
    });
    recordingsRef.current = [];
    recordingTimestampsRef.current = [];
    captureFailureCountRef.current = 0;
    selectedEvidenceRef.current = [];
    preparedEvidenceRef.current = [];
    medicationYoloQueueRef.current = [];
    medicationYoloAnalysisRef.current = [];
    medicationYoloChainRef.current = Promise.resolve();
    medicationYoloBatchCountRef.current = 0;
    liveBestIntakeScoreRef.current = -1;
    setRecordings([]);
    setCroppedRecordings([]);
    setAnonymizedImages([]);
    setSelectedDeepAiFrameIndices([]);
    setIntakeFrameScores([]);
    startScanning();
  };

  startDetectionRunRef.current = (run) => void handleStart(run);

  const handleMockPillDispenserMoved = (
    source: "ui_button" | "developer" = "ui_button",
  ) => {
    setDetectionSidebarOpen(true);
    if (!intakeDetectionEnabled) {
      appendDetectionLog(
        "Trigger",
        "Einnahmeerkennung ist deaktiviert; Test wurde nicht gestartet.",
        "warning",
        { source },
      );
      return;
    }
    appendDetectionLog(
      "Trigger",
      "Pillenspender-Bewegung wurde simuliert.",
      "success",
      { source, event: "ui_mock" },
    );
    setAutoMode(true);
    setDeepAiDetect("intake");
    setGlobalInfo({
      status: "scene",
      title: `Pillenspender-Bewegung simuliert: Beobachtung läuft ${
        medicationFlow.observationMs / 1000
      } Sekunden.`,
    });
    void handleStart(createDetectionRun(medicationFlow, "ui_mock"));
  };

  const handleStartIntakeDemo = () => {
    if (scanning || aiLoading || deepAiLoading) return;

    setIntakeDemoStarted(true);
    setIntakeDemoAnalyzing(false);
    setIntakeDemoError(null);
    setCompletedDeepAiVerification(null);
    setDiagnosticFrame(null);
    setIntakeFrameScores([]);
    setRecordings([]);
    intakeDemoFinishInProgressRef.current = false;
    setAutoMode(true);
    autoModeRef.current = true;
    setDeepAiDetect("intake");
    void handleStart(createDetectionRun(medicationFlow, "summit_demo")).catch(
      (error) => {
        setIntakeDemoAnalyzing(false);
        setIntakeDemoError(
          `Die Kamera konnte nicht gestartet werden: ${readableError(error)}`,
        );
        releaseActiveDetectionRun();
      },
    );
  };

  startIntakeDeveloperTestRef.current = isIntakeDemo
    ? handleStartIntakeDemo
    : () => handleMockPillDispenserMoved("developer");

  useEffect(() => {
    const handleKeyboardShortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typingTarget =
        target?.isContentEditable ||
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT";

      if (
        typingTarget ||
        event.repeat ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.key.toLowerCase() !== "c"
      ) {
        return;
      }

      event.preventDefault();
      setDetectionSidebarOpen(true);
      appendDetectionLog(
        "Debug",
        "Diagnosebereich per Tastatur geöffnet.",
        "info",
        { source: "keyboard", key: "c" },
      );
    };

    window.addEventListener("keydown", handleKeyboardShortcut);
    return () => window.removeEventListener("keydown", handleKeyboardShortcut);
  }, [appendDetectionLog, detectionSidebarOpen]);

  useEffect(() => {
    const handleDeveloperTest = (event: Event) => {
      const detail = (event as CustomEvent<{ flow?: string }>).detail;
      if (detail?.flow === "medicationIntake") {
        startIntakeDeveloperTestRef.current();
      }
    };
    window.addEventListener(
      DETECTION_DEVELOPER_TEST_EVENT,
      handleDeveloperTest,
    );
    return () =>
      window.removeEventListener(
        DETECTION_DEVELOPER_TEST_EVENT,
        handleDeveloperTest,
      );
  }, []);

  const handleReset = async () => {
    if (activeScenarioRef.current) {
      appendScenarioStatus("Yolo");
    }
    stopScanning();
    const currentRecordings = recordingsRef.current;
    const run = activeDetectionRunRef.current;
    const targetIntervalMs =
      run?.flow.sampleIntervalMs || YOLO_RECORDING_INTERVAL_MS;
    const firstCapturedAt = recordingTimestampsRef.current[0];
    const lastCapturedAt = recordingTimestampsRef.current.at(-1);
    const elapsedMs =
      firstCapturedAt && lastCapturedAt
        ? Math.max(
            1,
            Date.parse(lastCapturedAt) -
              Date.parse(firstCapturedAt) +
              targetIntervalMs,
          )
        : 0;
    setRecordings([...currentRecordings]);
    appendDetectionLog("Aufnahme", "Kamera-Beobachtung beendet.", "success", {
      capturedFrames: currentRecordings.length,
      targetFps: 1000 / targetIntervalMs,
      measuredFps: elapsedMs
        ? Math.round((currentRecordings.length / elapsedMs) * 100_000) / 100
        : null,
      yoloFrameStride: run?.flow.yoloFrameStride || 1,
      yoloAnalyzedFrames:
        run?.flow.type === "medication_intake"
          ? medicationYoloAnalysisRef.current.filter(Boolean).length
          : null,
      elapsedMs,
    });
    if (run?.flow.type === "medication_intake") {
      flushMedicationYoloBatch();
      appendDetectionLog(
        "YOLO",
        "Warte auf die noch ausstehenden lokalen YOLO-Batches.",
        "info",
        {
          queuedBatches: medicationYoloBatchCountRef.current,
          capturedFrames: currentRecordings.length,
        },
      );
      await medicationYoloChainRef.current;
      medicationYoloAnalysisRef.current.length = currentRecordings.length;
      if (run && activeDetectionRunRef.current?.id !== run.id) {
        appendDetectionLog(
          "Scheduler",
          "Abgebrochene Einnahmeerkennung wird nicht weiter verarbeitet.",
          "info",
          { cancelledRunId: run.id },
        );
        setTimer(0);
        return;
      }
      if (!fallDetectionEnabled) {
        appendDetectionLog(
          "Kamera",
          "Kamera wird beendet: Einnahme-Beobachtung ist abgeschlossen.",
          "info",
        );
        await stopReader();
      }
      await sendResults(currentRecordings, medicationYoloAnalysisRef.current);
    } else {
      await sendResults(currentRecordings);
    }
    setTimer(0);
  };

  const handleStopIntakeDemo = () => {
    if (!isIntakeDemo || !scanning || intakeDemoFinishInProgressRef.current) {
      return;
    }

    intakeDemoFinishInProgressRef.current = true;
    setIntakeDemoAnalyzing(true);
    void handleReset()
      .catch((error) => {
        setIntakeDemoAnalyzing(false);
        setIntakeDemoError(
          `Die Aufnahme konnte nicht ausgewertet werden: ${readableError(error)}`,
        );
        releaseActiveDetectionRun();
      })
      .finally(() => {
        intakeDemoFinishInProgressRef.current = false;
      });
  };

  const handleReturnIntakeDemoToStart = () => {
    intakeDemoFinishInProgressRef.current = false;
    setIntakeDemoStarted(false);
    setIntakeDemoAnalyzing(false);
    setIntakeDemoError(null);
    setAutoMode(false);
    autoModeRef.current = false;
    setTimer(0);
    recordingsRef.current = [];
    recordingTimestampsRef.current = [];
    selectedEvidenceRef.current = [];
    preparedEvidenceRef.current = [];
    medicationYoloQueueRef.current = [];
    medicationYoloAnalysisRef.current = [];
    medicationYoloChainRef.current = Promise.resolve();
    medicationYoloBatchCountRef.current = 0;
    liveBestIntakeScoreRef.current = -1;
    setRecordings([]);
    setCroppedRecordings([]);
    setDeepAiEvidenceFrames([]);
    setAnonymizedImages([]);
    setSelectedDeepAiFrameIndices([]);
    setIntakeFrameScores([]);
    setDiagnosticFrame(null);
    setDiagnosticResult(null);
    setDiagnosticRun(null);
    setCompletedDeepAiVerification(null);
    resetYoloAnalysis();
    resetDeepAiAnalysis();
  };

  const handleFinishRecording = () => {
    setGlobalInfo({
      status: "analyzing",
      title: getAnalysisTitle(getCurrentDeepAiDetect()),
    });
    void handleReset();
  };

  async function loadDeepAi(
    preparedImages?: string[],
    detectMode = getCurrentDeepAiDetect(),
  ) {
    if (activeScenarioRef.current) {
      appendScenarioStatus("Deep AI");
    }

    resetDeepAiAnalysis();
    if (!isIntakeDemo && !(scheduledAnalysisRef.current && detectMode === "intake")) {
      setGlobalInfo({
        status: "analyzing",
        title: getAnalysisTitle(detectMode),
      });
    }

    const imagesForDeepAi =
      preparedImages && preparedImages.length > 0
        ? preparedImages
        : anonymizedImages?.length > 0
        ? anonymizedImages
        : croppedRecordings;

    if (!imagesForDeepAi.length) {
      appendDetectionLog(
        "Verifikation",
        "Keine Evidenzbilder für die AI-Verifikation vorhanden.",
        "warning",
      );
      if (isIntakeDemo && detectMode === "intake") {
        completeIntakeDemoWithLocalPose();
      } else {
        releaseActiveDetectionRun();
        setGlobalInfo({
          status: "warning",
          title: "DeepAI wartet noch auf vorbereitete Bilder.",
        });
      }
      return;
    }

    try {
      let verificationImages = imagesForDeepAi;
      let verificationFocus: "standard" | "contradiction" = "standard";
      let accumulatedUsage: DetectionAiUsage | undefined;

      const continuous = scheduledAnalysisRef.current && continuousAnalysisRef.current && detectMode === "intake";
      const initialEvidenceLimit = activeDetectionRunRef.current?.flow.evidence.maxFrames || medicationFlow.evidence.maxFrames;
      const maximumAttempts = isIntakeDemo ? 1 : continuous ? 2 : MAX_DEEPAI_VERIFICATION_ATTEMPTS;
      for (
        let attempt = 1;
        attempt <= maximumAttempts;
        attempt += 1
      ) {
        appendDetectionLog(
          "Verifikation",
          attempt === 1
            ? "Serverseitige AI-Verifikation gestartet."
            : `DeepAI erhält zusätzliche Evidenz für Verifikation ${attempt} von ${maximumAttempts}.`,
          "info",
          {
            mode: detectMode,
            attempt,
            evidenceFrames: verificationImages.length,
          },
        );
        const result: DeepAiVerificationResult = await runDeepAiAnalysis({
          images: verificationImages,
          detect: detectMode,
          verificationFocus,
          ...(selectedEvidenceRef.current.length === verificationImages.length
            ? {
                frameMetadata: selectedEvidenceRef.current.map(
                  ({ frameIndex }) => ({
                    frameIndex,
                    offsetMs: recordingTimestampsRef.current[frameIndex] && recordingTimestampsRef.current[0]
                      ? Date.parse(recordingTimestampsRef.current[frameIndex]) - Date.parse(recordingTimestampsRef.current[0])
                      : frameIndex *
                      (detectMode === "intake"
                        ? medicationFlow.sampleIntervalMs
                        : fallFlow.sampleIntervalMs),
                    capturedAt: recordingTimestampsRef.current[frameIndex],
                  }),
                ),
              }
            : {}),
        }).unwrap();
        accumulatedUsage = combinedAiUsage(accumulatedUsage, result.aiUsage);

        const modelRequestedMoreEvidence = result.needsMoreImages === true;
        const reviewReason: VerificationReviewReason | false | null =
          attempt === 1 &&
          detectMode === "intake" &&
          verificationReviewReason("intake", result);
        const contradictionReview: boolean =
          reviewReason === "positive_contradiction";
        const needsMoreEvidence =
          modelRequestedMoreEvidence || Boolean(reviewReason);
        if (needsMoreEvidence && attempt < maximumAttempts) {
          appendDetectionLog(
            "Verifikation",
            contradictionReview
              ? "Ein positives Einnahmeergebnis wird mit zusätzlichem zeitlichem Kontext auf Wegwerfen und andere widersprüchliche Handlungen geprüft."
              : reviewReason === "borderline" && !modelRequestedMoreEvidence
              ? "Das Einnahmeergebnis liegt im unsicheren Bereich von 35–69 %. Ein zweiter Pass erhält zusätzliche Zwischenframes."
              : reviewReason === "missing_intake_context"
              ? "Medikamentenkontext ist sichtbar, aber die Einnahmesequenz fehlt. Ein zweiter Pass prüft weitere Handlungen und Szenenkontext."
              : detectMode === "intake"
              ? "DeepAI benötigt mehr Bilder. Gespeicherte Zwischenframes werden bevorzugt ergänzt."
              : "DeepAI benötigt mehr Bilder. Zusätzliche YOLO-Frames werden ausgewählt.",
            "warning",
            {
              attempt,
              currentEvidenceFrames: verificationImages.length,
              totalTokens: accumulatedUsage?.totalTokens ?? null,
              estimatedCostUsd: accumulatedUsage?.cost.totalUsd ?? null,
            },
          );
          const preparation = yoloEvidencePreparationRef.current;
          const configuredEvidenceLimit =
            activeDetectionRunRef.current?.flow.evidence.maxFrames ||
            (detectMode === "fall"
              ? fallFlow.evidence.maxFrames
              : medicationFlow.evidence.maxFrames);
          const nextAttempt = attempt + 1;
          const proposedEvidenceLimit = deepAiEvidenceLimitForAttempt(configuredEvidenceLimit, nextAttempt);
          const expandedEvidenceLimit = continuous
            ? continuousEvidenceLimit(initialEvidenceLimit, nextAttempt, proposedEvidenceLimit)
            : proposedEvidenceLimit;
          const expandedImages =
            preparation?.detectMode === detectMode
              ? await cropPersons(
                  { analysis: preparation.analysis },
                  preparation.sourceRecordings,
                  detectMode,
                  expandedEvidenceLimit,
                  nextAttempt,
                )
              : [];

          if (expandedImages.length > verificationImages.length) {
            verificationImages = expandedImages;
            verificationFocus = contradictionReview
              ? "contradiction"
              : "standard";
            continue;
          }

          appendDetectionLog(
            "Verifikation",
            detectMode === "intake"
              ? "DeepAI benötigt mehr Bilder, aber es waren keine weiteren YOLO- oder Zwischenframes verfügbar."
              : "DeepAI benötigt mehr Bilder, aber YOLO konnte keine weitere Personen-Evidenz bereitstellen.",
            "warning",
            {
              currentEvidenceFrames: verificationImages.length,
              expandedEvidenceLimit,
              nextAttempt,
            },
          );
        }

        const finalResult = {
          ...result,
          ...(accumulatedUsage ? { aiUsage: accumulatedUsage } : {}),
          deepAiVerificationAttempts: attempt,
        };
        if (
          isIntakeDemo &&
          detectMode === "intake" &&
          typeof finalResult.probability !== "number"
        ) {
          appendDetectionLog(
            "Verifikation",
            "Verifikation lieferte keine auswertbare Wahrscheinlichkeit; die Demo verwendet die lokale Posenanalyse.",
            "warning",
          );
          completeIntakeDemoWithLocalPose();
          return;
        }
        if (scheduledAnalysisRef.current && detectMode === "intake") scheduledResultRef.current = finalResult;
        setDiagnosticResult(finalResult);
        setCompletedDeepAiVerification({
          result: finalResult,
          detectMode,
        });
        appendDetectionLog(
          "Verifikation",
          modelRequestedMoreEvidence
            ? "Serverseitige AI-Verifikation abgeschlossen; weitere YOLO-Evidenz war nicht verfügbar."
            : "Serverseitige AI-Verifikation abgeschlossen.",
          modelRequestedMoreEvidence ? "warning" : "success",
          {
            attempt,
            probability:
              typeof finalResult.probability === "number"
                ? finalResult.probability
                : null,
            totalTokens: accumulatedUsage?.totalTokens ?? null,
            estimatedCostUsd: accumulatedUsage?.cost.totalUsd ?? null,
          },
        );
        break;
      }
    } catch (error) {
      appendDetectionLog(
        "Verifikation",
        "Serverseitige AI-Verifikation fehlgeschlagen.",
        "error",
        { error: readableError(error) },
      );
      console.error("Failed to analyze Deep AI frames:", error);
      if (isIntakeDemo && detectMode === "intake") {
        completeIntakeDemoWithLocalPose();
      } else {
        releaseActiveDetectionRun();
      }
    }
  }

  const cropPersons = (...args: Parameters<typeof preparePersons>) =>
    measurePipelineStep(
      "Bildaufbereitung",
      () => preparePersons(...args),
      appendDetectionLog
    );

  const preparePersons = async (
    nextAiResult: any,
    sourceRecordings: string[],
    detectMode: DeepAiDetectMode,
    maxEvidenceFrames?: number,
    verificationAttempt = 1,
  ) => {
    const sourceAnalysis = nextAiResult?.analysis || [];
    const intakeFlow = scheduledAnalysisRef.current && continuousAnalysisRef.current
      ? activeDetectionRunRef.current?.flow || medicationFlow : medicationFlow;
    const yoloFrameStride = detectMode === "intake" ? intakeFlow.yoloFrameStride : 1;
    const allowIntermediateFrames =
      detectMode === "intake" && verificationAttempt > 1;
    const intakeSelection =
      detectMode === "intake"
        ? selectLikelyIntakeFrames(
            sourceAnalysis,
            Math.round(3_000 / intakeFlow.sampleIntervalMs),
            {
              sampleIntervalMs: intakeFlow.sampleIntervalMs,
              frameStride: yoloFrameStride,
              personTracking: intakePersonTracking,
            },
          )
        : null;
    const analysis = intakeSelection?.trackedAnalysis || sourceAnalysis;
    const selectedTrackId = intakeSelection?.selectedTrackId ?? null;
    const fallSelection =
      detectMode === "fall" ? selectLikelyFallFrames(analysis) : null;
    const selectedIndices =
      fallSelection?.selectedIndices || intakeSelection?.selectedIndices || [];
    const scores =
      fallSelection?.frameScores || intakeSelection?.frameScores || [];
    // Intake needs the preparation and later context across the recording,
    // not only the three-second window with the highest mouth-proximity score.
    const candidateIndices = detectMode !== "intake" && selectedIndices.length
      ? selectedIndices
      : sourceRecordings.map((_: string, index: number) => index);
    const personCandidateIndices = candidateIndices.filter((frameIndex) =>
      (analysis[frameIndex]?.detections || []).some(
        (detection: any) =>
          detection?.class_name === "person" &&
          detection.box &&
          (selectedTrackId === null || detection.trackId === selectedTrackId),
      ),
    );
    const intermediateCandidateIndices = allowIntermediateFrames
      ? candidateIndices.filter((frameIndex) =>
          resolveMedicationEvidenceFrame({
            analysis,
            frameIndex,
            yoloFrameStride,
            allowIntermediate: true,
            targetTrackId: selectedTrackId,
          }),
        )
      : [];
    const evidenceCandidateIndices = detectMode === "intake"
      ? medicationSceneCandidateIndices(sourceRecordings, analysis)
      : allowIntermediateFrames
      ? intermediateCandidateIndices
      : personCandidateIndices.length
      ? personCandidateIndices
      : candidateIndices;
    if (detectMode === "intake" && !evidenceCandidateIndices.length) return [];
    if (!maxEvidenceFrames) {
      yoloEvidencePreparationRef.current = {
        analysis,
        sourceRecordings: [...sourceRecordings],
        detectMode,
      };
    }
    const flow = detectMode === "fall" ? fallFlow : medicationFlow;
    const removalTime = scheduledAnalysisRef.current && scheduledCupRemovedAtRef.current
      ? Date.parse(scheduledCupRemovedAtRef.current)
      : Number.NaN;
    const removalFrameIndex = recordingTimestampsRef.current.findIndex((time) => Date.parse(time) >= removalTime);
    const selectedEvidence =
      allowIntermediateFrames && intakeSelection
        ? await expandMedicationEvidenceSelection({
            images: sourceRecordings,
            analysis,
            frameScores: intakeSelection.frameScores,
            candidateIndices: evidenceCandidateIndices,
            currentSelections: selectedEvidenceRef.current,
            maximumFrames: maxEvidenceFrames || flow.evidence.maxFrames,
            yoloFrameStride,
            targetTrackId: selectedTrackId,
            includeSceneContext: true,
            alternativeEventIndices: intakeSelection.trackCandidates
              .filter((candidate) => candidate.trackId !== selectedTrackId)
              .flatMap(({ event }) => event && event.score >= 20
                ? [event.approachFrameIndex, event.contactFrameIndex, event.retreatFrameIndex]
                  .filter((index): index is number => index !== null)
                : []),
          })
        : detectMode === "intake" && intakeSelection
        ? await selectMedicationEvidenceFrames({
            images: sourceRecordings,
            frameScores: intakeSelection.frameScores,
            candidateIndices: evidenceCandidateIndices,
            minimumFrames: flow.evidence.minFrames,
            maximumFrames: maxEvidenceFrames || flow.evidence.maxFrames,
            yoloFrameStride,
            sampleIntervalMs: intakeFlow.sampleIntervalMs,
            cupRemovalFrameIndex: removalFrameIndex >= 0 ? removalFrameIndex : null,
          })
        : await selectEvidenceFrames({
            images: sourceRecordings,
            candidates: evidenceCandidateIndices.map((frameIndex: number) => ({
              frameIndex,
              relevance: Math.min(
                1,
                Math.max(
                  0,
                  scores.find((score: any) => score.frameIndex === frameIndex)
                    ?.score || 0,
                ) / 100,
              ),
            })),
            minFrames: flow.evidence.minFrames,
            maxFrames: maxEvidenceFrames || flow.evidence.maxFrames,
          });
    const framesForDeepAi = selectedEvidence.map(
      ({ frameIndex }) => frameIndex,
    );
    const mostRelevantFrame = selectedEvidence.reduce<
      SelectedEvidenceFrame | undefined
    >((best, current) => {
      if (!best) return current;
      if (current.relevance !== best.relevance) {
        return current.relevance > best.relevance ? current : best;
      }
      return current.quality > best.quality ? current : best;
    }, undefined);
    if (mostRelevantFrame) {
      const frameIndex = mostRelevantFrame.frameIndex;
      const medicationResolution =
        detectMode === "intake"
          ? resolveMedicationEvidenceFrame({
              analysis,
              frameIndex,
              yoloFrameStride,
              allowIntermediate: allowIntermediateFrames,
              targetTrackId: selectedTrackId,
            })
          : null;
      const localScore = scores.find(
        (score: any) => score.frameIndex === frameIndex,
      );
      const intakeLocalScore = intakeSelection?.frameScores.find(
        (score) =>
          score.frameIndex === frameIndex && score.handDistance !== null,
      );
      setDiagnosticFrame({
        image: sourceRecordings[frameIndex],
        frameIndex,
        capturedAt:
          recordingTimestampsRef.current[frameIndex] ||
          new Date().toISOString(),
        detections:
          medicationResolution?.detections ||
          analysis[frameIndex]?.detections ||
          [],
        label: "Bestes ausgewähltes Evidenzbild mit YOLO-Overlay",
        details: {
          entscheidung:
            detectMode === "intake"
              ? "70 % Handnähe + 30 % zeitliche Sequenz, danach Bildqualität"
              : "höchste Relevanz, danach Bildqualität",
          relevanz: `${Math.round(mostRelevantFrame.relevance * 100)} %`,
          bildqualität: `${Math.round(mostRelevantFrame.quality * 100)} %`,
          lokalerScore: medicationResolution?.interpolated
            ? `${(mostRelevantFrame.relevance * 100).toFixed(
                1,
              )} / 100 (interpoliert)`
            : typeof localScore?.score === "number"
            ? `${localScore.score.toFixed(1)} / 100`
            : "nicht verfügbar",
          handKopfAbstand:
            localScore &&
            "handDistance" in localScore &&
            typeof localScore.handDistance === "number"
              ? `${localScore.handDistance.toFixed(1)} px`
              : "nicht verfügbar",
          ...(intakeLocalScore
            ? {
                räumlicherScore: `${intakeLocalScore.spatialScore.toFixed(
                  1,
                )} / 100`,
                zeitlicherScore: `${intakeLocalScore.temporalScore.toFixed(
                  1,
                )} / 100`,
                bewegungsphase: intakeLocalScore.temporalPhase,
                sequenzVollständigkeit: `${Math.round(
                  intakeLocalScore.sequenceCompleteness * 100,
                )} %`,
              }
            : {}),
          ...(medicationResolution?.interpolated
            ? {
                evidenzQuelle: "Zwischenframe mit interpolierter YOLO-Box",
                yoloAnker: medicationResolution.anchorFrameIndices
                  .map((index) => `#${index + 1}`)
                  .join(", "),
              }
            : {}),
        },
      });
    }
    appendDetectionLog(
      "Evidenz",
      "Relevante Frames wurden ausgewählt.",
      "success",
      {
        candidates: evidenceCandidateIndices.length,
        selectedFrames: framesForDeepAi.join(", ") || "keine",
        selectedCount: framesForDeepAi.length,
        directYoloCandidates: personCandidateIndices.length,
        intermediateCandidates: intermediateCandidateIndices.length,
        includesIntermediateFrames: allowIntermediateFrames,
        temporalScoring: detectMode === "intake",
        temporalWindowMs: detectMode === "intake" ? 1_000 : 0,
        selectedTrackId,
        trackedPersonCount: intakeSelection?.trackCandidates.length || 0,
        evidenceSelectionMode: detectMode === "intake" ? "scene-context-v3" : "person-crop",
        firstEvidenceAt: recordingTimestampsRef.current[framesForDeepAi[0]] || null,
        lastEvidenceAt: recordingTimestampsRef.current[framesForDeepAi.at(-1) ?? -1] || null,
      },
    );
    const newCrops: string[] = [];
    const preparedSelections: SelectedEvidenceFrame[] = [];
    const preparedEvidenceFrames: DetectionDiagnosticFrame[] = [];

    setSelectedDeepAiFrameIndices(framesForDeepAi);
    setIntakeFrameScores(intakeSelection?.frameScores || []);
    if (scheduledDiagnosticsRef.current) {
      scheduledDiagnosticsRef.current.scores = intakeSelection?.frameScores || [];
      scheduledDiagnosticsRef.current.selectedIndices = framesForDeepAi;
    }

    for (const k of framesForDeepAi) {
      const imageUrl = sourceRecordings[k];
      if (!imageUrl) continue;
      const image = await loadImage(imageUrl);
      const medicationResolution =
        detectMode === "intake"
          ? resolveMedicationEvidenceFrame({
              analysis,
              frameIndex: k,
              yoloFrameStride,
              allowIntermediate: allowIntermediateFrames,
              targetTrackId: selectedTrackId,
            })
          : null;
      const detections =
        medicationResolution?.detections ||
        analysis[k]?.detections ||
        [];
      const personDetections = detections.filter(
        (det: any) =>
          det.class_name === "person" &&
          (selectedTrackId === null || det.trackId === selectedTrackId),
      );

      if (personDetections.length > 0 || detectMode === "intake") {
        const largestDet = personDetections.reduce((max: any, det: any) => {
          const { x1, y1, x2, y2 } = det.box;
          const area = (x2 - x1) * (y2 - y1);
          const { x1: mx1, y1: my1, x2: mx2, y2: my2 } = max.box;
          const maxArea = (mx2 - mx1) * (my2 - my1);
          return area > maxArea ? det : max;
        }, personDetections[0]);

        // Intake includes the entire scene: the organizer and earlier actions
        // must not disappear with a crop or a fragmented person track. The
        // verifier must visually establish continuity, never infer identity
        // from the winning track. Fall evidence keeps its existing crop.
        const crop = detectMode === "intake"
          ? imageUrl
          : cropFromImage(image, largestDet.box, 30);
        if (crop) {
          newCrops.push(crop);
          const selection = selectedEvidence.find(
            ({ frameIndex }) => frameIndex === k,
          );
          if (selection) {
            preparedSelections.push(selection);
            const localScore = scores.find(
              (score: any) => score.frameIndex === k,
            );
            const intakeLocalScore = intakeSelection?.frameScores.find(
              (score) => score.frameIndex === k && score.handDistance !== null,
            );
            preparedEvidenceFrames.push({
              image: imageUrl,
              deepAiImage: crop,
              frameIndex: k,
              capturedAt:
                recordingTimestampsRef.current[k] || new Date().toISOString(),
              detections: detectMode === "intake" ? analysis[k]?.detections || [] : detections,
              label: `${
                detectMode === "intake" ? "Szenenbild" : medicationResolution?.interpolated
                  ? "Zwischenframe"
                  : "YOLO-Frame"
              } #${k + 1} für DeepAI-Pass ${verificationAttempt}`,
              details: {
                relevanz: `${Math.round(selection.relevance * 100)} %`,
                bildqualität: `${Math.round(selection.quality * 100)} %`,
                lokalerScore: medicationResolution?.interpolated
                  ? `${(selection.relevance * 100).toFixed(
                      1,
                    )} / 100 (interpoliert)`
                  : typeof localScore?.score === "number"
                  ? `${localScore.score.toFixed(1)} / 100`
                  : "nicht verfügbar",
                ...(intakeLocalScore
                  ? {
                      räumlicherScore: `${intakeLocalScore.spatialScore.toFixed(
                        1,
                      )} / 100`,
                      zeitlicherScore: `${intakeLocalScore.temporalScore.toFixed(
                        1,
                      )} / 100`,
                      bewegungsphase: intakeLocalScore.temporalPhase,
                      sequenzVollständigkeit: `${Math.round(
                        intakeLocalScore.sequenceCompleteness * 100,
                      )} %`,
                    }
                  : {}),
                ...(detectMode === "intake"
                  ? { evidenzQuelle: "vollständiges Szenenbild, unabhängig vom Personentrack" }
                  : medicationResolution?.interpolated
                  ? {
                      evidenzQuelle:
                        "Zwischenframe mit interpolierter YOLO-Box",
                      yoloAnker: medicationResolution.anchorFrameIndices
                        .map((index) => `#${index + 1}`)
                        .join(", "),
                    }
                  : { evidenzQuelle: "direkter YOLO-Frame" }),
                deepAiPass: `Pass #${verificationAttempt}`,
                deepAiCrop: `Crop #${newCrops.length}`,
              },
            });
          }
        }
      }
    }

    // Every retry sends the complete cumulative selection. Keep exactly that
    // set for persistence instead of duplicating frames from earlier passes.
    if (scheduledDiagnosticsRef.current) {
      scheduledDiagnosticsRef.current.selectedIndices = preparedSelections.map((item) => item.frameIndex);
      scheduledDiagnosticsRef.current.selections = [...preparedSelections];
    }
    selectedEvidenceRef.current = preparedSelections;
    preparedEvidenceRef.current = newCrops;
    const framesGoToDeepAi =
      detectMode === "intake" || flow.fallVerificationMode !== "yolo_only";
    const deepAiFrames = framesGoToDeepAi ? preparedEvidenceFrames : [];
    setDeepAiEvidenceFrames((currentFrames) =>
      verificationAttempt > 1
        ? [...currentFrames, ...deepAiFrames]
        : deepAiFrames,
    );
    setCroppedRecordings(newCrops);
    deepAiFrames.forEach((evidenceFrame, index) => {
      appendDetectionLog(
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
    appendDetectionLog(
      "Evidenz",
      detectMode === "intake" ? "Vollständige Szenenbilder wurden vorbereitet." : "Personen-Crops wurden vorbereitet.",
      newCrops.length ? "success" : "warning",
      {
        requested: framesForDeepAi.length,
        prepared: newCrops.length,
        verificationAttempt,
      },
    );
    return newCrops;
  };

  const captureLongExposure = () => {
    const canvas = longCanvasRef.current;
    if (!canvas) return null;

    try {
      return canvas.toDataURL("image/jpeg", 0.92);
    } catch {
      return null;
    }
  };

  const generateAnonymizedImages = async () => {
    if (lowPerformanceMode) return;
    if (!aiResult?.analysis?.length || !recordings.length) return;

    setAnonymize(true);
    setAnonymizedImagesLoading(true);
    setAnonymizedImages([]);

    try {
      const baseUrl = longExposureDataUrl ?? captureLongExposure();
      if (!baseUrl) return;

      const framesForDeepAi =
        selectedDeepAiFrameIndices.length > 0
          ? selectedDeepAiFrameIndices
          : recordings.map((_: string, index: number) => index);
      const output: string[] = [];
      for (const k of framesForDeepAi) {
        const detections = aiResult.analysis[k]?.detections || [];
        const svg = anonymizedSvgForDetections(
          detections,
          naturalWidthScale,
          naturalHeightScale,
        );
        const png = await compositeBaseAndSvgToPng(
          baseUrl,
          svg,
          naturalWidthScale,
          naturalHeightScale,
        );
        output.push(png);
      }
      setAnonymizedImages(output);
    } finally {
      setAnonymizedImagesLoading(false);
    }
  };

  changeDeviceRef.current = (event: React.ChangeEvent<HTMLSelectElement>) => {
    changeDevice(event);
  };

  enableCameraRef.current = () => startReader();

  disableCameraRef.current = () => stopReader();

  generateAnonymizedImagesRef.current = () => generateAnonymizedImages();

  toggleScanRef.current = () => {
    if (timer === 0) {
      void handleStart();
    } else {
      handleReset();
    }
  };

  loadDeepAiRef.current = () => loadDeepAi();

  voiceChatConclusionRef.current = () => {
    appendScenarioStatus("Chat finished");
    setGlobalInfo({
      status: "success",
      title: "Danke für deine Rückmeldung.",
      dismissAfterMs: 10_000,
      sound: "notification.mp3",
    });
  };

  voiceChatSessionStateChangeRef.current = (state: string) => {
    if (state === "started") {
      appendScenarioStatus("Chat running");
    }
  };

  useEffect(() => {
    if (lowPerformanceMode || !anonymize) {
      setLongExposureDataUrl(null);
      return;
    }
    if (!recordings.length || !longCanvasRef.current) return;

    const canvas = longCanvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = scannerDimensions.width * scale;
    const h = scannerDimensions.height * scale;
    canvas.width = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = "lighten";
    ctx.globalAlpha = 1 / recordings.length;

    let cancelled = false;
    let loaded = 0;

    const tryFinalize = () => {
      if (cancelled) return;
      if (loaded !== recordings.length) return;
      if (!anonymize) return;

      const dataUrl = captureLongExposure();
      if (dataUrl) setLongExposureDataUrl(dataUrl);
    };

    recordings.forEach((src: any) => {
      const img = new Image();
      img.src = src;
      img.onload = () => {
        if (cancelled) return;
        ctx.drawImage(img, 0, 0, w, h);
        loaded += 1;
        tryFinalize();
      };
      img.onerror = () => {
        if (cancelled) return;
        loaded += 1;
        tryFinalize();
      };
    });

    return () => {
      cancelled = true;
    };
  }, [recordings, scannerDimensions, anonymize, lowPerformanceMode]);

  const analysisControlsProps = useMemo(
    () => ({
      autoMode,
      timer,
      elapsedRecordingSeconds,
      totalRecordingSeconds: YOLO_RECORDING_DURATION_SECONDS,
      totalRecordingFrames: YOLO_RECORDING_TOTAL_FRAMES,
      aiLoading,
      aiResult,
      deepAiLoading,
      deepAiResult,
      deepAiDetect,
      onToggleAutoMode: () => setAutoMode((currentMode) => !currentMode),
      onToggleScan: () => {
        toggleScanRef.current();
      },
      onLoadDeepAi: () => {
        void loadDeepAiRef.current();
      },
      onChangeDeepAiDetect: setDeepAiDetect,
    }),
    [
      aiLoading,
      aiResult,
      autoMode,
      deepAiDetect,
      deepAiLoading,
      deepAiResult,
      elapsedRecordingSeconds,
      timer,
      YOLO_RECORDING_DURATION_SECONDS,
      YOLO_RECORDING_TOTAL_FRAMES,
    ],
  );

  const mediaDebugPanelsProps = useMemo(
    () => ({
      variant: "analysis" as const,
      aiResult,
      recordings,
      selectedDeepAiFrameIndices,
      intakeFrameScores,
      anonymize,
      longExposureDataUrl,
      longExposurePreviewUrl: longExposureDataUrl,
      anonymizedImagesLoading,
      anonymizedImages,
      croppedRecordings,
      scanError,
      loading,
      cameraEnabled,
      scannerDimensions,
      naturalWidthScale,
      naturalHeightScale,
      videoInputDevices,
      canvasRef,
      videoRef,
      longCanvasRef,
      onToggleAnonymize: () => {
        setAnonymize((prev) => {
          const next = !prev;
          if (next) {
            const dataUrl =
              longCanvasRef.current?.toDataURL("image/jpeg", 0.92) ?? null;
            setLongExposureDataUrl(dataUrl);
          } else {
            setLongExposureDataUrl(null);
          }
          return next;
        });
      },
      onGenerateAnonymizedImages: () => {
        void generateAnonymizedImagesRef.current();
      },
      onChangeDevice: (event: React.ChangeEvent<HTMLSelectElement>) => {
        changeDeviceRef.current(event);
      },
      onEnableCamera: () => {
        void enableCameraRef.current();
      },
      onDisableCamera: () => {
        void disableCameraRef.current();
      },
    }),
    [
      aiResult,
      anonymize,
      anonymizedImages,
      anonymizedImagesLoading,
      cameraEnabled,
      croppedRecordings,
      intakeFrameScores,
      loading,
      longExposureDataUrl,
      naturalHeightScale,
      naturalWidthScale,
      recordings,
      scanError,
      scannerDimensions,
      selectedDeepAiFrameIndices,
      videoInputDevices,
    ],
  );

  const cameraDebugPanelsProps = useMemo(
    () => ({
      ...mediaDebugPanelsProps,
      variant: "camera" as const,
    }),
    [mediaDebugPanelsProps],
  );

  const voiceChatController = useMemo(
    () => ({
      contextHint: scenarioChatHint,
      autoStartSignal: chatAutoStartSignal,
      onConclusion: (conclusionText: string) => {
        voiceChatConclusionRef.current(conclusionText);
      },
      onSessionStateChange: (state: string) => {
        voiceChatSessionStateChangeRef.current(state);
      },
    }),
    [chatAutoStartSignal, scenarioChatHint],
  );

  useVideoScanSettingsContent({
    analysisControlsProps,
    mediaDebugPanelsProps,
    cameraDebugPanelsProps,
    setSettingsImageAnalysisContent,
    setSettingsCameraContent,
    deepAiResult,
    setSettingsDeepAiResult,
    setVoiceChatController,
    voiceChatController,
  });

  function captureIntakeCameraFrame(maxWidth: number) {
    const video = videoRef.current;
    if (!video?.videoWidth || !video.videoHeight || video.readyState < 2 || cameraPausedForCallRef.current) return null;
    const canvas = backgroundCanvasRef.current ??= document.createElement("canvas");
    const ratio = Math.min(1, maxWidth / video.videoWidth, (2 * maxWidth) / video.videoHeight);
    const width = Math.max(1, Math.round(video.videoWidth * ratio));
    const height = Math.max(1, Math.round(video.videoHeight * ratio));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, width, height);
    return canvas.toDataURL("image/jpeg", 0.85);
  }

  const savedIntakeBackground = useIntakeBackground({
    disabled: isIntakeDemo,
    setCameraOwned: setBackgroundCameraOwned,
    ensureCamera: async () => {
      if (!cameraPausedForCallRef.current && !videoRef.current?.srcObject && !cameraNeededRef.current)
        await startReader(undefined, medicationFlow.resolution);
    },
    captureFrame: () => captureIntakeCameraFrame(500),
  });

  useMedicationIntake({
    addressMode,
    disabled: isIntakeDemo,
    sampleIntervalMs: medicationFlow.sampleIntervalMs,
    setCameraOwned: setIntakeCameraOwned,
    ensureCamera: async () => {
      if (!cameraPausedForCallRef.current && !videoRef.current?.srcObject && !cameraNeededRef.current) await startReader(undefined, medicationFlow.resolution);
    },
    captureFrame: (saveAllFrames) => saveAllFrames && (canvasRef.current?.width ?? 0) < 1000
      ? captureIntakeCameraFrame(1000)
      : captureFrame(),
    personTracking: intakePersonTracking.enabled,
    observePoses: async frames => {
      const response = await fetch("/api/yolo", {
        method: "POST", headers: pairedDeviceHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ images: frames.map(frame => frame.image), detect: "yolo" }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) throw new Error("YOLO unavailable");
      const data = await response.json();
      return Array.isArray(data.analysis) ? data.analysis : [];
    },
    canAnalyze: () => !activeDetectionRunRef.current && !scanning && !deepAiLoading && !aiLoading,
    analyze: async (frames, context) => {
      continuousAnalysisRef.current = context?.withoutAnaboxTrigger === true;
      scheduledTestRef.current = context?.isTest === true;
      scheduledCupRemovedAtRef.current = context?.cupRemovedAt || null;
      const analysisStartedAt = Date.now();
      const analysisStartedAtMonotonic = performance.now();
      scheduledDiagnosticsRef.current = { logs: [], analysis: [], scores: [], selectedIndices: [], selections: [] };
      const observationMs = frames.length > 1
        ? Date.parse(frames[frames.length - 1].capturedAt) - Date.parse(frames[0].capturedAt)
        : 0;
      const run = createDetectionRun({ ...medicationFlow, observationMs,
        ...(context?.withoutAnaboxTrigger ? { sampleIntervalMs: CONTINUOUS_SAMPLE_MS, yoloFrameStride: 1, triggerMode: "scheduled" as const } : {}),
      }, "pill_dispenser");
      scheduledAnalysisRef.current = true;
      scheduledResultRef.current = null;
      activeDetectionRunRef.current = run;
      setDiagnosticRun(run);
      autoModeRef.current = true;
      setAutoMode(true);
      setDeepAiDetect("intake");
      setCompletedDeepAiVerification(null);
      resetDeepAiAnalysis();
      resetYoloAnalysis();
      recordingsRef.current = frames.map(frame => frame.image);
      recordingTimestampsRef.current = frames.map(frame => frame.capturedAt);
      setRecordings(recordingsRef.current);
      // Start bounded image work alongside YOLO/DeepAI; never await it here.
      const previewBackground = context?.generatePreviews && !context.saveAllFrames ? prepareIntakeBackground(frames, { saved: savedIntakeBackground.current }) : undefined;
      try {
        if (!frames.length) {
          appendDetectionLog("Kamera", "Keine Kamerabilder für die Auswertung verfügbar.", "error");
          throw new Error("No camera frames");
        }
        const preparedPoses = context?.withoutAnaboxTrigger
          ? (frames as PoseIntakeFrame[]).map(frame => frame.pose) : undefined;
        await sendResults(recordingsRef.current, preparedPoses, "intake");
        const result = scheduledResultRef.current as DeepAiVerificationResult | null;
        if (!result) {
          const analysis = scheduledDiagnosticsRef.current?.analysis || [];
          // A complete, successful pose pass with no person is not a negative
          // intake decision. Inference errors keep their generic failure state.
          if (analysis.length === frames.length && Array.from(analysis).every((frame) => frame && !frame.error && Array.isArray(frame.detections) && frame.detections.length === 0)) {
            throw new IntakeObservationError("person_not_detected");
          }
          throw new Error("No analysis result");
        }
        return {
          runId: run.id, completedAt: new Date().toISOString(),
          tookMedication: recognizedIntake(result),
          probability: typeof result.probability === "number" ? result.probability : null,
          reason: typeof result.reason === "string" ? result.reason : "",
          frameCount: frames.length, firstFrameAt: frames[0]?.capturedAt || null,
          lastFrameAt: frames.at(-1)?.capturedAt || null,
        };
      } finally {
        const diagnostics = scheduledDiagnosticsRef.current;
        scheduledDiagnosticsRef.current = null;
        if (diagnostics) context?.onDiagnostics(buildIntakeDiagnostics({
          runId: run.id,
          startedAt: analysisStartedAt,
          processingDurationMs: performance.now() - analysisStartedAtMonotonic,
          timestamps: frames.map(frame => frame.capturedAt),
          algorithm: {
            saveAllFrames: context?.saveAllFrames === true,
            generatePreviews: context?.generatePreviews === true,
            enableMediaPipe: context?.enableMediaPipe === true,
            mediaPipeAllFrames: context?.mediaPipeAllFrames === true,
            withoutAnaboxTrigger: context?.withoutAnaboxTrigger === true,
            maxVerificationAttempts: context?.withoutAnaboxTrigger ? 2 : MAX_DEEPAI_VERIFICATION_ATTEMPTS,
            sampleIntervalMs: run.flow.sampleIntervalMs,
            yoloBatchSize: medicationFlow.yoloBatchSize,
            scoringMode: "hand-aware-v2",
            preRollMs: PRE_ROLL_MS,
            evidenceSelectionMode: "scene-context-v3",
            cupRemovedAt: context?.cupRemovedAt || null,
            firstFrameRelativeToRemovalMs: context?.cupRemovedAt && frames.length
              ? Date.parse(frames[0].capturedAt) - Date.parse(context.cupRemovedAt)
              : null,
          },
          result: scheduledResultRef.current,
          ...diagnostics,
        }));
        if (diagnostics && context?.generatePreviews) {
          // Capture immutable run inputs; do not await optional work in the
          // detection/chat critical path or read mutable refs after a new run.
          const previewInput = { runId: run.id, frames, analysis: diagnostics.analysis, selections: diagnostics.selections, background: previewBackground, saveAllFrames: context.saveAllFrames, enableMediaPipe: context.enableMediaPipe, mediaPipeAllFrames: context.mediaPipeAllFrames, shouldContinue: context.shouldContinuePreviews };
          window.setTimeout(() => {
            void generateIntakePreviews(previewInput).then(context.onPreviews);
          }, 0);
        }
        // Evidence is persisted by the existing detection event effect; original footage stays in memory; opted-in previews store resized JPEGs.
        if (!scheduledResultRef.current) {
          releaseActiveDetectionRun();
          recordingsRef.current = [];
          recordingTimestampsRef.current = [];
          setRecordings([]);
          setCroppedRecordings([]);
          setAnonymizedImages([]);
        }
      }
    },
  });

  const { latestEvent } = useContext(DeviceDataContext);

  // A new event triggers a run once, even when the scenario or settings change.
  const onDispenserEvent = useEffectEvent((event: NonNullable<typeof latestEvent>) => {
    if (event.k === "bt") {
      if (intakeWithoutAnaboxTrigger) return;
      if (!intakeDetectionEnabled) {
        appendDetectionLog(
          "Trigger",
          "Pillenspender-Ereignis ignoriert: Einnahmeerkennung ist deaktiviert.",
          "warning",
          { source: "pill_dispenser" },
        );
        return;
      }
      appendDetectionLog(
        "Trigger",
        "Pillenspender-Hardwareereignis empfangen.",
        "success",
        { source: "pill_dispenser" },
      );
      setAutoMode(true);
      setDeepAiDetect("intake");
      if (activeScenario) {
        appendScenarioStatus("Waiting for dispenser opening");
      }
      void handleStart(createDetectionRun(medicationFlow, "pill_dispenser"));
    }

    if (event.k === "al") {
      if (activeScenario) {
        appendScenarioStatus("Finish");
      }
      setActiveIntakeTime(null);
    }
  });

  useEffect(() => {
    if (latestEvent) onDispenserEvent(latestEvent);
  }, [latestEvent]);

  const finishObservation = useEffectEvent(() => {
    if (isIntakeDemo) handleStopIntakeDemo();
    else void handleReset();
  });

  useEffect(() => {
    const flow = activeDetectionRunRef.current?.flow || medicationFlow;
    const targetFrames = Math.max(
      1,
      Math.round(flow.observationMs / flow.sampleIntervalMs),
    );
    if (timer >= targetFrames) finishObservation();
  }, [timer, medicationFlow]);

  const sendLog = (log: {
    type: string;
    meta: any;
    event?: ReturnType<typeof buildDetectionEvent>;
  }) => {
    if (!aiLogDeviceId) {
      appendDetectionLog(
        "API",
        "Event wird nicht gespeichert: AVATARMEDIKI_DEVICE_ID fehlt.",
        "warning",
      );
      return;
    }

    const calendarEntries = todayEntries
      .map((entry) => entry.id)
      .filter((id): id is string => Boolean(id));

    appendDetectionLog("API", "Detection-Event wird gespeichert.", "info", {
      deviceId: aiLogDeviceId,
      patientId: patientId || "nicht konfiguriert",
      type: log.event?.type || log.type,
      evidenceFrames: log.event?.evidence.length || 0,
    });

    logAiResult({
      deviceId: aiLogDeviceId,
      ...log,
      calendarEntries,
      patient: patientId || undefined,
    })
      .unwrap()
      .then(() => {
        appendDetectionLog(
          "API",
          "Detection-Event wurde erfolgreich gespeichert.",
          "success",
          { runId: log.event?.runId || "legacy-log" },
        );
      })
      .catch((error) => {
        appendDetectionLog(
          "API",
          "Detection-Event konnte nicht gespeichert werden.",
          "error",
          { error: readableError(error) },
        );
        console.error(error);
      });
  };

  // The monitor owns its timer and frame buffer for the lifetime of the flow.
  // Read current callbacks without discarding buffered frames on unrelated updates.
  const logFall = useEffectEvent(sendLog);
  const prepareFallEvidence = useEffectEvent(cropPersons);
  const verifyFall = useEffectEvent(loadDeepAi);
  const interruptForFallTest = useEffectEvent(stopBlockingDetectionsForFallTest);
  const releaseFallRun = useEffectEvent(releaseActiveDetectionRun);

  useEffect(() => {
    let stopped = false;
    let requestRunning = false;
    let developerTestIntervalId: number | null = null;
    let developerTestTimeoutId: number | null = null;
    const flow = fallFlow;
    const observationIntervalMs =
      flow.observationIntervalMs || flow.sampleIntervalMs;
    const maxBufferedFrames = Math.max(
      flow.evidence.maxFrames,
      Math.ceil(flow.rollingBufferMs / observationIntervalMs) *
        flow.yoloBatchSize,
    );

    const clearDeveloperTestSchedule = () => {
      if (developerTestIntervalId !== null) {
        window.clearInterval(developerTestIntervalId);
        developerTestIntervalId = null;
      }
      if (developerTestTimeoutId !== null) {
        window.clearTimeout(developerTestTimeoutId);
        developerTestTimeoutId = null;
      }
    };

    const finishDeveloperTestWithoutCandidate = (run: DetectionRun) => {
      if (fallDeveloperTestRunRef.current?.id !== run.id) return;

      clearDeveloperTestSchedule();
      const stats = fallDeveloperTestStatsRef.current;
      const sampledFrames = stats?.runId === run.id ? stats.sampledFrames : 0;
      const highestYoloScore =
        stats?.runId === run.id ? stats.highestYoloScore : 0;
      const result = {
        testRun: true,
        verificationMode: flow.fallVerificationMode,
        sampledFrames,
        highestYoloScore,
        probability: Math.round(Math.max(0, Math.min(100, highestYoloScore))),
        fallCandidate: false,
        conclusion:
          "Im Testlauf wurde kein Sturzkandidat mit zwei YOLO-Treffern in Folge erkannt.",
      };
      setDiagnosticResult(result);
      appendDetectionLog(
        "Ergebnis",
        "Sturzerkennungs-Testlauf abgeschlossen: kein Sturzkandidat.",
        "success",
        {
          runId: run.id,
          sampledFrames,
          highestYoloScore: Math.round(highestYoloScore * 100) / 100,
          requiredCandidates: 2,
        },
      );
      fallDeveloperTestRunRef.current = null;
      fallDeveloperTestStatsRef.current = null;
      fallCandidateCountRef.current = 0;
      fallMonitorFramesRef.current = [];
    };

    const analyzeFallFrame = async (image: string) => {
      const response = await fetch("/api/yolo", {
        method: "POST",
        headers: pairedDeviceHeaders({ "content-type": "application/json" }),
        body: JSON.stringify({ images: [image], detect: "yolo" }),
      });
      if (!response.ok) throw new Error(`YOLO returned ${response.status}`);
      const result = await response.json();
      return result?.analysis?.[0];
    };

    const processFallCandidate = async (developerTestRun?: DetectionRun) => {
      fallMonitorBusyRef.current = true;
      fallCooldownUntilRef.current = Date.now() + 2 * 60_000;
      appendDetectionLog(
        "Sturz",
        "Sturzkandidat wird mit zusätzlichen Frames überprüft.",
        "warning",
        { bufferedFrames: fallMonitorFramesRef.current.length },
      );

      for (let index = 0; index < 3 && !stopped; index += 1) {
        await new Promise<void>((resolve) =>
          window.setTimeout(resolve, flow.sampleIntervalMs),
        );
        const image = captureFrame();
        if (!image) continue;
        try {
          const analysis = await analyzeFallFrame(image);
          const score = getFallFrameScore(analysis, 0).score;
          fallMonitorFramesRef.current = [
            ...fallMonitorFramesRef.current,
            { image, capturedAt: new Date().toISOString(), analysis, score },
          ].slice(-maxBufferedFrames);
        } catch (error) {
          console.error("Background post-fall sampling failed:", error);
        }
      }

      if (stopped) {
        fallMonitorBusyRef.current = false;
        return;
      }
      const bufferedFrames = [...fallMonitorFramesRef.current];
      if (bufferedFrames.length < flow.evidence.minFrames) {
        appendDetectionLog(
          "Sturz",
          "Sturzkandidat verworfen: zu wenige Frames.",
          "warning",
          { bufferedFrames: bufferedFrames.length },
        );
        fallMonitorBusyRef.current = false;
        fallCandidateCountRef.current = 0;
        fallMonitorFramesRef.current = [];
        return;
      }
      const fallRun = {
        ...(developerTestRun ||
          createDetectionRun(flow, "continuous_yolo_candidate")),
        startedAt: bufferedFrames[0].capturedAt,
      };
      activeDetectionRunRef.current = fallRun;
      setDiagnosticRun(fallRun);
      setCompletedDeepAiVerification(null);
      setDeepAiEvidenceFrames([]);
      recordingsRef.current = bufferedFrames.map(({ image }) => image);
      recordingTimestampsRef.current = bufferedFrames.map(
        ({ capturedAt }) => capturedAt,
      );
      setRecordings(recordingsRef.current);
      setDeepAiDetect("fall");
      setGlobalInfo({
        status: "analyzing",
        title: "Ein möglicher Sturz wird überprüft...",
      });

      try {
        const prepared = await prepareFallEvidence(
          { analysis: bufferedFrames.map(({ analysis }) => analysis) },
          recordingsRef.current,
          "fall",
        );
        if (flow.fallVerificationMode === "yolo_only") {
          const highestYoloScore = Math.max(
            0,
            ...bufferedFrames.map(({ score }) => score),
          );
          const localConfidence = Math.min(1, highestYoloScore / 100);
          const localResult = {
            fallDetected: true,
            probability: Math.round(localConfidence * 100),
            reason:
              "Möglicher Sturz wurde ausschließlich anhand der lokalen YOLO-Pose erkannt; DeepAI wurde nicht aufgerufen.",
            verificationMode: "yolo_only",
            yoloScore: highestYoloScore,
          };
          const event = buildDetectionEvent({
            run: fallRun,
            result: localResult,
            localConfidence,
            evidence: preparedEvidenceRef.current.map((dataUrl, index) => {
              const selection = selectedEvidenceRef.current[index];
              return {
                dataUrl,
                capturedAt:
                  recordingTimestampsRef.current[selection?.frameIndex] ||
                  new Date().toISOString(),
                sourceFrameIndex: selection?.frameIndex ?? index,
                relevance: selection?.relevance ?? 0,
              };
            }),
            debug: {
              sourceFrameCount: recordingsRef.current.length,
              selectedFrames: selectedEvidenceRef.current,
              verificationMode: "yolo_only",
              yoloFrameScores: bufferedFrames.map(({ score }, frameIndex) => ({
                frameIndex,
                score,
              })),
            },
          });
          setDiagnosticResult(localResult);
          appendDetectionLog(
            "Ergebnis",
            "Sturzerkennung lokal mit YOLO abgeschlossen; DeepAI wurde übersprungen.",
            "success",
            {
              verificationMode: "yolo_only",
              highestYoloScore: Math.round(highestYoloScore * 100) / 100,
              evidenceFrames: event.evidence.length,
              totalTokens: 0,
              estimatedCostUsd: 0,
            },
          );
          logFall({
            type: `detection:${event.type}`,
            meta: localResult,
            event,
          });
          setGlobalInfo({
            status: "warning",
            title: "Ein möglicher Sturz wurde mit YOLO erkannt.",
            reasonText: localResult.reason,
            reasonProbability: localResult.probability,
          });
          releaseFallRun();
          return;
        }
        if (prepared.length > 0) {
          await verifyFall(prepared, "fall");
        } else {
          appendDetectionLog(
            "Sturz",
            "Sturzkandidat ohne verwendbare Personen-Crops verworfen.",
            "warning",
          );
          releaseFallRun();
          setGlobalInfo({
            status: "warning",
            title: "Der mögliche Sturz konnte nicht verifiziert werden.",
          });
        }
      } catch (error) {
        releaseFallRun();
        appendDetectionLog(
          "Sturz",
          "Verifikation des Sturzkandidaten fehlgeschlagen.",
          "error",
          { error: readableError(error) },
        );
        console.error("Background fall verification failed:", error);
      } finally {
        fallMonitorBusyRef.current = false;
        fallCandidateCountRef.current = 0;
        fallMonitorFramesRef.current = [];
      }
    };

    const sampleFallDetection = async (developerTestRun?: DetectionRun) => {
      if (
        developerTestRun &&
        fallDeveloperTestRunRef.current?.id !== developerTestRun.id
      ) {
        return;
      }
      const interruptingRun = activeDetectionRunRef.current;
      if (interruptingRun && shouldPauseFlow(flow, interruptingRun.flow)) {
        if (fallPausedByRunRef.current !== interruptingRun.id) {
          fallPausedByRunRef.current = interruptingRun.id;
          fallMonitorFramesRef.current = [];
          fallCandidateCountRef.current = 0;
          appendDetectionLog(
            "Scheduler",
            "Sturzerkennung pausiert für den höher priorisierten Intake-Flow.",
            "info",
            {
              pausedFlow: flow.type,
              activeFlow: interruptingRun.flow.type,
              activeRunId: interruptingRun.id,
              activePriority: interruptingRun.flow.resources.priority,
              pausedPriority: flow.resources.priority,
              clearedBufferedFrames: true,
            },
          );
        }
        return;
      }
      if (fallPausedByRunRef.current) {
        appendDetectionLog(
          "Scheduler",
          "Sturzerkennung nach dem exklusiven Flow fortgesetzt.",
          "success",
          {
            resumedFlow: flow.type,
            previousRunId: fallPausedByRunRef.current,
          },
        );
        fallPausedByRunRef.current = null;
      }
      if (
        stopped ||
        requestRunning ||
        fallMonitorBusyRef.current ||
        Date.now() < fallCooldownUntilRef.current
      ) {
        return;
      }

      requestRunning = true;

      try {
        for (
          let sampleIndex = 0;
          sampleIndex < flow.yoloBatchSize && !stopped;
          sampleIndex += 1
        ) {
          if (sampleIndex > 0) {
            await new Promise<void>((resolve) =>
              window.setTimeout(resolve, flow.sampleIntervalMs),
            );
          }
          const image = captureFrame();
          if (!image) continue;

          const analysis = await analyzeFallFrame(image);
          const score = getFallFrameScore(analysis, 0).score;
          if (
            developerTestRun &&
            fallDeveloperTestStatsRef.current?.runId === developerTestRun.id
          ) {
            fallDeveloperTestStatsRef.current.sampledFrames += 1;
            fallDeveloperTestStatsRef.current.highestYoloScore = Math.max(
              fallDeveloperTestStatsRef.current.highestYoloScore,
              score,
            );
          }
          fallMonitorFramesRef.current = [
            ...fallMonitorFramesRef.current,
            {
              image,
              capturedAt: new Date().toISOString(),
              analysis,
              score,
            },
          ].slice(-maxBufferedFrames);

          const probable = score / 100 >= flow.candidateThreshold;
          fallCandidateCountRef.current = probable
            ? fallCandidateCountRef.current + 1
            : 0;
          if (probable) {
            const currentFrame =
              fallMonitorFramesRef.current[
                fallMonitorFramesRef.current.length - 1
              ];
            setDiagnosticFrame({
              image,
              frameIndex: fallMonitorFramesRef.current.length - 1,
              capturedAt: currentFrame?.capturedAt || new Date().toISOString(),
              detections: analysis?.detections || [],
              label: "Mögliche Sturzpose mit YOLO-Overlay",
              details: {
                sturzScore: `${score.toFixed(1)} / 100`,
                schwelle: `${Math.round(flow.candidateThreshold * 100)} / 100`,
                trefferInFolge: fallCandidateCountRef.current,
                benötigteTreffer: 2,
              },
            });
            appendDetectionLog(
              "Sturz",
              "YOLO meldet eine mögliche Sturzpose.",
              "warning",
              {
                score: Math.round(score * 100) / 100,
                consecutiveCandidates: fallCandidateCountRef.current,
                requiredCandidates: 2,
              },
            );
          }
          if (fallCandidateCountRef.current >= 2) {
            if (
              developerTestRun &&
              fallDeveloperTestRunRef.current?.id !== developerTestRun.id
            ) {
              return;
            }
            if (developerTestRun) {
              clearDeveloperTestSchedule();
              fallDeveloperTestRunRef.current = null;
              fallDeveloperTestStatsRef.current = null;
            }
            await processFallCandidate(developerTestRun);
            return;
          }
        }
      } catch (error) {
        appendDetectionLog(
          "Sturz",
          "Hintergrund-Sampling fehlgeschlagen.",
          "error",
          { error: readableError(error) },
        );
        console.error("Background fall sampling failed:", error);
      } finally {
        requestRunning = false;
      }
    };

    const handleDeveloperTest = (event: Event) => {
      const detail = (event as CustomEvent<{ flow?: string }>).detail;
      if (detail?.flow !== "fall") return;

      setDetectionSidebarOpen(true);
      interruptForFallTest();
      fallCooldownUntilRef.current = 0;
      fallMonitorBusyRef.current = false;
      if (!videoRef.current?.srcObject) {
        appendDetectionLog(
          "Trigger",
          "Kamera wird für den Sturzerkennungs-Test gestartet.",
          "info",
          { source: "developer", resolution: flow.resolution },
        );
        void startFallCamera().then(() => {
          window.setTimeout(() => {
            if (videoRef.current?.srcObject) {
              window.dispatchEvent(
                new CustomEvent(DETECTION_DEVELOPER_TEST_EVENT, {
                  detail: { flow: "fall" },
                }),
              );
              return;
            }
            appendDetectionLog(
              "Trigger",
              "Sturzerkennungs-Test nicht gestartet: Kamera ist nicht verfügbar.",
              "error",
              { source: "developer" },
            );
          }, 100);
        });
        return;
      }
      if (requestRunning) {
        appendDetectionLog(
          "Flow",
          "Lokales YOLO schließt einen vorherigen Frame ab; der Sturztest beginnt mit dem nächsten Intervall.",
          "info",
        );
      }
      if (fallDeveloperTestRunRef.current) {
        clearDeveloperTestSchedule();
        appendDetectionLog(
          "Flow",
          "Vorheriger Sturzerkennungs-Testlauf wird durch einen neuen Test ersetzt.",
          "info",
          { previousRunId: fallDeveloperTestRunRef.current.id },
        );
      }
      const developerTestFlow = {
        ...flow,
        resources: {
          ...flow.resources,
          priority: 200,
          mode: "exclusive" as const,
          pauseLowerPriority: true,
        },
      };
      const developerTestRun = createDetectionRun(
        developerTestFlow,
        "developer_test",
      );
      fallDeveloperTestRunRef.current = developerTestRun;
      fallDeveloperTestStatsRef.current = {
        runId: developerTestRun.id,
        sampledFrames: 0,
        highestYoloScore: 0,
      };
      fallMonitorFramesRef.current = [];
      fallCandidateCountRef.current = 0;
      activeDetectionRunRef.current = developerTestRun;
      setDiagnosticRun(developerTestRun);
      setDiagnosticResult(null);
      setCompletedDeepAiVerification(null);
      setDeepAiEvidenceFrames([]);
      setDeepAiDetect("fall");
      appendDetectionLog(
        "Flow",
        "Sturzerkennungs-Testlauf gestartet.",
        "success",
        {
          runId: developerTestRun.id,
          source: "developer",
          observationIntervalMs,
          samplingRateFps: flow.yoloBatchSize,
          resolution: flow.resolution,
          verificationMode: flow.fallVerificationMode || "yolo_plus_deepai",
          priority: developerTestRun.flow.resources.priority,
          resourceMode: developerTestRun.flow.resources.mode,
        },
      );
      developerTestIntervalId = window.setInterval(
        () => void sampleFallDetection(developerTestRun),
        observationIntervalMs,
      );
      developerTestTimeoutId = window.setTimeout(
        () => finishDeveloperTestWithoutCandidate(developerTestRun),
        flow.observationMs,
      );
      void sampleFallDetection(developerTestRun);
    };

    window.addEventListener(
      DETECTION_DEVELOPER_TEST_EVENT,
      handleDeveloperTest,
    );
    if (!cameraEnabled || !fallDetectionEnabled) {
      return () =>
        window.removeEventListener(
          DETECTION_DEVELOPER_TEST_EVENT,
          handleDeveloperTest,
        );
    }

    const intervalId = window.setInterval(() => {
      if (!fallDeveloperTestRunRef.current) {
        void sampleFallDetection();
      }
    }, observationIntervalMs);
    if (!fallDeveloperTestRunRef.current) {
      void sampleFallDetection();
    }

    return () => {
      stopped = true;
      window.clearInterval(intervalId);
      clearDeveloperTestSchedule();
      fallDeveloperTestRunRef.current = null;
      fallDeveloperTestStatsRef.current = null;
      window.removeEventListener(
        DETECTION_DEVELOPER_TEST_EVENT,
        handleDeveloperTest,
      );
      fallMonitorFramesRef.current = [];
      fallCandidateCountRef.current = 0;
    };
  }, [appendDetectionLog, cameraEnabled, fallDetectionEnabled, fallFlow, setGlobalInfo]);

  const upcomingTodayEntries = todayEntries
    .filter((entry) => {
      if (!entry.date || entry.intake?.time) return false;
      const timestamp = new Date(entry.date).getTime();
      return !Number.isNaN(timestamp);
    })
    .sort(
      (a, b) =>
        new Date(a.date as string).getTime() -
        new Date(b.date as string).getTime(),
    );
  const nextTodayEntry =
    upcomingTodayEntries.find(
      (entry) => new Date(entry.date as string).getTime() >= Date.now(),
    ) || upcomingTodayEntries[0];
  const fallbackNextIntakeTime =
    activeIntakeTime ||
    intakeTimes
      ?.filter((time) => time >= Date.now())
      .sort((a, b) => a - b)[0] ||
    null;
  const nextIntakeTimestamp = nextTodayEntry?.date
    ? new Date(nextTodayEntry.date).getTime()
    : fallbackNextIntakeTime;
  const nextIntakeTimeLabel = nextIntakeTimestamp
    ? new Date(nextIntakeTimestamp).toLocaleTimeString("de-DE", {
        timeZone,
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Derzeit keine Zeit geladen";
  const nextIntakeDateTimeLabel = formatNextIntakeDateTime(nextIntakeTimestamp);
  const nextMedicationName =
    nextTodayEntry?.localMedicationData?.meta?.name || null;
  const openTodayEntriesCount = todayEntries.filter(
    (entry) => !entry.intake?.time,
  ).length;

  useEffect(() => {
    if (!showMedicationOverview || activeScenario !== "scenario5") {
      return;
    }

    const nextIntakeTitle = nextMedicationName
      ? `Naechste Einnahme: ${nextMedicationName}`
      : "Naechste Einnahme";

    setGlobalInfo({
      status: "info",
      title: nextIntakeTitle,
      details: [
        `Zeitpunkt: ${nextIntakeDateTimeLabel}`,
        `Zeit: ${nextIntakeTimeLabel}`,
        `Offene Einnahmen heute: ${openTodayEntriesCount}`,
      ].join("\n"),
    });
  }, [
    activeScenario,
    nextIntakeDateTimeLabel,
    nextIntakeTimeLabel,
    nextMedicationName,
    openTodayEntriesCount,
    setGlobalInfo,
    showMedicationOverview,
  ]);

  // Store and present each completed verification once. A change to the frame
  // scores or the current scenario must not submit the same evidence again.
  const onVerification = useEffectEvent((verification: NonNullable<typeof completedDeepAiVerification>) => {
    const completedResult = verification.result;
    const completedDetect = verification.detectMode;
    if (!completedResult || !completedDetect) return;

    if (typeof completedResult.probability === "number" || (scheduledAnalysisRef.current && completedDetect === "intake")) {
      const run =
        activeDetectionRunRef.current ||
        createDetectionRun(
          completedDetect === "fall" ? fallFlow : medicationFlow,
          "manual",
        );
      const selections = selectedEvidenceRef.current;
      const relevanceValues = selections.map(({ relevance }) => relevance);
      const localConfidence = relevanceValues.length
        ? Math.min(1, Math.max(...relevanceValues))
        : null;
      const event = buildDetectionEvent({
        run,
        result: completedResult,
        localConfidence,
        evidence: preparedEvidenceRef.current.map((dataUrl, index) => {
          const selection = selections[index];
          return {
            dataUrl,
            capturedAt:
              recordingTimestampsRef.current[selection?.frameIndex] ||
              new Date().toISOString(),
            sourceFrameIndex: selection?.frameIndex ?? index,
            relevance: selection?.relevance ?? 0,
          };
        }),
        debug: {
          sourceFrameCount: recordingsRef.current.length,
          selectedFrames: selections,
          deepAiVerificationAttempts:
            completedResult.deepAiVerificationAttempts ?? 1,
          yoloFrameScores:
            completedDetect === "intake" ? intakeFrameScores : undefined,
        },
      });
      appendDetectionLog(
        "Ergebnis",
        "Detection-Event wurde erstellt.",
        "success",
        {
          runId: event.runId,
          status: event.status,
          localConfidence: event.localConfidence,
          aiConfidence: event.aiConfidence,
          evidenceFrames: event.evidence.length,
        },
      );
      if ((isIntakeDemo || scheduledTestRef.current) && completedDetect === "intake") {
        appendDetectionLog(
          "Demo",
          "Summit-Testlauf wird nicht als Patienteneinnahme gespeichert.",
          "info",
          { runId: event.runId },
        );
      } else {
        sendLog({
          type: `detection:${event.type}`,
          meta: completedResult,
          event,
        });
      }
      releaseActiveDetectionRun();
      if (scheduledAnalysisRef.current && completedDetect === "intake") {
        recordingsRef.current = [];
        recordingTimestampsRef.current = [];
        preparedEvidenceRef.current = [];
        setRecordings([]);
        setCroppedRecordings([]);
        setAnonymizedImages([]);
        setDiagnosticFrame(null);
      }
    }

    if (completedDetect === "intake" && !isIntakeDemo && !scheduledAnalysisRef.current) {
      const tookMedication =
        completedResult.tookMedication === true ||
        (typeof completedResult.probability === "number" &&
          completedResult.probability >= 50);

      if (tookMedication) {
        if (activeScenario) {
          appendScenarioStatus("Above 50%");
        }
        setGlobalInfo({
          status: "success",
          title: "Medikamente eingenommen",
          sound: "notification.mp3",
          reasonText:
            typeof completedResult.reason === "string"
              ? completedResult.reason
              : "",
          reasonProbability:
            typeof completedResult.probability === "number"
              ? completedResult.probability
              : undefined,
        });
      } else if (completedResult.probability !== undefined) {
        if (activeScenario) {
          appendScenarioStatus("Below 50%");
        }
        setGlobalInfo({
          status: "error",
          title: "Deine Medikamenteneinnahme wurde nicht erkannt",
          sound: "notification.mp3",
          reasonText:
            typeof completedResult.reason === "string"
              ? completedResult.reason
              : "",
          reasonProbability:
            typeof completedResult.probability === "number"
              ? completedResult.probability
              : undefined,
        });
      }
    }

    if (completedDetect === "fall") {
      const fallDetected =
        completedResult.fallDetected === true ||
        (typeof completedResult.probability === "number" &&
          completedResult.probability >= 70);

      if (fallDetected) {
        if (activeScenario) {
          appendScenarioStatus("Fall detected");
        }
        setGlobalInfo({
          status: "warning",
          title: "Ein möglicher Sturz wurde erkannt. Brauchst du Hilfe?",
          sound: "alarmclock.mp3",
          reasonText:
            typeof completedResult.reason === "string"
              ? completedResult.reason
              : "",
          reasonProbability:
            typeof completedResult.probability === "number"
              ? completedResult.probability
              : undefined,
        });
      } else if (completedResult.probability !== undefined) {
        if (activeScenario) {
          appendScenarioStatus("No fall detected");
        }
        setGlobalInfo({
          status: "success",
          title: "Es wurde kein Sturz erkannt.",
          sound: "notification.mp3",
          reasonText:
            typeof completedResult.reason === "string"
              ? completedResult.reason
              : "",
          reasonProbability:
            typeof completedResult.probability === "number"
              ? completedResult.probability
              : undefined,
        });
      }
    }
  });

  useEffect(() => {
    if (completedDeepAiVerification) onVerification(completedDeepAiVerification);
  }, [completedDeepAiVerification]);

  const [createCalendarEntry] = useCreateCalendarEntryMutation();

  const handleCreateEntry = async (offsetMs = 1 * 60 * 1000) => {
    try {
      await createCalendarEntry({
        calendarId: runtimeConfig.calendarId || "----",
        rrule: {
          freq: "DAILY",
          byweekday: [0, 1, 2, 3, 4, 5, 6],
          exclude: [],
        },
        patient: patientId || "----",
        date: new Date(Date.now() + offsetMs).toISOString(),
        timeCategory: "afternoon",
        instruction: "Take now",
      }).unwrap();

      setIntakeTimes([Date.now() + offsetMs]);
    } catch (error) {
      console.error("Failed to create calendar entry:", error);
    }
  };

  const startScenarioOne = () => {
    startScenarioWithOptionalDelay("scenario1", runScenarioOne);
  };

  const handleScenarioTwoBelow50 = () => {
    setGlobalInfo({
      status: "error",
      title: "Das Medikament wurde entnommen, aber nicht eingenommen.",
    });
  };

  const handleScenarioThreeChat = () => {
    appendScenarioStatus("Waiting for answer");
    setGlobalInfo({
      status: "question",
      title: "Test: Hast du deine Medikamente genommen?",
      actionLabel: "Beantworten",
      onAction: () => {
        setScenarioChatHint(
          "Die Person wurde an die Medikamenteneinnahme erinnert, hat das Medikament entnommen, aber noch nicht eingenommen. Frage kurz und freundlich nach dem Grund, beachte die konfigurierte Anrede und reagiere empathisch.",
        );
        setChatAutoStartSignal(Date.now());
        setGlobalInfo({
          status: "question",
          title: "Die Sprachverbindung wird aufgebaut …",
          medicationChat: true,
        });
      },
    });
  };

  const handleScenarioFourReminder = () => {
    setGlobalInfo({
      status: "info",
      title: "Erneute Erinnerung: Bitte nimm jetzt dein Medikament ein.",
    });
  };

  const triggerWaitingForIntakeTimeLed = async () => {
    const target = runtimeConfig.avatarMedikiDeviceId?.trim();
    if (!target || !/^[a-f0-9]{24}$/i.test(target)) return;
    try {
      const response = await fetch(
        `/api/proxy/devices/ledlight/${target}`,
        {
          method: "POST",
          headers: pairedDeviceHeaders({
            Accept: "application/json",
            "Content-Type": "application/json",
          }),
          body: JSON.stringify(WAITING_FOR_INTAKE_LED_PAYLOAD),
        },
      );

      if (!response.ok) {
        throw new Error(`LED request failed with status ${response.status}`);
      }
    } catch (error) {
      console.error("Failed to trigger waiting-for-intake LED:", error);
    }
  };

  const continueAfterWaitingForIntakeTime = async (scenarioId: ScenarioId) => {
    const requestId = waitingForIntakeTimeRequestId.current + 1;
    waitingForIntakeTimeRequestId.current = requestId;
    clearScenarioTimers();

    await handleCreateEntry(4000);

    if (waitingForIntakeTimeRequestId.current !== requestId) {
      return;
    }

    await triggerWaitingForIntakeTimeLed();

    if (waitingForIntakeTimeRequestId.current !== requestId) {
      return;
    }

    await waitForMs(2000);

    if (waitingForIntakeTimeRequestId.current !== requestId) {
      return;
    }

    setAutoMode(true);
    setGlobalInfo({
      status: "info",
      title: "Die Analyse wird jetzt direkt gestartet.",
    });
    void handleStart();

    if (scenarioId === "scenario2") {
      scheduleScenarioStep(10000, "Below 50%", handleScenarioTwoBelow50);
      return;
    }

    if (scenarioId === "scenario4") {
      scheduleScenarioStep(
        10000,
        "Update intake time",
        handleScenarioFourReminder,
      );
    }
  };

  const startScenarioTwo = () => {
    startScenarioWithOptionalDelay("scenario2", runScenarioTwo);
  };

  const startScenarioThree = () => {
    startScenarioWithOptionalDelay("scenario3", runScenarioThree);
  };

  const startScenarioFour = () => {
    startScenarioWithOptionalDelay("scenario4", runScenarioFour);
  };

  const startScenarioFive = () => {
    startScenarioWithOptionalDelay("scenario5", runScenarioFive);
  };

  const startScenarioSix = () => {
    startScenarioWithOptionalDelay("scenario6", runScenarioSix);
  };

  const startScenarioSeven = () => {
    startScenarioWithOptionalDelay("scenario7", runScenarioSeven);
  };

  startRemoteScenarioRef.current = (scenarioId, delayed) => {
    const runByScenario: Record<ScenarioId, () => void> = {
      scenario1: runScenarioOne,
      scenario2: runScenarioTwo,
      scenario3: runScenarioThree,
      scenario4: runScenarioFour,
      scenario5: runScenarioFive,
      scenario6: runScenarioSix,
      scenario7: runScenarioSeven,
    };
    setDelayScenarioStart(delayed);
    startScenarioWithOptionalDelay(
      scenarioId,
      runByScenario[scenarioId],
      delayed,
    );
  };

  confirmRemoteScenarioIntakeRef.current = () => {
    if (activeScenarioRef.current !== "scenario1" || !scanning) return false;
    handleFinishRecording();
    return true;
  };

  useEffect(() => {
    const startRemoteScenario = (event: Event) => {
      const detail = (event as CustomEvent<CompanionScenarioStartDetail>)
        .detail;
      if (!detail) return;
      startRemoteScenarioRef.current(detail.scenarioId, detail.delayed);
      detail.handled = true;
    };
    const confirmRemoteScenarioIntake = (event: Event) => {
      const detail = (
        event as CustomEvent<CompanionScenarioConfirmIntakeDetail>
      ).detail;
      if (!detail) return;
      detail.handled = confirmRemoteScenarioIntakeRef.current();
    };
    window.addEventListener(
      COMPANION_SCENARIO_START_EVENT,
      startRemoteScenario,
    );
    window.addEventListener(
      COMPANION_SCENARIO_CONFIRM_INTAKE_EVENT,
      confirmRemoteScenarioIntake,
    );
    return () => {
      window.removeEventListener(
        COMPANION_SCENARIO_START_EVENT,
        startRemoteScenario,
      );
      window.removeEventListener(
        COMPANION_SCENARIO_CONFIRM_INTAKE_EVENT,
        confirmRemoteScenarioIntake,
      );
    };
  }, []);

  const clearScenarioPanelState = () => {
    clearScenarioTimers();
    waitingForIntakeTimeRequestId.current += 1;
    setActiveScenario(null);
    setScenarioStatusItems([]);
    setShowMedicationOverview(false);
    setScenarioChatHint(undefined);
  };

  const resetScenarioGlobalInfo = () => {
    setGlobalInfo({
      status: "idle",
      title: "",
      details: "",
      sound: "",
    });
  };

  const handleStopFallDetection = () => {
    clearScenarioTimers();

    if (scanning || timer > 0) {
      appendScenarioStatus("Recording stopped");
      handleFinishRecording();
      return;
    }

    stopScanning();
    autoModeRef.current = false;
    setAutoMode(false);
    recordingsRef.current = [];
    setRecordings([]);
    setCroppedRecordings([]);
    setDeepAiEvidenceFrames([]);
    setAnonymizedImages([]);
    setSelectedDeepAiFrameIndices([]);
    setIntakeFrameScores([]);
    setLongExposureDataUrl(null);
    setTimer(0);
    resetYoloAnalysis();
    resetDeepAiAnalysis();
    resetScenarioGlobalInfo();
    clearScenarioPanelState();
  };

  const handleSkipScenarioStatus = (item: string) => {
    const latestScenarioStatus =
      scenarioStatusItems[scenarioStatusItems.length - 1];

    if (!activeScenario || latestScenarioStatus !== item) {
      return;
    }

    clearScenarioTimers();

    if (item.toLowerCase().startsWith("scenario starts in ")) {
      if (activeScenario === "scenario1") {
        runScenarioOne();
        return;
      }

      if (activeScenario === "scenario2") {
        runScenarioTwo();
        return;
      }

      if (activeScenario === "scenario3") {
        runScenarioThree();
        return;
      }

      if (activeScenario === "scenario4") {
        runScenarioFour();
        return;
      }

      if (activeScenario === "scenario5") {
        runScenarioFive();
        return;
      }

      if (activeScenario === "scenario6") {
        runScenarioSix();
        return;
      }

      if (activeScenario === "scenario7") {
        runScenarioSeven();
      }

      return;
    }

    if (item === "Waiting for intake time") {
      void continueAfterWaitingForIntakeTime(activeScenario);
      return;
    }

    if (item !== "Waiting for dispenser opening") {
      return;
    }

    if (activeScenario === "scenario1") {
      if (!scanning && timer === 0) {
        setAutoMode(true);
        setGlobalInfo({
          status: "info",
          title: "Die Analyse wird jetzt direkt gestartet.",
        });
        void handleStart();
      }
      return;
    }

    setIntakeTimes([]);
    setActiveIntakeTime(null);

    if (activeScenario === "scenario2") {
      appendScenarioStatus("Below 50%");
      handleScenarioTwoBelow50();
      return;
    }

    if (activeScenario === "scenario3") {
      handleScenarioThreeChat();
    }
  };

  if (isIntakeDemo) {
    const intakeDemoResult =
      intakeDemoStarted && completedDeepAiVerification?.detectMode === "intake"
        ? completedDeepAiVerification.result
        : null;
    const visibleDemoError = intakeDemoStarted
      ? intakeDemoError ||
        (scanError
          ? "Die Kamera ist nicht verfügbar. Bitte prüfe die Verbindung und versuche es erneut."
          : null)
      : null;
    const intakeDemoPhase = intakeDemoResult
      ? ("result" as const)
      : visibleDemoError
        ? ("error" as const)
        : intakeDemoAnalyzing
          ? ("analyzing" as const)
          : scanning
            ? ("recording" as const)
            : intakeDemoStarted
              ? ("starting" as const)
              : ("idle" as const);

    return (
      <MedicationIntakeDemoView
        phase={intakeDemoPhase}
        elapsedSeconds={elapsedRecordingSeconds}
        durationSeconds={YOLO_RECORDING_DURATION_SECONDS}
        cameraEnabled={cameraEnabled}
        frame={diagnosticFrame}
        frameScores={intakeFrameScores}
        recordings={recordings}
        yoloAnalysis={medicationYoloAnalysisRef.current}
        selectedDeepAiFrameIndices={selectedDeepAiFrameIndices}
        evidenceFrames={deepAiEvidenceFrames}
        result={intakeDemoResult}
        error={visibleDemoError}
        naturalWidth={Math.max(naturalWidthScale, 1)}
        naturalHeight={Math.max(naturalHeightScale, 1)}
        videoWidth={Math.max(scannerDimensions.width || 1280, 1)}
        videoHeight={Math.max(scannerDimensions.height || 720, 1)}
        videoRef={videoRef}
        canvasRef={canvasRef}
        longCanvasRef={longCanvasRef}
        onStart={handleStartIntakeDemo}
        onStop={handleStopIntakeDemo}
        onReturnToStart={handleReturnIntakeDemoToStart}
      />
    );
  }

  return (
    <div className={classes}>
      <div>
        <div className={styles.aboveFold}>
          {aiLoading ? (
            <InlineLoading
              description="AI Ergebnisse laden..."
            />
          ) : deepAiResult?.reason ? (
            <div className={styles.reason}>{deepAiResult.reason}</div>
          ) : (
            <div />
          )}
        </div>
      </div>

      <div className={styles.videoel}>
        <ScenarioControls
          delayScenarioStart={delayScenarioStart}
          onToggleDelayScenarioStart={setDelayScenarioStart}
          onStartScenarioOne={startScenarioOne}
          onStartScenarioTwo={startScenarioTwo}
          onStartScenarioThree={startScenarioThree}
          onStartScenarioFour={startScenarioFour}
          onStartScenarioFive={startScenarioFive}
          onStartScenarioSix={startScenarioSix}
          onStartScenarioSeven={startScenarioSeven}
          onMockPillDispenserMoved={() => handleMockPillDispenserMoved()}
          onMockIncomingCall={() => mockIncomingCall("robert")}
        />

        {detectionSidebarOpen && (
          <React.Suspense fallback={<InlineLoading description="Diagnose wird geladen …" />}>
            <DetectionLiveLog
              open
              entries={detectionLogs}
              flow={
                diagnosticRun?.flow ||
                (deepAiDetect === "fall" ? fallFlow : medicationFlow)
              }
              run={diagnosticRun}
              scanning={scanning}
              processing={aiLoading || deepAiLoading}
              capturedFrames={recordings.length}
              frame={diagnosticFrame}
              evidenceFrames={deepAiEvidenceFrames}
              result={diagnosticResult}
              naturalWidth={Math.max(naturalWidthScale, 1)}
              naturalHeight={Math.max(naturalHeightScale, 1)}
              onClear={() => setDetectionLogs([])}
              onClose={() => setDetectionSidebarOpen(false)}
            />
          </React.Suspense>
        )}

        <ScenarioPanel
          activeScenario={activeScenario}
          scenarioStatusItems={scenarioStatusItems}
          showMedicationOverview={showMedicationOverview}
          nextIntakeTimeLabel={nextIntakeTimeLabel}
          nextMedicationName={nextMedicationName}
          openTodayEntriesCount={openTodayEntriesCount}
          onSkipStatus={activeScenario ? handleSkipScenarioStatus : undefined}
          onStopFallDetection={handleStopFallDetection}
          isFallDetectionRecording={activeScenario === "scenario7" && scanning}
          isFallDetectionBusy={
            activeScenario === "scenario7" && (aiLoading || deepAiLoading)
          }
          onOpenCameraSettings={() => {
            window.history.pushState(
              { settingsView: "camera" },
              "",
              "/settings/camera",
            );
            window.dispatchEvent(new PopStateEvent("popstate"));
          }}
          onHide={() => {
            clearScenarioTimers();
            if (
              activeScenario === "scenario5" ||
              activeScenario === "scenario6" ||
              activeScenario === "scenario7"
            ) {
              resetScenarioGlobalInfo();
            }
            setActiveScenario(null);
            setScenarioStatusItems([]);
            setShowMedicationOverview(false);
            setScenarioChatHint(undefined);
          }}
        />

        <canvas
          className={styles.hiddenProcessingCanvas}
          width={scannerDimensions.width * scale}
          height={scannerDimensions.height * scale}
          ref={canvasRef}
        />
        <video
          width={scannerDimensions.width}
          height={scannerDimensions.height}
          playsInline
          muted
          className={styles.hiddenProcessingVideo}
          ref={videoRef}
        />
        <canvas ref={longCanvasRef} className={styles.hiddenProcessingCanvas} />
      </div>
    </div>
  );
}
