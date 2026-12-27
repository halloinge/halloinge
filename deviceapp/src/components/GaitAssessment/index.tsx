import { getCameraUserMedia } from "@/lib/cameraActivity";
import { useDeviceText } from "@/components/DeviceAddress/context";
import { preferredCameraConstraints } from "@/lib/cameraControl";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AccessibleButton,
  ContentNavigation,
  ReturnButton,
} from "@/components/DeviceUI";
import { useRegisterActiveAppControls } from "@/components/DeviceControl";
import { useGlobal } from "@/components/Wrapper/GlobalProvider";
import { useVideoCall } from "@/components/VideoCall";
import {
  pauseBackgroundCamera,
  resumeBackgroundCamera,
  VIDEO_CALL_PAUSE_CAMERA_EVENT,
  type PauseCameraEventDetail,
} from "@/components/VideoCall/mediaSession";
import { MovementCoachMediaPipe } from "../MovementCoach/movementCoachMediaPipe";
import {
  analyzeGait,
  DEFAULT_GAIT_SETTINGS,
  gaitSample,
  type GaitSample,
  type GaitSettings,
} from "./gaitEngine";
import {
  publishGaitState,
  registerGaitControls,
  type GaitAction,
  type GaitState,
} from "./gaitControl";
import styles from "./gait.module.scss";
import {
  GAIT_CAMERA_INTERRUPTED,
  GAIT_CHECKING,
  GaitFeedbackTracker,
  gaitReadyText,
  gaitWalkingText,
} from "./gaitFeedback";

const initialState = (): GaitState => ({
  phase: "preparation",
  settings: { ...DEFAULT_GAIT_SETTINGS },
  cameraActive: false,
  ready: false,
  elapsedSeconds: 0,
  feedback: "",
  markerPhase: "idle",
  result: null,
  updatedAt: new Date().toISOString(),
});
const number = (value: number | null | undefined, decimals = 0) =>
  value == null
    ? "Nicht messbar"
    : value.toLocaleString("de-DE", { maximumFractionDigits: decimals });

