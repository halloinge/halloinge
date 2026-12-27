import { getCameraUserMedia } from "@/lib/cameraActivity";
import { deviceSpeechText } from "@/lib/deviceAddress";
import { useDeviceText, useDeviceAddressMode } from "@/components/DeviceAddress/context";
import { preferredCameraConstraints } from "@/lib/cameraControl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  IconCamera,
  IconCheck,
  IconRotateClockwise,
  IconStarFilled,
} from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import {
  ChoiceNavigation,
  ChoicePanel,
  AccessibleButton,
  ReturnButton,
  SelectableCard,
  SelectableGrid,
} from "@/components/DeviceUI";
import { useRegisterActiveAppControls } from "@/components/DeviceControl";
import { useGlobal } from "@/components/Wrapper/GlobalProvider";
import starReachArtwork from "@/assets/movement-coach/star-reach.webp";
import wingLiftArtwork from "@/assets/movement-coach/wing-lift.webp";
import chairMarchArtwork from "@/assets/movement-coach/chair-march.webp";
import starReachVideo from "@/assets/movement-coach/star-reach.mp4";
import wingLiftVideo from "@/assets/movement-coach/wing-lift.mp4";
import chairMarchVideo from "@/assets/movement-coach/chair-march.mp4";
import ExerciseInstructionVideo from "./ExerciseInstructionVideo";
import { configuredMovementCoachSpeechSettings } from "@/lib/movementCoachSpeechSettings";
import { useSelectionNavigation } from "@/lib/useExternalControllerEnabled";
import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";
import {
  VIDEO_CALL_PAUSE_CAMERA_EVENT,
  VIDEO_CALL_RESUME_CAMERA_EVENT,
  pauseBackgroundCamera,
  resumeBackgroundCamera,
} from "@/components/VideoCall/mediaSession";
import type { PauseCameraEventDetail } from "@/components/VideoCall/mediaSession";
import {
  COACH_EXERCISES,
  COACH_SKELETON,
  advanceCoachState,
  applyCalibration,
  calibrationProgress,
  collectCalibrationFrame,
  createCalibrationAccumulator,
  createCoachState,
  finishCalibration,
  getCoachExercise,
  getCalibrationFeedback,
  getCoachVisual,
  starTargetSide,
  type CoachExerciseId,
  type CoachState,
  type CoachCalibrationAccumulator,
  type PoseDetection,
} from "./movementCoachEngine";
import { MovementCoachMediaPipe } from "./movementCoachMediaPipe";
import { MovementCoachSpeaker } from "./movementCoachSpeech";
import { MovementCoachAudio } from "./movementCoachAudio";
import {
  coachGuidanceDelayMs,
  coachGuidanceSpeech,
  coachStartSpeech,
  coachSuccessSpeech,
  exerciseSpeechTexts,
} from "./movementCoachCues";
import {
  addCoachSession,
  emptyCoachProgress,
  normalizeCoachProgress,
  type CoachProgress,
  type CoachRange,
} from "./movementCoachProgress";
import styles from "./movementCoach.module.scss";

type CoachScreen = "selection" | "preparation" | "session" | "complete";
type CameraStatus = "idle" | "starting" | "ready" | "error";
type SessionRunPhase = "calibrating" | "countdown" | "active";

const STORAGE_KEY = "avatarmediki.movementCoach.progress";
const ANALYSIS_INTERVAL_MS = 50;
const COACH_EVALUATION_INTERVAL_MS = 250;
const UPPER_BODY_KEYPOINTS = new Set([5, 6, 7, 8, 9, 10, 11, 12]);
const SEATED_BODY_KEYPOINTS = new Set([
  5, 6, 7, 8, 9, 10, 11, 12, 13, 14,
]);

const EXERCISE_ARTWORK: Record<CoachExerciseId, string> = {
  "star-reach": starReachArtwork,
  "wing-lift": wingLiftArtwork,
  "chair-march": chairMarchArtwork,
};

const EXERCISE_VIDEO: Record<CoachExerciseId, string> = {
  "star-reach": starReachVideo,
  "wing-lift": wingLiftVideo,
  "chair-march": chairMarchVideo,
};

const EXERCISE_INSTRUCTION: Record<CoachExerciseId, string> = {
  "star-reach": "Sammle Sterne links, in der Mitte und rechts. Senke die Hände nach jedem Stern kurz ab.",
  "wing-lift": "Hebe beide Arme langsam auf Schulterhöhe und senke sie wieder.",
  "chair-march": "Hebe im Sitzen abwechselnd die Knie und stelle die Füße wieder ab.",
};

function readProgress(): CoachProgress {
  if (typeof window === "undefined") return emptyCoachProgress();
  try {
    return normalizeCoachProgress(
      JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "null")
    );
  } catch {
    return emptyCoachProgress();
  }
}

function storeProgress(value: CoachProgress) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // The session still works if storage is unavailable.
  }
}

function rangeScale(range: CoachRange) {
  return range === "standard" ? 1 : 0.78;
}

