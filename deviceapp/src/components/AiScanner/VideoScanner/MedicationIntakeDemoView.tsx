import type { RefObject } from "react";
import {
  IconCamera,
  IconCheck,
  IconChevronDown,
  IconCircleCheck,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconX,
} from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import { AccessibleButton, Disclosure, DisclosureTrigger } from "@/components/DeviceUI";
import type { DetectionDiagnosticFrame } from "./DetectionLiveLog";
import type { IntakeFrameScore } from "./videoScan.intakeFrames";
import {
  BODY_SKELETON,
  CONF_THRESH,
  getSegmentColor,
  LINE_CONF_THRESH,
} from "./videoScan.shared";
import styles from "./medicationIntakeDemo.module.scss";

type DemoPhase =
  | "idle"
  | "starting"
  | "recording"
  | "analyzing"
  | "result"
  | "error";

type Keypoint = { x?: number; y?: number; confidence?: number };
type PoseDetection = {
  class_name?: string;
  keypoints?: Keypoint[];
};
type YoloAnalysisFrame = {
  detections?: PoseDetection[];
  error?: unknown;
};

type Props = {
  phase: DemoPhase;
  elapsedSeconds: number;
  durationSeconds: number;
  cameraEnabled: boolean;
  frame: DetectionDiagnosticFrame | null;
  frameScores: IntakeFrameScore[];
  recordings: string[];
  yoloAnalysis: Array<YoloAnalysisFrame | null | undefined>;
  selectedDeepAiFrameIndices: number[];
  evidenceFrames: DetectionDiagnosticFrame[];
  result: Record<string, unknown> | null;
  error: string | null;
  naturalWidth: number;
  naturalHeight: number;
  videoWidth: number;
  videoHeight: number;
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  longCanvasRef: RefObject<HTMLCanvasElement | null>;
  onStart: () => void;
  onStop: () => void;
  onReturnToStart: () => void;
};

const RESULT_LABELS: Record<string, string> = {
  tookMedication: "Einnahme erkannt",
  probability: "Wahrscheinlichkeit",
  needsMoreImages: "Weitere Bilder erforderlich",
  organizerRecognized: "Medikamentenbehälter erkannt",
  extractionObserved: "Entnahme erkannt",
  mouthContactObserved: "Hand am Mund erkannt",
  sameHandContinuity: "Kontinuität derselben Hand",
  discardObserved: "Wegwerfbewegung erkannt",
  stationaryFaceTouch: "Statische Gesichtsberührung",
  contradictoryEvidence: "Widersprüchliche Hinweise",
  evidence: "Erkannte Hinweise",
  reason: "Begründung",
  answer: "Antwort",
  verificationSource: "Auswertungsquelle",
  deepAiVerificationAttempts: "Deep-AI-Durchläufe",
};

const EVIDENCE_DETAIL_LABELS: Record<string, string> = {
  relevanz: "Relevanz",
  bildqualität: "Bildqualität",
  lokalerScore: "Lokaler Score",
  räumlicherScore: "Räumlicher Score",
  zeitlicherScore: "Zeitlicher Score",
  bewegungsphase: "Bewegungsphase",
  sequenzVollständigkeit: "Sequenzvollständigkeit",
  evidenzQuelle: "Evidenzquelle",
  yoloAnker: "YOLO-Anker",
  deepAiPass: "Deep-AI-Durchlauf",
  deepAiCrop: "Deep-AI-Ausschnitt",
};

function PoseOverlay({
  detections,
  width,
  height,
}: {
  detections: PoseDetection[];
  width: number;
  height: number;
}) {
  return (
    <svg
      className={styles.poseOverlay}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {detections
        .filter((detection) => detection.class_name === "person")
        .map((detection, detectionIndex) => (
          <g key={detectionIndex}>
            {BODY_SKELETON.map(([firstIndex, secondIndex], segmentIndex) => {
              const first = detection.keypoints?.[firstIndex];
              const second = detection.keypoints?.[secondIndex];
              if (
                !first ||
                !second ||
                (first.confidence ?? 0) < LINE_CONF_THRESH ||
                (second.confidence ?? 0) < LINE_CONF_THRESH
              ) {
                return null;
              }

              return (
                <line
                  key={segmentIndex}
                  x1={first.x}
                  y1={first.y}
                  x2={second.x}
                  y2={second.y}
                  stroke={getSegmentColor(firstIndex, secondIndex)}
                  strokeWidth={5}
                  strokeLinecap="round"
                />
              );
            })}
            {(detection.keypoints || []).map((keypoint, keypointIndex) => {
              if (
                (keypoint.confidence ?? 0) < CONF_THRESH ||
                typeof keypoint.x !== "number" ||
                typeof keypoint.y !== "number"
              ) {
                return null;
              }

              const isWrist = keypointIndex === 9 || keypointIndex === 10;
              return (
                <circle
                  key={keypointIndex}
                  cx={keypoint.x}
                  cy={keypoint.y}
                  r={isWrist ? 9 : 5}
                  fill={isWrist ? "#ffd166" : "#ffffff"}
                  stroke="rgba(8, 13, 20, 0.72)"
                  strokeWidth={2}
                />
              );
            })}
          </g>
        ))}
    </svg>
  );
}