export default function GaitAssessment({ onReturn }: { onReturn: () => void }) {
  const t = useDeviceText();
  const [state, setState] = useState<GaitState>(initialState);
  const current = useRef(state);
  const [page, setPage] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const analyzer = useRef<MovementCoachMediaPipe | null>(null);
  const epoch = useRef(0);
  const ownPause = useRef(false);
  const backgroundPaused = useRef(false);
  const samples = useRef<GaitSample[]>([]);
  const feedbackTracker = useRef(new GaitFeedbackTracker());
  const startedAt = useRef(0);
  const firstMediaTime = useRef<number | null>(null);
  const lastFrameWallTime = useRef(0);
  const hasAnalyzedFrame = useRef(false);
  const lastPublish = useRef(0);
  const manual = useRef<{ start: number; end: number | null } | null>(null);
  const meta = useRef({ id: "", recordedAt: "" });
  const { setCameraActive } = useGlobal();
  const { callState } = useVideoCall();
  const callPhase = useRef(callState.phase);
  useEffect(() => {
    callPhase.current = callState.phase;
  }, [callState.phase]);
  const update = useCallback((patch: Partial<GaitState>) => {
    current.current = {
      ...current.current,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    setState(current.current);
    publishGaitState(current.current);
  }, []);
  const release = useCallback(
    (resume = true) => {
      epoch.current++;
      analyzer.current?.close();
      analyzer.current = null;
      feedbackTracker.current = new GaitFeedbackTracker();
      hasAnalyzedFrame.current = false;
      stream.current?.getTracks().forEach((track) => track.stop());
      stream.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
      setCameraActive(false);
      if (backgroundPaused.current) {
        backgroundPaused.current = false;
        if (resume) resumeBackgroundCamera();
      }
    },
    [setCameraActive],
  );
  const finish = useCallback(() => {
    if (current.current.phase !== "recording") return;
    const elapsed = performance.now() - startedAt.current;
    const last = samples.current.at(-1);
    if (last && performance.now() - lastFrameWallTime.current > 200)
      samples.current.push({
        ...last,
        t: Math.max(last.t + 1, elapsed),
        issue: "Kamera unterbrochen.",
      });
    const result = analyzeGait(
      samples.current,
      current.current.settings,
      meta.current,
      manual.current?.end != null
        ? { start: manual.current.start, end: manual.current.end }
        : null,
    );
    release();
    samples.current = [];
    setPage(0);
    update({
      phase: "complete",
      cameraActive: false,
      ready: false,
      elapsedSeconds: elapsed / 1000,
      result,
      feedback: "Die Messung ist beendet.",
    });
  }, [release, update]);
  const fail = useCallback(
    (message: string, resume = true) => {
      release(resume);
      samples.current = [];
      manual.current = null;
      update({
        phase: "error",
        ready: false,
        cameraActive: false,
        result: null,
        markerPhase: "idle",
        feedback: message,
      });
    },
    [release, update],
  );

  const prepare = useCallback(
    async (settings = current.current.settings) => {
      if (["recording", "starting", "ready"].includes(current.current.phase))
        throw new Error("Beende zuerst die aktuelle Aufnahme.");
      if (!["idle", "ended", "error"].includes(callPhase.current))
        throw new Error("Beende zuerst den Anruf, damit die Kamera frei ist.");
      if (document.visibilityState === "hidden")
        throw new Error("Die Ganganalyse muss am Gerät sichtbar sein.");
      const requestEpoch = ++epoch.current;
      update({
        phase: "starting",
        settings: { ...settings },
        result: null,
        ready: false,
        feedback: "Die Kamera wird vorbereitet.",
        markerPhase: "idle",
        elapsedSeconds: 0,
      });
      try {
        ownPause.current = true;
        const pause = pauseBackgroundCamera();
        ownPause.current = false;
        backgroundPaused.current = true;
        await pause;
        if (epoch.current !== requestEpoch)
          throw new Error("Vorbereitung abgebrochen.");
        let acquisitionTimeout: ReturnType<typeof setTimeout> | undefined;
        const acquisition = getCameraUserMedia({
          audio: false,
          video: preferredCameraConstraints({
            width: { ideal: 1920 },
            height: { ideal: 1080 },
            frameRate: { ideal: 30, min: 15 },
          }),
        });
        // A late permission grant must not leave a camera running after timeout/cancel.
        void acquisition.then(
          (acquired) => {
            if (epoch.current !== requestEpoch)
              acquired.getTracks().forEach((track) => track.stop());
          },
          () => undefined,
        );
        let acquired: MediaStream;
        try {
          acquired = await Promise.race([
            acquisition,
            new Promise<never>((_, reject) => {
              acquisitionTimeout = setTimeout(
                () =>
                  reject(
                    new Error(
                      "Die Kamerafreigabe hat zu lange gedauert. Bitte versuche es erneut.",
                    ),
                  ),
                15000,
              );
            }),
          ]);
        } finally {
          clearTimeout(acquisitionTimeout);
        }
        if (epoch.current !== requestEpoch) {
          acquired.getTracks().forEach((track) => track.stop());
          throw new Error("Vorbereitung abgebrochen.");
        }
        stream.current = acquired;
        acquired.getVideoTracks().forEach((track) =>
          track.addEventListener("ended", () => {
            if (epoch.current === requestEpoch)
              fail("Die Kamera wurde getrennt. Bitte starte erneut.");
          }),
        );
        const video = videoRef.current;
        if (!video) throw new Error("Kameraansicht nicht verfügbar.");
        video.srcObject = acquired;
        await video.play();
        if (epoch.current !== requestEpoch)
          throw new Error("Vorbereitung abgebrochen.");
        if (typeof video.requestVideoFrameCallback !== "function")
          throw new Error(
            "Dieser Browser unterstützt keine zuverlässigen Bildzeitstempel. Bitte aktualisiere ihn.",
          );
        const detector = new MovementCoachMediaPipe(2);
        analyzer.current = detector;
        feedbackTracker.current = new GaitFeedbackTracker();
        hasAnalyzedFrame.current = false;
        lastPublish.current = 0;
        samples.current = [];
        firstMediaTime.current = null;
        manual.current = null;
        lastFrameWallTime.current = performance.now();
        setCameraActive(true);
        update({
          phase: "ready",
          cameraActive: true,
          feedback: GAIT_CHECKING,
        });
        let previousTime = -1;
        const frame = async (
          _now: number,
          info: VideoFrameCallbackMetadata,
        ) => {
          if (epoch.current !== requestEpoch) return;
          const captureTime = info.mediaTime * 1000;
          if (captureTime <= previousTime) {
            video.requestVideoFrameCallback((...args) => {
              void frame(...args);
            });
            return;
          }
          previousTime = captureTime;
          let timeout: ReturnType<typeof setTimeout> | undefined;
          try {
            const detected = await Promise.race([
              detector.detect(video, captureTime),
              new Promise<never>((_, reject) => {
                timeout = setTimeout(
                  () =>
                    reject(
                      new Error(
                        "Die Bildauswertung reagiert nicht. Bitte starte erneut.",
                      ),
                    ),
                  12000,
                );
              }),
            ]);
            if (epoch.current !== requestEpoch) return;
            hasAnalyzedFrame.current = true;
            lastFrameWallTime.current = performance.now();
            const sample = gaitSample(
              detected.timestamp,
              detected.landmarks,
              detected.personCount,
              current.current.settings,
            );
            const guidance = feedbackTracker.current.push(sample);
            const canvas = canvasRef.current;
            if (canvas) {
              canvas.width = detected.width;
              canvas.height = detected.height;
              const ctx = canvas.getContext("2d");
              if (ctx) {
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                // Keep the guide steady; tracking uncertainty belongs in the text.
                ctx.strokeStyle = "#cbd4df";
                ctx.lineWidth = Math.max(3, canvas.width / 320);
                ctx.strokeRect(
                  canvas.width * 0.12,
                  canvas.height * 0.06,
                  canvas.width * 0.76,
                  canvas.height * 0.88,
                );
              }
            }
            if (current.current.phase === "recording") {
              firstMediaTime.current ??= sample.t;
              samples.current.push({
                ...sample,
                t: sample.t - firstMediaTime.current,
              });
              if (samples.current.length > 15000) {
                fail("Die Aufnahme ist zu lang. Bitte starte erneut.");
                return;
              }
            }
            if (performance.now() - lastPublish.current > 250) {
              lastPublish.current = performance.now();
              update({
                ready: current.current.phase === "ready" && guidance.ready,
                feedback:
                  guidance.issue ||
                  (current.current.phase === "recording"
                    ? gaitWalkingText(current.current.settings.view)
                    : guidance.ready
                    ? gaitReadyText(current.current.settings.view)
                    : GAIT_CHECKING),
              });
            }
          } catch (error) {
            if (epoch.current === requestEpoch)
              fail(
                error instanceof Error
                  ? error.message
                  : "Die Bildauswertung ist fehlgeschlagen.",
              );
          } finally {
            clearTimeout(timeout);
          }
          if (epoch.current === requestEpoch)
            video.requestVideoFrameCallback((...args) => {
              void frame(...args);
            });
        };
        video.requestVideoFrameCallback((...args) => {
          void frame(...args);
        });
      } catch (error) {
        const message =
          error instanceof DOMException
            ? "Die Kamera ist nicht verfügbar. Prüfe die Freigabe und versuche es erneut."
            : error instanceof Error
            ? error.message
            : "Die Kamera konnte nicht gestartet werden.";
        if (epoch.current === requestEpoch) fail(message);
        throw new Error(message);
      }
    },
    [fail, setCameraActive, update],
  );

  const perform = useCallback(
    async (action: GaitAction, settings?: GaitSettings) => {
      if (action === "prepare") {
        await prepare(settings);
        return;
      }
      if (action === "cancel") {
        release();
        samples.current = [];
        manual.current = null;
        update({ ...initialState(), settings: current.current.settings });
        return;
      }
      if (action === "stop") {
        if (current.current.phase !== "recording")
          throw new Error("Es läuft keine Messung.");
        finish();
        return;
      }
      if (action === "start") {
        if (
          current.current.phase !== "ready" ||
          !current.current.ready ||
          performance.now() - lastFrameWallTime.current > 500
        )
          throw new Error(
            "Die Kamera muss beide Beine und Füße zunächst gut erkennen.",
          );
        startedAt.current = performance.now();
        firstMediaTime.current = null;
        samples.current = [];
        manual.current = null;
        meta.current = {
          id: crypto.randomUUID(),
          recordedAt: new Date().toISOString(),
        };
        update({
          phase: "recording",
          ready: false,
          elapsedSeconds: 0,
          markerPhase: "idle",
          feedback: gaitWalkingText(current.current.settings.view),
        });
        return;
      }
      if (action === "marker") {
        if (
          current.current.phase !== "recording" ||
          current.current.settings.distanceMeters === null ||
          current.current.markerPhase === "done"
        )
          throw new Error("Keine offene Streckenmessung.");
        const now = performance.now();
        if (!manual.current) {
          manual.current = { start: now, end: null };
          update({ markerPhase: "timing" });
        } else {
          if (now - manual.current.start < 1000)
            throw new Error(
              "Die Streckenzeit muss mindestens eine Sekunde betragen.",
            );
          manual.current.end = now;
          update({ markerPhase: "done" });
        }
      }
    },
    [finish, prepare, release, update],
  );
  const performRef = useRef(perform);
  useEffect(() => {
    performRef.current = perform;
  }, [perform]);
  useEffect(
    () =>
      registerGaitControls((action, settings) =>
        performRef.current(action, settings),
      ),
    [],
  );
  const act = (action: GaitAction) => {
    void perform(action).catch((error) =>
      update({
        feedback:
          error instanceof Error ? error.message : "Aktion nicht verfügbar.",
      }),
    );
  };
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (
        current.current.cameraActive &&
        hasAnalyzedFrame.current &&
        performance.now() - lastFrameWallTime.current > 500 &&
        current.current.feedback !== GAIT_CAMERA_INTERRUPTED
      ) {
        feedbackTracker.current = new GaitFeedbackTracker();
        update({ ready: false, feedback: GAIT_CAMERA_INTERRUPTED });
      }
      if (
        current.current.cameraActive &&
        performance.now() - lastFrameWallTime.current > 15000
      ) {
        fail("Die Kamera liefert keine neuen Bilder. Bitte starte erneut.");
        return;
      }
      if (current.current.phase === "recording") {
        const seconds = (performance.now() - startedAt.current) / 1000;
        if (seconds >= current.current.settings.durationSeconds) finish();
        else update({ elapsedSeconds: seconds });
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [fail, finish, update]);
  useEffect(() => {
    const pause = (event: Event) => {
      if (
        ownPause.current ||
        !["starting", "ready", "recording"].includes(current.current.phase)
      )
        return;
      const detail = (event as CustomEvent<PauseCameraEventDetail>).detail;
      if (detail) detail.claimed = true;
      fail("Die Messung wurde für eine andere Kamerafunktion beendet.", false);
      detail?.complete();
    };
    const hide = () => {
      if (
        document.hidden &&
        (current.current.cameraActive || current.current.phase === "starting")
      )
        fail("Die Messung wurde unterbrochen. Bitte starte erneut.");
    };
    window.addEventListener(VIDEO_CALL_PAUSE_CAMERA_EVENT, pause);
    document.addEventListener("visibilitychange", hide);
    publishGaitState(current.current);
    return () => {
      window.removeEventListener(VIDEO_CALL_PAUSE_CAMERA_EVENT, pause);
      document.removeEventListener("visibilitychange", hide);
      release();
      samples.current = [];
      publishGaitState(null);
    };
  }, [fail, release]);
  const inMeasurement = state.phase !== "preparation" || Boolean(state.result);
  const back = () => {
    if (inMeasurement) {
      act("cancel");
      setPage(0);
    } else {
      release();
      onReturn();
    }
  };
  useRegisterActiveAppControls({
    id: "gait-assessment",
    label: "Ganganalyse",
    back: () => {
      back();
      return { message: inMeasurement ? "Die Vorbereitung wird angezeigt." : "Das Hauptmenü ist geöffnet." };
    },
    next: state.result
      ? () => {
          setPage(1);
          return { message: "Messqualität wird angezeigt." };
        }
      : undefined,
    previous: state.result
      ? () => {
          setPage(0);
          return { message: "Ergebnisse werden angezeigt." };
        }
      : undefined,
    actions: [
      {
        id: "start",
        description:
          "Bereitet die Kamera vor oder startet die geprüfte Gangmessung.",
        endAssistantSession: true,
        execute: async () => {
          await perform(
            current.current.phase === "ready" ? "start" : "prepare",
          );
          return { message: "Ganganalyse bereit." };
        },
      },
      {
        id: "stop",
        description: "Beendet die Gangmessung und zeigt die Ergebnisse.",
        execute: async () => {
          await perform("stop");
          return { message: "Messung beendet." };
        },
      },
      {
        id: "cancel",
        description: "Bricht die Ganganalyse ab und schaltet die Kamera aus.",
        execute: async () => {
          await perform("cancel");
          return { message: "Messung abgebrochen." };
        },
      },
    ],
    getState: () => ({
      phase: current.current.phase,
      feedback: current.current.feedback,
      cadence: current.current.result?.cadence ?? null,
    }),
  });
  const showCamera = ["starting", "ready", "recording"].includes(state.phase);
  const result = state.result;
  return (
    <section className={styles.app} aria-label="Ganganalyse">
      <ReturnButton onReturn={back} ariaLabel={inMeasurement ? "Zurück zur Vorbereitung" : "Zurück zum Hauptmenü"} />
      <div className={styles.content}>
        <div className={showCamera ? styles.camera : styles.hiddenCamera}>
          <video
            ref={videoRef}
            muted
            playsInline
            aria-label="Kamerabild für die Ganganalyse"
          />
          <canvas ref={canvasRef} aria-hidden="true" />
        </div>
        {!showCamera && !result && (
          <div className={styles.preparation}>
            <h1>{t("Wie gehst du heute?")}</h1>
            <p className={styles.duration}>
              {state.settings.durationSeconds} {t("Sekunden in deinem Tempo.")}</p>
            <ol className={styles.steps}>
              <li>{state.settings.view === "side"
                ? "Kamera seitlich zum Gehweg aufstellen."
                : "Kamera vor dem Gehweg aufstellen."}</li>
              <li>Ruhig stehen. Oberkörper und Füße ganz im Bild.</li>
              <li>{state.settings.view === "side"
                ? "Nach dem Start durch das Bild gehen."
                : "Nach dem Start auf die Kamera zugehen."}</li>
            </ol>
            <p className={styles.safety}>
              Gewohnte Gehhilfe nutzen. Bei Bedarf begleiten lassen.
              Erst hinter der Messstrecke wenden.
            </p>
            <p className={styles.disclosure}>
              Schrittrhythmus geschätzt. Keine medizinische Beurteilung.
              Kein Video gespeichert.
            </p>
          </div>
        )}
        {result && (
          <div className={styles.results}>
            <h1>
              {result.status === "estimated"
                ? t("Deine Gangmessung")
                : "Bitte wiederhole die Messung"}
            </h1>
            {page === 0 ? (
              <>
                <div className={styles.metrics}>
                  <div>
                    <strong>{number(result.cadence)}</strong>
                    <span>Schritte pro Minute · geschätzt</span>
                  </div>
                  <div>
                    <strong>{number(result.observedSteps)}</strong>
                    <span>Ausgewertete Schritte · geschätzt</span>
                  </div>
                  <div>
                    <strong>
                      {result.speed
                        ? `${number(result.speed.metersPerSecond, 2)} m/s`
                        : `${number(result.durationSeconds)} s`}
                    </strong>
                    <span>
                      {result.speed
                        ? "Tempo · manuell gestoppte Strecke"
                        : "Aufnahmedauer"}
                    </span>
                  </div>
                </div>
                <p>
                  {result.status === "estimated"
                    ? "Nur Messungen mit gleicher Kameraansicht und gleicher Gehhilfe vergleichen."
                    : result.reasons[0]}
                </p>
                <p className={styles.note}>
                  Keine Diagnose. Schrittzeiten sind aus Fußbewegungen
                  geschätzt.
                </p>
              </>
            ) : (
              <>
                <p>
                  {number(result.usablePercent)} % auswertbar ·{" "}
                  {number(result.effectiveFps, 1)} Bilder/s
                </p>
                <p>
                  Schrittabstand in der Zeit:{" "}
                  {number(result.stepIntervalSeconds, 2)}
                  {result.stepIntervalSeconds !== null ? " s" : ""}
                </p>
                <p>
                  Schwankung:{" "}
                  {result.intervalVariationPercent === null
                    ? "Mindestens 20 auswertbare Schrittintervalle erforderlich."
                    : `${number(
                        result.intervalVariationPercent,
                        1,
                      )} % · experimentell`}
                </p>
                <p>{result.reasons.join(" ")}</p>
              </>
            )}
          </div>
        )}
        {!result && (showCamera || state.feedback) && (
          <div className={showCamera ? styles.liveFeedback : styles.feedback}>
            {showCamera && (
              <p className={styles.timer}>
                {state.phase === "recording"
                  ? `Messung läuft · ${Math.floor(state.elapsedSeconds)} / ${
                      state.settings.durationSeconds
                    } Sekunden`
                  : state.phase === "starting"
                  ? "Kamera wird vorbereitet"
                  : "Vorbereitung · Noch keine Messung"}
              </p>
            )}
            <p
              className={styles.guidance}
              role="status"
              aria-live="polite"
              aria-atomic="true"
            >
              {t(state.feedback)}
            </p>
          </div>
        )}
        <div className={styles.actions}>
          {["preparation", "error", "complete"].includes(state.phase) && (
            <AccessibleButton
              intent="primary"
              role="enter"
              onClick={() => act("prepare")}
            >
              {result ? "Erneut messen" : "Kamera vorbereiten"}
            </AccessibleButton>
          )}
          {state.phase === "ready" && (
            <AccessibleButton
              intent="primary"
              role="enter"
              disabled={!state.ready}
              onClick={() => act("start")}
            >
              Messung starten
            </AccessibleButton>
          )}
          {state.phase === "recording" && (
            <AccessibleButton
              intent="primary"
              role="enter"
              onClick={() => act("stop")}
            >
              Messung beenden
            </AccessibleButton>
          )}
          {state.phase === "recording" &&
            state.settings.distanceMeters !== null &&
            state.markerPhase !== "done" && (
              <AccessibleButton onClick={() => act("marker")}>
                {state.markerPhase === "timing"
                  ? "Ziellinie erreicht"
                  : "Startlinie passiert"}
              </AccessibleButton>
            )}
          {showCamera && (
            <AccessibleButton onClick={() => act("cancel")}>
              Abbrechen
            </AccessibleButton>
          )}
        </div>
        {result && (
          <ContentNavigation
            ariaLabel="Messergebnisse"
            statusTitle={page === 0 ? "Ergebnisse" : "Messqualität"}
            previousDisabled={page === 0}
            nextDisabled={page === 1}
            onPrevious={() => setPage(0)}
            onNext={() => setPage(1)}
            status={`${page + 1} von 2`}
            alwaysVisible
          />
        )}
      </div>
    </section>
  );
}