function newSessionId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `movement-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function readableCameraError(error: unknown) {
  if (error instanceof DOMException && error.name === "NotAllowedError") {
    return "Die Kamera wurde nicht freigegeben. Erlaube bitte den Kamerazugriff und versuche es erneut.";
  }
  if (error instanceof DOMException && error.name === "NotFoundError") {
    return "Es wurde keine Kamera gefunden.";
  }
  return "Die Kamera konnte nicht gestartet werden. Versuche es bitte erneut.";
}

function activeBodyPartLabel(state: CoachState) {
  if (state.exerciseId === "star-reach") {
    const side = starTargetSide(state.starPosition);
    return side === null ? null : side === "left" ? "LINKE HAND" : "RECHTE HAND";
  }
  if (state.exerciseId === "chair-march") {
    return state.targetSide === "left" ? "LINKES KNIE" : "RECHTES KNIE";
  }
  return null;
}

function poseHeadMarker(detection: PoseDetection | null) {
  const nose = detection?.keypoints?.[0];
  const leftShoulder = detection?.keypoints?.[5];
  const rightShoulder = detection?.keypoints?.[6];
  if (
    !nose ||
    !leftShoulder ||
    !rightShoulder ||
    nose.confidence < 0.32 ||
    leftShoulder.confidence < 0.32 ||
    rightShoulder.confidence < 0.32
  ) {
    return null;
  }
  const shoulderWidth = Math.hypot(
    rightShoulder.x - leftShoulder.x,
    rightShoulder.y - leftShoulder.y
  );
  const radius = Math.max(22, shoulderWidth * 0.25);
  return {
    x: nose.x,
    y: nose.y - radius * 0.18,
    radius,
    shoulderX: (leftShoulder.x + rightShoulder.x) / 2,
    shoulderY: (leftShoulder.y + rightShoulder.y) / 2,
  };
}

type MovementCoachProps = {
  onReturnToMenu: () => void;
};

export default function MovementCoach({ onReturnToMenu }: MovementCoachProps) {
  const t = useDeviceText();
  const addressMode = useDeviceAddressMode();
  const { setCameraActive } = useGlobal();
  const { data: deviceSettings } = useGetDeviceSettingsQuery();
  const selectionNavigation = useSelectionNavigation();
  const [screen, setScreen] = useState<CoachScreen>("selection");
  const screenRef = useRef<CoachScreen>("selection");
  const [selectedExerciseId, setSelectedExerciseId] =
    useState<CoachExerciseId>("star-reach");
  const [coachState, setCoachState] = useState<CoachState>(() =>
    createCoachState("star-reach")
  );
  const coachStateRef = useRef(coachState);
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>("idle");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [pose, setPose] = useState<PoseDetection | null>(null);
  const [frameSize, setFrameSize] = useState({ width: 640, height: 480 });
  const [paused, setPaused] = useState(false);
  const [runPhase, setRunPhase] = useState<SessionRunPhase>("calibrating");
  const runPhaseRef = useRef<SessionRunPhase>("calibrating");
  const [countdown, setCountdown] = useState(3);
  const [calibrationPercent, setCalibrationPercent] = useState(0);
  const [canSkipCalibration, setCanSkipCalibration] = useState(false);
  const calibrationAccumulatorRef = useRef<CoachCalibrationAccumulator>(
    createCalibrationAccumulator()
  );
  const [progress, setProgress] = useState<CoachProgress>(readProgress);
  const [celebration, setCelebration] = useState(0);
  const lastGuidanceAtRef = useRef(0);
  const guidanceVariationRef = useRef(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const poseAnalyzerRef = useRef<MovementCoachMediaPipe | null>(null);
  const cameraRequestRef = useRef(0);
  const backgroundCameraPausedRef = useRef(false);
  const resumeCoachAfterCallRef = useRef(false);
  const completionStoredRef = useRef(false);
  const analysisBusyRef = useRef(false);
  const failedAnalysesRef = useRef(0);
  const lastCoachEvaluationAtRef = useRef(0);
  const sessionStartedAtRef = useRef(0);
  const exerciseRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const speechSettings = useMemo(
    () => configuredMovementCoachSpeechSettings(deviceSettings?.movementCoach),
    [deviceSettings?.movementCoach]
  );
  const exerciseAudio = useMemo(() => new MovementCoachAudio(), []);
  const speaker = useMemo(
    () => new MovementCoachSpeaker(speechSettings, (speaking) => exerciseAudio.setSpeaking(speaking)),
    [speechSettings, exerciseAudio]
  );

  useEffect(() => {
    exerciseAudio.configure(speechSettings);
    const updateAudio = () => {
      const running = screen === "session" && cameraStatus === "ready" &&
        runPhase === "active" && !paused && !analysisError && !document.hidden;
      if (running) exerciseAudio.unlock();
      exerciseAudio.setRunning(running);
      // Let the final success sound finish on the completion screen.
      if (!running && (screen !== "complete" || document.hidden)) exerciseAudio.stop();
    };
    updateAudio();
    document.addEventListener("visibilitychange", updateAudio);
    return () => document.removeEventListener("visibilitychange", updateAudio);
  }, [exerciseAudio, speechSettings, screen, cameraStatus, runPhase, paused, analysisError]);

  useEffect(() => () => exerciseAudio.dispose(), [exerciseAudio]);

  const togglePause = useCallback(() => {
    exerciseAudio.unlock();
    if (!paused) exerciseAudio.stop();
    setPaused((current) => !current);
  }, [exerciseAudio, paused]);

  const exercise = getCoachExercise(coachState.exerciseId);
  const selectedExercise = getCoachExercise(selectedExerciseId);
  const selectedExerciseIndex = COACH_EXERCISES.findIndex(
    ({ id }) => id === selectedExerciseId
  );
  const visual = useMemo(
    () => getCoachVisual(coachState, pose),
    [coachState, pose]
  );
  const calibrationInstruction =
    getCalibrationFeedback(exercise.id, pose);
  const visibleKeypoints =
    exercise.id === "chair-march"
      ? SEATED_BODY_KEYPOINTS
      : UPPER_BODY_KEYPOINTS;
  const highlightedPointIndex = visual.highlightedKeypoints[0];
  const highlightedPoint = pose?.keypoints?.[highlightedPointIndex];
  const highlightedPointVisible = Boolean(
    highlightedPoint && highlightedPoint.confidence >= 0.32
  );
  const bodyPartLabel = activeBodyPartLabel(coachState);
  const headMarker = poseHeadMarker(pose);
  const showCameraMessage =
    cameraStatus !== "ready" || paused || !pose || runPhase !== "active";
  const cameraMessageTitle =
    cameraStatus === "starting"
      ? "Kamera startet …"
      : cameraStatus === "error"
      ? "Kamera nicht verfügbar"
      : paused
      ? "Pause"
      : analysisError
      ? "Kurz warten …"
      : runPhase === "calibrating"
      ? calibrationInstruction
      : runPhase === "countdown"
      ? String(countdown)
      : exercise.id === "chair-march"
      ? "Beide Knie ganz zeigen"
      : "Oberkörper und beide Hände ganz zeigen";
  const cameraMessageBody =
    cameraStatus === "error"
      ? cameraError
      : null;
  const feedbackText = paused
    ? "Pause"
    : analysisError
    ? "Kurz warten …"
    : runPhase === "calibrating"
    ? calibrationInstruction
    : runPhase === "countdown"
    ? "Stillhalten"
    : coachState.feedback;
  const speak = useCallback(
    (text: string) => {
      if (!progress.voiceEnabled) return;
      speaker.speak(deviceSpeechText(text, addressMode));
    },
    [progress.voiceEnabled, speaker, addressMode]
  );

  const changeScreen = useCallback((next: CoachScreen) => {
    screenRef.current = next;
    setScreen(next);
  }, []);

  const changeRunPhase = useCallback((next: SessionRunPhase) => {
    runPhaseRef.current = next;
    setRunPhase(next);
  }, []);

  const releaseCamera = useCallback(
    (resumeBackground = true) => {
      cameraRequestRef.current += 1;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
      setCameraActive(false);
      setCameraStatus("idle");
      setPose(null);

      if (resumeBackground && backgroundCameraPausedRef.current) {
        backgroundCameraPausedRef.current = false;
        resumeBackgroundCamera();
      }
    },
    [setCameraActive]
  );

  const startCamera = useCallback(async () => {
    const requestId = cameraRequestRef.current + 1;
    cameraRequestRef.current = requestId;
    setCameraStatus("starting");
    setCameraError(null);
    setAnalysisError(null);

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera API unavailable");
      }

      if (!backgroundCameraPausedRef.current) {
        await pauseBackgroundCamera();
        backgroundCameraPausedRef.current = true;
      }
      const stream = await getCameraUserMedia({
        audio: false,
        video: preferredCameraConstraints({
          facingMode: "user",
          width: { ideal: 960 },
          height: { ideal: 720 },
        }),
      });
      if (
        requestId !== cameraRequestRef.current ||
        screenRef.current !== "session"
      ) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((track) => track.stop());
        throw new Error("Video element unavailable");
      }
      video.srcObject = stream;
      await video.play();
      const width = video.videoWidth || 640;
      const height = video.videoHeight || 480;
      setFrameSize({ width, height });
      setCameraActive(true);
      setCameraStatus("ready");
    } catch (error) {
      if (requestId !== cameraRequestRef.current) return;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
      setCameraActive(false);
      setCameraStatus("error");
      setCameraError(readableCameraError(error));
      if (backgroundCameraPausedRef.current) {
        backgroundCameraPausedRef.current = false;
        resumeBackgroundCamera();
      }
    }
  }, [setCameraActive]);

  const preparePoseAnalyzer = useCallback(() => {
    try {
      poseAnalyzerRef.current ??= new MovementCoachMediaPipe();
    } catch {
      poseAnalyzerRef.current = null;
    }
  }, []);

  const startSession = useCallback(
    (exerciseId = selectedExerciseId) => {
      exerciseAudio.configure(speechSettings);
      exerciseAudio.unlock();
      preparePoseAnalyzer();
      speaker.preload(exerciseSpeechTexts(exerciseId).map(text => deviceSpeechText(text, addressMode)));
      setSelectedExerciseId(exerciseId);
      const nextState = createCoachState(exerciseId, {
        rangeScale: rangeScale(progress.preferredRange),
      });
      coachStateRef.current = nextState;
      setCoachState(nextState);
      setPose(null);
      setPaused(false);
      changeRunPhase("calibrating");
      calibrationAccumulatorRef.current = createCalibrationAccumulator();
      setCalibrationPercent(0);
      setCanSkipCalibration(false);
      setCountdown(3);
      setAnalysisError(null);
      failedAnalysesRef.current = 0;
      lastCoachEvaluationAtRef.current = 0;
      completionStoredRef.current = false;
      lastGuidanceAtRef.current = 0;
      guidanceVariationRef.current = 0;
      sessionStartedAtRef.current = Date.now();
      changeScreen("session");
    },
    [
      changeRunPhase,
      changeScreen,
      preparePoseAnalyzer,
      progress.preferredRange,
      selectedExerciseId,
      speaker,
      exerciseAudio,
      speechSettings,
      addressMode,
    ]
  );

  const openPreparation = useCallback(
    (exerciseId: CoachExerciseId) => {
      setSelectedExerciseId(exerciseId);
      setAnalysisError(null);
      preparePoseAnalyzer();
      speaker.preload(exerciseSpeechTexts(exerciseId).map(text => deviceSpeechText(text, addressMode)));
      changeScreen("preparation");
    },
    [changeScreen, preparePoseAnalyzer, speaker, addressMode]
  );

  const selectExerciseAt = useCallback((index: number) => {
    const safeIndex = Math.max(0, Math.min(COACH_EXERCISES.length - 1, index));
    setSelectedExerciseId(COACH_EXERCISES[safeIndex].id);
  }, []);

  const leaveSession = useCallback(() => {
    exerciseAudio.stop();
    releaseCamera();
    changeScreen("selection");
    setPaused(false);
    setAnalysisError(null);
    speaker.cancel();
  }, [changeScreen, releaseCamera, speaker, exerciseAudio]);

  const restartSession = useCallback(() => {
    exerciseAudio.unlock();
    const nextState = createCoachState(coachStateRef.current.exerciseId, {
      rangeScale: coachStateRef.current.rangeScale,
    });
    coachStateRef.current = nextState;
    setCoachState(nextState);
    setPose(null);
    setPaused(false);
    changeRunPhase("calibrating");
    calibrationAccumulatorRef.current = createCalibrationAccumulator();
    setCalibrationPercent(0);
    setCanSkipCalibration(false);
    setCountdown(3);
    setAnalysisError(null);
    failedAnalysesRef.current = 0;
    lastCoachEvaluationAtRef.current = 0;
    completionStoredRef.current = false;
    lastGuidanceAtRef.current = 0;
    guidanceVariationRef.current = 0;
    sessionStartedAtRef.current = Date.now();
    changeScreen("session");
  }, [changeRunPhase, changeScreen, exerciseAudio]);

  useEffect(() => {
    if (screen !== "session" || streamRef.current) return;
    void startCamera();
  }, [screen, startCamera]);

  useEffect(() => {
    if (screen !== "selection" || !selectionNavigation) return;
    exerciseRefs.current[selectedExerciseIndex]?.focus();
  }, [selectionNavigation, screen, selectedExerciseIndex]);

  useEffect(() => {
    if (screen !== "session" || runPhase !== "calibrating") return;
    const timeoutId = window.setTimeout(
      () => setCanSkipCalibration(true),
      12_000
    );
    return () => window.clearTimeout(timeoutId);
  }, [runPhase, screen]);

  const skipCalibration = useCallback(() => {
    setCountdown(3);
    changeRunPhase("countdown");
  }, [changeRunPhase]);

  const getPoseAnalyzer = useCallback(() => {
    if (!poseAnalyzerRef.current) {
      poseAnalyzerRef.current = new MovementCoachMediaPipe();
    }
    return poseAnalyzerRef.current;
  }, []);

  useEffect(() => {
    if (screen !== "session" || cameraStatus !== "ready" || paused) return;
    let stopped = false;
    let timeoutId = 0;

    const schedule = (delay = ANALYSIS_INTERVAL_MS) => {
      if (!stopped) {
        timeoutId = window.setTimeout(runAnalysis, delay);
      }
    };

    const runAnalysis = async () => {
      if (stopped || analysisBusyRef.current) {
        schedule();
        return;
      }
      const video = videoRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth) {
        schedule();
        return;
      }

      analysisBusyRef.current = true;
      const startedAt = performance.now();
      try {
        const analyzer = getPoseAnalyzer();
        const result = await analyzer.detect(video);
        if (stopped) return;
        failedAnalysesRef.current = 0;
        setAnalysisError(null);
        const primaryPose = result.pose;
        setPose(primaryPose);
        setFrameSize({ width: result.width, height: result.height });
        const evaluationTime = performance.now();
        const shouldEvaluateCoach =
          evaluationTime - lastCoachEvaluationAtRef.current >=
          COACH_EVALUATION_INTERVAL_MS;
        if (shouldEvaluateCoach) {
          lastCoachEvaluationAtRef.current = evaluationTime;
        }
        if (shouldEvaluateCoach && runPhaseRef.current === "calibrating") {
          const nextAccumulator = collectCalibrationFrame(
            calibrationAccumulatorRef.current,
            coachStateRef.current.exerciseId,
            primaryPose
          );
          calibrationAccumulatorRef.current = nextAccumulator;
          setCalibrationPercent(calibrationProgress(nextAccumulator));
          const calibration = finishCalibration(nextAccumulator);
          if (calibration) {
            const calibratedState = applyCalibration(
              coachStateRef.current,
              calibration
            );
            coachStateRef.current = calibratedState;
            setCoachState(calibratedState);
            setCountdown(3);
            changeRunPhase("countdown");
          }
        } else if (shouldEvaluateCoach && runPhaseRef.current === "active") {
          const nextState = advanceCoachState(
            coachStateRef.current,
            primaryPose
          );
          coachStateRef.current = nextState;
          setCoachState(nextState);
          if (nextState.justCounted) {
            if (!document.hidden) exerciseAudio.success(nextState.completed);
            lastGuidanceAtRef.current = performance.now();
            setCelebration((current) => current + 1);
            speak(coachSuccessSpeech(nextState.exerciseId, nextState.repetitions));
          }
        }
      } catch {
        if (stopped) return;
        failedAnalysesRef.current += 1;
        if (failedAnalysesRef.current >= 3) {
          setPose(null);
          const waitingState = advanceCoachState(coachStateRef.current, null);
          coachStateRef.current = waitingState;
          setCoachState(waitingState);
          poseAnalyzerRef.current?.close();
          poseAnalyzerRef.current = null;
          setAnalysisError(
            "Deine gesammelten Sterne bleiben erhalten."
          );
        }
      } finally {
        analysisBusyRef.current = false;
        const elapsed = performance.now() - startedAt;
        schedule(
          failedAnalysesRef.current >= 3
            ? 2_000
            : Math.max(0, ANALYSIS_INTERVAL_MS - elapsed)
        );
      }
    };

    void runAnalysis();
    return () => {
      stopped = true;
      window.clearTimeout(timeoutId);
    };
  }, [cameraStatus, changeRunPhase, getPoseAnalyzer, paused, screen, speak, exerciseAudio]);

  useEffect(() => {
    if (
      screen !== "session" ||
      runPhase !== "countdown" ||
      paused ||
      cameraStatus !== "ready"
    ) {
      return;
    }
    if (countdown <= 0) {
      changeRunPhase("active");
      lastGuidanceAtRef.current = performance.now();
      speak(coachStartSpeech(exercise.id));
      return;
    }
    speak(["", "Eins", "Zwei", "Drei"][countdown]);
    const timeoutId = window.setTimeout(
      () => setCountdown((current) => current - 1),
      1_000
    );
    return () => window.clearTimeout(timeoutId);
  }, [
    cameraStatus,
    changeRunPhase,
    countdown,
    exercise.id,
    paused,
    runPhase,
    screen,
    speak,
  ]);

  useEffect(() => {
    if (paused) speaker.cancel();
  }, [paused, speaker]);

  // Read a correction only once it has stayed relevant; repeat gently if needed.
  useEffect(() => {
    if (screen !== "session" || paused || cameraStatus !== "ready" ||
        runPhase === "countdown" || analysisError || coachState.completed) return;
    const announce = () => {
      if (performance.now() - lastGuidanceAtRef.current < 4500) return;
      lastGuidanceAtRef.current = performance.now();
      speak(coachGuidanceSpeech(coachStateRef.current, feedbackText, guidanceVariationRef.current++));
    };
    const delay = Math.max(
      coachGuidanceDelayMs(coachStateRef.current, feedbackText),
      4500 - (performance.now() - lastGuidanceAtRef.current)
    );
    const first = window.setTimeout(announce, delay);
    const repeat = window.setInterval(announce, 9000);
    return () => { window.clearTimeout(first); window.clearInterval(repeat); };
  }, [screen, paused, cameraStatus, runPhase, analysisError, coachState.completed,
    coachState.exerciseId, coachState.stage, coachState.repetitions, feedbackText, speak]);

  useEffect(() => {
    if (!celebration) return;
    const timeout = window.setTimeout(() => setCelebration(0), 1800);
    return () => window.clearTimeout(timeout);
  }, [celebration]);

  useEffect(() => {
    if (!coachState.completed || screen !== "session") return;
    releaseCamera();
    if (!completionStoredRef.current) {
      completionStoredRef.current = true;
      setProgress((current) => {
        const next = addCoachSession(current, {
          id: newSessionId(),
          exerciseId: coachState.exerciseId,
          completedAt: new Date().toISOString(),
          durationSeconds: Math.max(
            1,
            Math.round((Date.now() - sessionStartedAtRef.current) / 1_000)
          ),
          points: coachState.points,
          bestCombo: coachState.bestCombo,
          range: coachState.rangeScale >= 0.9 ? "standard" : "gentle",
        });
        storeProgress(next);
        return next;
      });
    }
    changeScreen("complete");
  }, [changeScreen, coachState, releaseCamera, screen]);

  useEffect(() => {
    const pauseForCall = (event: Event) => {
      if (!streamRef.current) return;
      const detail = (event as CustomEvent<PauseCameraEventDetail>).detail;
      if (!detail) return;
      detail.claimed = true;
      resumeCoachAfterCallRef.current = screenRef.current === "session";
      releaseCamera(false);
      setPaused(true);
      detail.complete();
    };
    const resumeAfterCall = () => {
      if (!resumeCoachAfterCallRef.current || screenRef.current !== "session") {
        return;
      }
      resumeCoachAfterCallRef.current = false;
      setPaused(false);
      void startCamera();
    };
    window.addEventListener(VIDEO_CALL_PAUSE_CAMERA_EVENT, pauseForCall);
    window.addEventListener(VIDEO_CALL_RESUME_CAMERA_EVENT, resumeAfterCall);
    return () => {
      window.removeEventListener(VIDEO_CALL_PAUSE_CAMERA_EVENT, pauseForCall);
      window.removeEventListener(
        VIDEO_CALL_RESUME_CAMERA_EVENT,
        resumeAfterCall
      );
    };
  }, [releaseCamera, startCamera]);

  useEffect(
    () => () => {
      releaseCamera();
      poseAnalyzerRef.current?.close();
      poseAnalyzerRef.current = null;
    },
    [releaseCamera]
  );

  useEffect(() => () => speaker.dispose(), [speaker]);

  useRegisterActiveAppControls({
    id: "movement-coach",
    label: "Bewegungscoach",
    back:
      screen === "selection"
        ? undefined
        : () => {
            if (
              screenRef.current === "session" ||
              screenRef.current === "complete"
            ) {
              leaveSession();
            } else {
              changeScreen("selection");
            }
            return { message: "Die Übungsauswahl wird angezeigt." };
          },
    next: () => {
      if (screenRef.current !== "selection") {
        return {
          message: "Die Übung ist bereits ausgewählt.",
        };
      }
      const nextIndex = Math.min(
        COACH_EXERCISES.length - 1,
        selectedExerciseIndex + 1
      );
      const next = COACH_EXERCISES[nextIndex];
      selectExerciseAt(nextIndex);
      return { message: `„${next.title}“ ist jetzt ausgewählt.` };
    },
    previous: () => {
      if (screenRef.current !== "selection") {
        return {
          message: "Die Übung ist bereits ausgewählt.",
        };
      }
      const previousIndex = Math.max(0, selectedExerciseIndex - 1);
      const previous = COACH_EXERCISES[previousIndex];
      selectExerciseAt(previousIndex);
      return { message: `„${previous.title}“ ist jetzt ausgewählt.` };
    },
    actions: [
      {
        id: "start",
        description: "Öffnet die Hinweise oder startet die ausgewählte Übung.",
        endAssistantSession: screen === "selection" || screen === "preparation",
        execute: () => {
          if (screenRef.current === "selection") {
            openPreparation(selectedExerciseId);
            return {
              message: `Hinweise für „${selectedExercise.title}“ sind geöffnet.`,
            };
          }
          if (screenRef.current !== "preparation") {
            return { message: "Die Übung läuft bereits." };
          }
          startSession();
          return { message: `„${selectedExercise.title}“ wird gestartet.` };
        },
      },
      {
        id: "pause",
        description: "Pausiert oder setzt die laufende Übung fort.",
        execute: () => {
          if (screenRef.current !== "session") {
            return { message: "Es läuft gerade keine Übung." };
          }
          togglePause();
          return {
            message: paused
              ? "Die Übung wird fortgesetzt."
              : "Die Übung pausiert.",
          };
        },
      },
    ],
    getState: () => ({
      screen: screenRef.current,
      exercise: getCoachExercise(coachStateRef.current.exerciseId).title,
      repetitions: coachStateRef.current.repetitions,
      targetRepetitions: coachStateRef.current.targetRepetitions,
      points: coachStateRef.current.points,
      preparation: runPhaseRef.current,
      calibrated: Boolean(coachStateRef.current.calibration),
      paused,
    }),
  });

  if (screen === "selection") {
    return (
      <>
        <ReturnButton onReturn={onReturnToMenu} />
        <section className={styles.app}>
          <ChoicePanel title={t("Worauf hast du Lust?")}>
            <SelectableGrid
              ariaLabel="Kameraübungen"
              className={styles.exerciseGrid}
            >
              {COACH_EXERCISES.map((item, index) => {
                const selected = item.id === selectedExerciseId;
                return (
                  <SelectableCard
                    key={item.id}
                    ref={(element) => {
                      exerciseRefs.current[index] = element;
                    }}
                    type="button"
                    title={item.title}
                    description={t(item.shortDescription)}
                    meta={`${item.duration} · ${item.repetitions} Bewegungen`}
                    mediaFit="contain"
                    media={
                      <span
                        className={styles.exerciseMedia}
                        data-exercise={item.id}
                        aria-hidden="true"
                      >
                        <img
                          className={styles.exerciseArtwork}
                          src={EXERCISE_ARTWORK[item.id]}
                          alt=""
                          loading="eager"
                        />
                      </span>
                    }
                    selected={selected}
                    onFocus={() => setSelectedExerciseId(item.id)}
                    onClick={() => openPreparation(item.id)}
                    aria-label={`Informationen zu ${item.title} öffnen`}
                  />
                );
              })}
            </SelectableGrid>
          </ChoicePanel>
          <ChoiceNavigation label="Übung auswählen" title={selectedExercise.title}
            index={selectedExerciseIndex} count={COACH_EXERCISES.length}
            onMove={selectExerciseAt} onSelect={() => openPreparation(selectedExerciseId)} />
        </section>
      </>
    );
  }

  if (screen === "preparation") {
    return (
      <>
        <ReturnButton
          onReturn={() => changeScreen("selection")}
          ariaLabel="Zurück zur Übungsauswahl"
        />
        <section
          className={`${styles.app} ${styles.preparationApp}`}
          data-exercise={selectedExercise.id}
          style={
            {
              "--exercise-accent": selectedExercise.accent,
            } as React.CSSProperties
          }
        >
          <main className={styles.preparation}>
            <ExerciseInstructionVideo
              key={selectedExercise.id}
              src={EXERCISE_VIDEO[selectedExercise.id]}
              poster={EXERCISE_ARTWORK[selectedExercise.id]}
              title={selectedExercise.title}
            />
            <footer className={styles.preparationFooter}>
              <div className={styles.preparationSummary}>
                <p className={styles.preparationInstruction}>
                  {t(EXERCISE_INSTRUCTION[selectedExercise.id])}
                </p>
              </div>
              <AccessibleButton
                type="button"
                intent="primary"
                role="enter"
                className={styles.preparationStart}
                onClick={() => startSession(selectedExercise.id)}
                icon={<AppIcon icon={IconCamera} />}
              >
                Mit Kamera starten
              </AccessibleButton>
            </footer>
          </main>
        </section>
      </>
    );
  }

  if (screen === "complete") {
    return (
      <>
        <ReturnButton
          onReturn={leaveSession}
          ariaLabel="Zurück zur Übungsauswahl"
        />
        <section className={`${styles.app} ${styles.completeApp}`}>
          <main className={styles.complete}>
            <span className={styles.completeIcon}>
              <AppIcon icon={IconCheck} />
            </span>
            <h1>Großartig gemacht!</h1>
            <div className={styles.completeStats}>
              <div>
                <strong>{coachState.repetitions}</strong>
                <span>Sterne gesammelt</span>
              </div>
              <div>
                <strong>{coachState.points}</strong>
                <span>Punkte</span>
              </div>
              <div>
                <strong>x{coachState.bestCombo}</strong>
                <span>Beste Combo</span>
              </div>
            </div>
            <div className={styles.completeActions}>
              <AccessibleButton
                type="button"
                intent="primary"
                className={styles.primaryButton}
                onClick={restartSession}
                icon={<AppIcon icon={IconRotateClockwise} />}
              >
                Noch einmal
              </AccessibleButton>
            </div>
          </main>
        </section>
      </>
    );
  }

  return (
    <section
      className={`${styles.app} ${styles.sessionApp}`}
      style={{ "--exercise-accent": exercise.accent } as React.CSSProperties}
    >
      <main className={styles.cameraStage}>
        <video
          ref={videoRef}
          className={styles.cameraVideo}
          autoPlay
          muted
          playsInline
          aria-label="Live-Kamerabild für den Bewegungscoach"
        />
        <svg
          className={styles.poseOverlay}
          viewBox={`0 0 ${frameSize.width} ${frameSize.height}`}
          preserveAspectRatio="xMidYMid meet"
          aria-hidden="true"
        >
          {headMarker ? (
            <>
              <line
                x1={headMarker.x}
                y1={headMarker.y + headMarker.radius}
                x2={headMarker.shoulderX}
                y2={headMarker.shoulderY}
                className={styles.skeletonLine}
              />
              <circle
                cx={headMarker.x}
                cy={headMarker.y}
                r={headMarker.radius}
                className={styles.skeletonHead}
              />
            </>
          ) : null}
          {pose
            ? COACH_SKELETON.map(([from, to]) => {
                if (!visibleKeypoints.has(from) || !visibleKeypoints.has(to)) {
                  return null;
                }
                const first = pose.keypoints?.[from];
                const second = pose.keypoints?.[to];
                if (
                  !first ||
                  !second ||
                  first.confidence < 0.32 ||
                  second.confidence < 0.32
                ) {
                  return null;
                }
                return (
                  <line
                    key={`${from}-${to}`}
                    x1={first.x}
                    y1={first.y}
                    x2={second.x}
                    y2={second.y}
                    className={styles.skeletonLine}
                  />
                );
              })
            : null}
          {visual.target ? visual.highlightedKeypoints.map((index) => {
            const point = pose?.keypoints?.[index];
            if (!point || point.confidence < 0.32) return null;
            return (
              <line
                key={index}
                x1={point.x}
                y1={point.y}
                x2={visual.target!.x}
                y2={visual.target!.y}
                className={styles.targetGuide}
              />
            );
          }) : null}
          {pose?.keypoints?.map((point, index) =>
            point &&
            point.confidence >= 0.32 &&
            visibleKeypoints.has(index) ? (
              <circle
                key={index}
                cx={point.x}
                cy={point.y}
                r={visual.highlightedKeypoints.includes(index) ? 16 : 8}
                className={
                  visual.highlightedKeypoints.includes(index)
                    ? styles.activeJoint
                    : styles.joint
                }
              />
            ) : null
          )}
          {!showCameraMessage &&
          highlightedPointVisible &&
          highlightedPoint &&
          bodyPartLabel ? (
            <g
              className={styles.bodyPartMarker}
              transform={`translate(${highlightedPoint.x} ${highlightedPoint.y})`}
            >
              <circle r="27" />
              <g transform="scale(-1 1)">
                <rect x="-76" y="30" width="152" height="38" rx="19" />
                <text
                  x="0"
                  y="50"
                  textAnchor="middle"
                  dominantBaseline="central"
                >
                  {bodyPartLabel}
                </text>
              </g>
            </g>
          ) : null}
          {!showCameraMessage
            ? visual.wingZones?.map((zone, index) => (
                <rect
                  key={index}
                  x={zone.x}
                  y={zone.y}
                  width={zone.width}
                  height={zone.height}
                  rx="14"
                  className={`${styles.wingZone} ${
                    zone.reached ? styles.wingZoneReached : ""
                  }`}
                />
              ))
            : null}
          {visual.guideY !== null ? (
            <line
              x1="8%"
              y1={visual.guideY}
              x2="92%"
              y2={visual.guideY}
              className={styles.guideLine}
            />
          ) : null}
          {visual.target ? (
            <g
              key={`${coachState.starPosition}-${coachState.targetSide}-${coachState.repetitions}`}
              className={styles.target}
              transform={`translate(${visual.target.x} ${visual.target.y})`}
            >
              <circle r="42" />
              <text textAnchor="middle" dominantBaseline="central">
                ★
              </text>
            </g>
          ) : null}
        </svg>

        <header className={styles.sessionHeader}>
          <div className={styles.sessionHeaderStart}>
            <ReturnButton
              inline
              onReturn={leaveSession}
              ariaLabel="Zurück zur Übungsauswahl"
            />
            <div
              className={styles.sessionProgress}
              aria-label={`${coachState.repetitions} von ${coachState.targetRepetitions} Sternen gesammelt`}
            >
              <AppIcon icon={IconStarFilled} />
              <span>Sterne</span>
              <strong>
                {coachState.repetitions} / {coachState.targetRepetitions}
              </strong>
            </div>
          </div>
        </header>

        {showCameraMessage ? (
          <div
            className={`${styles.cameraMessage} ${
              runPhase === "countdown" && cameraStatus === "ready"
                ? styles.cameraMessageCentered
                : ""
            }`}
            aria-live="polite"
          >
            <strong
              className={
                runPhase === "countdown" && cameraStatus === "ready"
                  ? styles.countdownNumber
                  : ""
              }
            >
              {cameraMessageTitle}
            </strong>
            {cameraMessageBody ? <span>{cameraMessageBody}</span> : null}
            {runPhase === "calibrating" && cameraStatus === "ready" ? (
              <div
                className={styles.calibrationProgress}
                aria-label={`Einrichtung ${Math.round(
                  calibrationPercent * 100
                )} Prozent`}
              >
                <span style={{ width: `${calibrationPercent * 100}%` }} />
              </div>
            ) : null}
            {cameraStatus === "error" ? (
              <AccessibleButton
                type="button"
                intent="primary"
                className={styles.primaryButton}
                onClick={() => void startCamera()}
              >
                Noch einmal
              </AccessibleButton>
            ) : null}
            {cameraStatus === "ready" &&
            runPhase === "calibrating" &&
            canSkipCalibration ? (
              <AccessibleButton
                type="button"
                className={styles.skipCalibrationButton}
                onClick={skipCalibration}
              >
                Übung starten
              </AccessibleButton>
            ) : null}
          </div>
        ) : (
          <div
            className={`${styles.feedback} ${
              celebration ? styles.feedbackSuccess : ""
            }`}
            aria-live="polite"
            aria-atomic="true"
          >
            <p>{t(feedbackText)}</p>
          </div>
        )}

        {celebration > 0 && !showCameraMessage ? (
          <div key={celebration} className={styles.pointBurst} aria-hidden="true">
            <AppIcon icon={IconStarFilled} /> Sehr gut!
          </div>
        ) : null}
      </main>
    </section>
  );
}