function booleanValue(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function numberValue(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is string =>
          typeof item === "string" && Boolean(item.trim()),
      )
    : [];
}

function phaseLabel(phase: IntakeFrameScore["temporalPhase"]): string {
  if (phase === "approach") return "Annäherung";
  if (phase === "interaction") return "Kontakt";
  if (phase === "retreat") return "Rückbewegung";
  return "Kontext";
}

function resultFieldValue(value: unknown): string {
  if (value === null || typeof value === "undefined") return "–";
  if (typeof value === "boolean") return value ? "Ja" : "Nein";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value;
  return JSON.stringify(value, null, 2);
}

function Observation({
  complete,
  label,
  detail,
}: {
  complete: boolean;
  label: string;
  detail: string;
}) {
  return (
    <li className={complete ? styles.observationComplete : ""}>
      <span aria-hidden="true">
        <AppIcon icon={complete ? IconCheck : IconX} />
      </span>
      <div>
        <strong>{label}</strong>
        <small>{detail}</small>
      </div>
    </li>
  );
}

export default function MedicationIntakeDemoView({
  phase,
  elapsedSeconds,
  durationSeconds,
  cameraEnabled,
  frame,
  frameScores,
  recordings,
  yoloAnalysis,
  selectedDeepAiFrameIndices,
  evidenceFrames,
  result,
  error,
  naturalWidth,
  naturalHeight,
  videoWidth,
  videoHeight,
  videoRef,
  canvasRef,
  longCanvasRef,
  onStart,
  onStop,
  onReturnToStart,
}: Props) {
  const probability = numberValue(result?.probability);
  const detected = Boolean(
    booleanValue(result?.tookMedication) === true ||
      (probability !== null && probability >= 50),
  );
  const bestScore = frameScores.reduce<IntakeFrameScore | null>(
    (best, current) => (!best || current.score > best.score ? current : best),
    null,
  );
  const detections = (frame?.detections || []) as PoseDetection[];
  const personDetected =
    detections.some((detection) => detection.class_name === "person") ||
    yoloAnalysis.some((analysisFrame) =>
      (analysisFrame?.detections || []).some(
        (detection) => detection.class_name === "person",
      ),
    );
  const handToMouthDetected =
    booleanValue(result?.mouthContactObserved) === true ||
    (bestScore?.closeness ?? 0) >= 0.58;
  const sequenceDetected =
    detected || (bestScore?.sequenceCompleteness ?? 0) >= 0.3;
  const evidence = stringList(result?.evidence).slice(0, 3);
  const reason = stringValue(result?.reason);
  const localFallback = result?.verificationSource === "local_pose_fallback";
  const remainingSeconds = Math.max(
    0,
    Math.ceil(durationSeconds - elapsedSeconds),
  );
  const remainingProgress =
    phase === "idle" || phase === "starting" || phase === "error"
      ? 100
      : phase === "recording"
      ? Math.max(
          0,
          Math.min(
            100,
            ((durationSeconds - elapsedSeconds) / durationSeconds) * 100,
          ),
        )
      : 0;
  const showFrozenFrame = phase === "analyzing" && Boolean(frame?.image);
  const showResult = phase === "result";
  const controlDisabled = phase === "starting" || phase === "analyzing";
  const controlLabel =
    phase === "recording"
      ? "Stopp"
      : phase === "starting"
      ? "Startet …"
      : phase === "analyzing"
      ? "Auswertung …"
      : "Start";
  const controlIcon = phase === "recording" ? IconPlayerStopFilled : IconPlayerPlayFilled;
  const cameraStatus =
    phase === "analyzing"
      ? "Aufnahme beendet"
      : phase === "recording"
      ? personDetected
        ? "Pose erkannt"
        : "Live"
      : phase === "starting"
      ? "Kamera startet"
      : "Bereit";

  const selectedDeepAiFrameSet = new Set(selectedDeepAiFrameIndices);
  const frameScoreByIndex = new Map(
    frameScores.map((score) => [score.frameIndex, score]),
  );
  const evidenceFrameByIndex = new Map(
    evidenceFrames.map((evidenceFrame) => [
      evidenceFrame.frameIndex,
      evidenceFrame,
    ]),
  );
  const analyzedFrameIndices = yoloAnalysis.reduce<number[]>(
    (indices, analysisFrame, index) => {
      if (analysisFrame) indices.push(index);
      return indices;
    },
    [],
  );
  const fallbackFrameStride = Math.max(1, Math.ceil(recordings.length / 24));
  const fallbackFrameIndices = recordings
    .map((_, index) => index)
    .filter(
      (index) =>
        index % fallbackFrameStride === 0 || index === recordings.length - 1,
    );
  const sequenceFrameIndices = Array.from(
    new Set([
      ...(analyzedFrameIndices.length
        ? analyzedFrameIndices
        : fallbackFrameIndices),
      ...selectedDeepAiFrameIndices,
    ]),
  ).sort((first, second) => first - second);
  const visibleResult = result
    ? Object.fromEntries(
        Object.entries(result).filter(([key]) => key !== "aiUsage"),
      )
    : null;
  const resultEntries = Object.entries(visibleResult || {});

  return (
    <section className={styles.demo} aria-label="Einnahmeerkennung">
      <div className={showResult ? styles.resultView : styles.captureLayout}>
        <div
          className={
            showResult ? styles.hiddenCameraColumn : styles.cameraColumn
          }
          aria-hidden={showResult}
        >
          <h1 className={styles.demoTitle}>Demonstrator (schnell)</h1>
          <p className={styles.demoDescription}>Bitte nur 1 Person im Bild.</p>
          <div
            className={styles.cameraFrame}
            style={{ aspectRatio: `${videoWidth} / ${videoHeight}` }}
          >
            <video
              ref={videoRef}
              className={showFrozenFrame ? styles.hiddenVideo : styles.video}
              width={videoWidth}
              height={videoHeight}
              playsInline
              muted
            />
            {showFrozenFrame ? (
              <img
                className={styles.frozenFrame}
                src={frame?.image}
                alt="Aufnahme für die laufende Auswertung"
              />
            ) : null}
            {detections.length ? (
              <PoseOverlay
                detections={detections}
                width={naturalWidth}
                height={naturalHeight}
              />
            ) : null}

            <div className={styles.cameraStatus}>
              <span
                className={
                  cameraEnabled && phase === "recording"
                    ? styles.liveDot
                    : styles.waitingDot
                }
                aria-hidden="true"
              />
              {cameraStatus}
            </div>

            {phase === "idle" && !cameraEnabled ? (
              <div className={styles.cameraPlaceholder} aria-hidden="true">
                <AppIcon icon={IconCamera} />
              </div>
            ) : null}

            {phase === "starting" || phase === "analyzing" ? (
              <div className={styles.processingOverlay} aria-live="polite">
                <span className={styles.spinner} aria-hidden="true" />
                <strong>
                  {phase === "starting"
                    ? "Kamera startet …"
                    : "Auswertung läuft …"}
                </strong>
              </div>
            ) : null}

            {phase === "error" ? (
              <div className={styles.processingOverlay} aria-live="polite">
                <span className={styles.errorIcon} aria-hidden="true">
                  <AppIcon icon={IconX} />
                </span>
                <strong>Kamera nicht verfügbar</strong>
                <small>
                  {error || "Bitte prüfen und noch einmal starten."}
                </small>
              </div>
            ) : null}

            {!showResult ? (
              <>
                <div
                  className={styles.countdownTrack}
                  role="progressbar"
                  aria-label="Verbleibende Aufnahmezeit"
                  aria-valuemin={0}
                  aria-valuemax={durationSeconds}
                  aria-valuenow={
                    phase === "recording"
                      ? remainingSeconds
                      : phase === "analyzing"
                      ? 0
                      : durationSeconds
                  }
                >
                  <span style={{ width: `${remainingProgress}%` }} />
                </div>

                <AccessibleButton
                  type="button"
                  className={`${styles.startStopButton} ${
                    phase === "recording" ? styles.stopButton : ""
                  }`}
                  onClick={phase === "recording" ? onStop : onStart}
                  disabled={controlDisabled}
                  icon={
                    <AppIcon icon={controlIcon} />
                  }
                >
                  {controlLabel}
                </AccessibleButton>
              </>
            ) : null}
          </div>
        </div>

        {showResult ? (
          <div className={styles.resultScroll}>
            <article className={styles.resultPanel} aria-live="polite">
              <div className={styles.resultSummary}>
                <div className={styles.resultVerdict}>
                  <div
                    className={`${styles.resultIcon} ${
                      detected
                        ? styles.resultIconPositive
                        : styles.resultIconNegative
                    }`}
                    aria-hidden="true"
                  >
                    <AppIcon icon={detected ? IconCircleCheck : IconX} />
                  </div>
                  <h1
                    className={
                      detected ? styles.positiveTitle : styles.negativeTitle
                    }
                  >
                    {detected ? "Einnahme erkannt" : "Keine Einnahme erkannt"}
                  </h1>
                  <p className={styles.resultReason}>
                    {reason ||
                      (detected
                        ? "Eine vollständige Hand-zum-Mund-Bewegung wurde erkannt."
                        : "Innerhalb der zehn Sekunden war keine vollständige Einnahmesequenz sichtbar.")}
                  </p>

                  <div className={styles.confidenceRow}>
                    <div>
                      <strong>
                        {probability === null
                          ? "–"
                          : `${Math.round(probability)} %`}
                      </strong>
                      <small>Erkennungssicherheit</small>
                    </div>
                  </div>
                </div>

                <div className={styles.resultObservations}>
                  <h2>Was wurde erkannt?</h2>
                  <ul className={styles.observations}>
                    <Observation
                      complete={
                        personDetected ||
                        Boolean(bestScore && bestScore.handDistance !== null)
                      }
                      label="Person und Körperpunkte"
                      detail="Kopf, Schultern, Arme und Hände waren auswertbar."
                    />
                    <Observation
                      complete={handToMouthDetected}
                      label="Hand zum Mund"
                      detail="Die Annäherung der Hand an den Mund wurde geprüft."
                    />
                    <Observation
                      complete={sequenceDetected}
                      label="Vollständiger Ablauf"
                      detail="Annäherung, Kontakt und Rückbewegung gehören zusammen."
                    />
                  </ul>

                  {evidence.length ? (
                    <ul className={styles.evidenceList}>
                      {evidence.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>
            </article>

            <AccessibleButton
              type="button"
              intent="primary"
              className={styles.resultStartButton}
              onClick={onReturnToStart}
              icon={<AppIcon icon={IconPlayerPlayFilled} />}
            >
              Start
            </AccessibleButton>

            <div className={styles.scrollCue} aria-hidden="true">
              <span>Weitere Erkennungsdetails</span>
              <AppIcon icon={IconChevronDown} />
            </div>

            <section className={styles.detailSection}>
              <header className={styles.detailHeader}>
                <div>
                  <span>Lokale Analyse</span>
                  <h2>YOLO-Sequenz</h2>
                </div>
                <strong>{sequenceFrameIndices.length} Frames</strong>
              </header>
              <p className={styles.detailIntro}>
                Die farbigen Linien zeigen die erkannten Körperpunkte. Hände
                sind gelb hervorgehoben; für Deep AI ausgewählte Frames sind
                zusätzlich markiert.
              </p>

              {sequenceFrameIndices.length ? (
                <div className={styles.sequenceGrid}>
                  {sequenceFrameIndices.map((frameIndex) => {
                    const analysisFrame = yoloAnalysis[frameIndex];
                    const evidenceFrame = evidenceFrameByIndex.get(frameIndex);
                    const frameDetections =
                      analysisFrame?.detections ||
                      (evidenceFrame?.detections as PoseDetection[]) ||
                      [];
                    const frameScore = frameScoreByIndex.get(frameIndex);
                    const frameTime = recordings.length
                      ? (frameIndex / Math.max(1, recordings.length - 1)) *
                        durationSeconds
                      : 0;
                    const selected = selectedDeepAiFrameSet.has(frameIndex);

                    return (
                      <figure
                        key={frameIndex}
                        className={`${styles.sequenceFrame} ${
                          selected ? styles.sequenceFrameSelected : ""
                        }`}
                      >
                        <div className={styles.analysisImage}>
                          <img
                            src={recordings[frameIndex] || evidenceFrame?.image}
                            alt={`YOLO-Frame ${frameIndex + 1}`}
                          />
                          {frameDetections.length ? (
                            <PoseOverlay
                              detections={frameDetections}
                              width={naturalWidth}
                              height={naturalHeight}
                            />
                          ) : null}
                          <div className={styles.frameBadges}>
                            <span>
                              {analysisFrame ? "YOLO" : "Zwischenframe"}
                            </span>
                            {selected ? <strong>Deep AI</strong> : null}
                          </div>
                        </div>
                        <figcaption>
                          <div className={styles.frameTitle}>
                            <strong>Frame {frameIndex + 1}</strong>
                            <span>{frameTime.toFixed(1)} s</span>
                          </div>
                          {frameScore ? (
                            <div className={styles.frameMetrics}>
                              <span>Score {frameScore.score.toFixed(0)}</span>
                              <span>
                                {phaseLabel(frameScore.temporalPhase)}
                              </span>
                              <span>
                                Sequenz{" "}
                                {Math.round(
                                  frameScore.sequenceCompleteness * 100,
                                )}
                                %
                              </span>
                            </div>
                          ) : (
                            <small>
                              {analysisFrame?.error
                                ? "YOLO-Analyse fehlgeschlagen"
                                : "Kein Bewegungswert verfügbar"}
                            </small>
                          )}
                        </figcaption>
                      </figure>
                    );
                  })}
                </div>
              ) : (
                <div className={styles.emptyDetail}>
                  Für diesen Lauf sind keine YOLO-Frames verfügbar.
                </div>
              )}
            </section>

            <section className={styles.detailSection}>
              <header className={styles.detailHeader}>
                <div>
                  <span>Ausgewählte Evidenz</span>
                  <h2>An Deep AI übergeben</h2>
                </div>
                <strong>{evidenceFrames.length} Bilder</strong>
              </header>
              <p className={styles.detailIntro}>
                Diese Frames wurden aus der Sequenz ausgewählt. Links steht das
                YOLO-Bild mit Pose-Overlay, rechts der tatsächlich geprüfte
                Personenausschnitt.
              </p>

              {evidenceFrames.length ? (
                <div className={styles.deepAiGrid}>
                  {evidenceFrames.map((evidenceFrame, evidenceIndex) => (
                    <article
                      className={styles.deepAiCard}
                      key={`${evidenceFrame.frameIndex}-${evidenceIndex}`}
                    >
                      <div className={styles.deepAiImages}>
                        <div className={styles.analysisImage}>
                          <img
                            src={evidenceFrame.image}
                            alt={`Ausgewähltes Frame ${
                              evidenceFrame.frameIndex + 1
                            }`}
                          />
                          {evidenceFrame.detections.length ? (
                            <PoseOverlay
                              detections={
                                evidenceFrame.detections as PoseDetection[]
                              }
                              width={naturalWidth}
                              height={naturalHeight}
                            />
                          ) : null}
                          <span className={styles.imageLabel}>YOLO + Pose</span>
                        </div>
                        {evidenceFrame.deepAiImage ? (
                          <div className={styles.analysisImage}>
                            <img
                              src={evidenceFrame.deepAiImage}
                              alt={`Deep-AI-Ausschnitt ${evidenceIndex + 1}`}
                            />
                            <span className={styles.imageLabel}>
                              Deep-AI-Ausschnitt
                            </span>
                          </div>
                        ) : null}
                      </div>
                      <h3>{evidenceFrame.label}</h3>
                      {evidenceFrame.details ? (
                        <dl className={styles.evidenceDetails}>
                          {Object.entries(evidenceFrame.details).map(
                            ([key, value]) => (
                              <div key={key}>
                                <dt>{EVIDENCE_DETAIL_LABELS[key] || key}</dt>
                                <dd>{resultFieldValue(value)}</dd>
                              </div>
                            ),
                          )}
                        </dl>
                      ) : null}
                    </article>
                  ))}
                </div>
              ) : (
                <div className={styles.emptyDetail}>
                  {localFallback
                    ? "Die externe Bildprüfung war nicht verfügbar; das Ergebnis stammt vollständig aus der lokalen Posenanalyse."
                    : "Für diesen Lauf wurde kein Bild an Deep AI übergeben."}
                </div>
              )}
            </section>

            <section className={styles.detailSection}>
              <header className={styles.detailHeader}>
                <div>
                  <span>Vollständige Antwort</span>
                  <h2>Gesamtes Resultat</h2>
                </div>
                <strong>{resultEntries.length} Felder</strong>
              </header>

              <dl className={styles.resultDataGrid}>
                {resultEntries.map(([key, value]) => (
                  <div key={key}>
                    <dt>{RESULT_LABELS[key] || key}</dt>
                    <dd>{resultFieldValue(value)}</dd>
                  </div>
                ))}
              </dl>

              <Disclosure className={styles.rawResult}>
                <DisclosureTrigger>Technische Rohdaten (JSON)</DisclosureTrigger>
                <pre>{JSON.stringify(visibleResult, null, 2)}</pre>
              </Disclosure>
            </section>
          </div>
        ) : null}
      </div>

      <canvas
        ref={canvasRef}
        className={styles.processingElement}
        width={naturalWidth}
        height={naturalHeight}
      />
      <canvas ref={longCanvasRef} className={styles.processingElement} />
    </section>
  );
}
