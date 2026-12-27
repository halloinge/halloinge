import { AppIcon, DeviceShortcuts } from "@/components/DeviceUI";
import React from "react";
import { Button } from "@/components/DeviceUI";
import { IconTrash, IconX } from "@tabler/icons-react";
import {
  MAX_DEEPAI_SECOND_PASS_FRAMES,
  MAX_DEEPAI_THIRD_PASS_FRAMES,
  normalizedProbability,
  statusForVerification,
  type DetectionEventStatus,
  type DetectionFlowDefinition,
  type DetectionRun,
} from "@/lib/backgroundDetection";
import { DetectionOverlay } from "./MediaDebugPanels";
import styles from "./videoScan.module.scss";

export type DetectionLogLevel = "info" | "success" | "warning" | "error";

export type DetectionLogEntry = {
  id: string;
  timestamp: string;
  level: DetectionLogLevel;
  stage: string;
  message: string;
  details?: Record<string, string | number | boolean | null>;
};

export type DetectionDiagnosticFrame = {
  image: string;
  deepAiImage?: string;
  frameIndex: number;
  capturedAt: string;
  detections: any[];
  label: string;
  details?: Record<string, string | number | boolean | null>;
};

type Props = {
  open: boolean;
  entries: DetectionLogEntry[];
  flow: DetectionFlowDefinition;
  run: DetectionRun | null;
  scanning: boolean;
  processing: boolean;
  capturedFrames: number;
  frame: DetectionDiagnosticFrame | null;
  evidenceFrames: DetectionDiagnosticFrame[];
  result: Record<string, unknown> | null;
  naturalWidth: number;
  naturalHeight: number;
  onClear: () => void;
  onClose: () => void;
};

function timestampLabel(timestamp: string) {
  const date = new Date(timestamp);
  const time = date.toLocaleTimeString("de-DE", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  return `${time}.${String(date.getMilliseconds()).padStart(3, "0")}`;
}

function durationLabel(milliseconds: number) {
  if (milliseconds === 0) return "kontinuierlich";
  return `${milliseconds / 1000} s`;
}

type FlowStep = {
  stage: string;
  title: string;
  text: string;
};

type FlowStepState = "pending" | "active" | "complete" | "warning" | "error";

function pipelineSteps(
  flow: DetectionFlowDefinition,
  trigger?: string
): FlowStep[] {
  const medication = flow.type === "medication_intake";
  const yoloOnlyFall =
    flow.type === "fall" && flow.fallVerificationMode === "yolo_only";
  const recordedReplay = trigger === "test_recording";
  return [
    {
      stage: "Trigger",
      title: "1. Trigger",
      text: recordedReplay
        ? "Ein gespeichertes Testvideo startet einen isolierten Replay-Lauf. Das Ergebnis bleibt in den lokalen Testdaten und wird nicht als echter Pflegefall weitergegeben."
        : medication
        ? "Ein UI-Test oder Pillenspender-Ereignis startet einen exklusiven Lauf; niedrigere Prioritäten pausieren. Die C-Taste öffnet nur diesen Diagnosebereich."
        : "Der Hintergrund-Sampler läuft ohne externen Trigger.",
    },
    {
      stage: "Aufnahme",
      title: "2. Beobachten",
      text: recordedReplay
        ? `Das Video wird höchstens ${flow.observationMs / 1000} Sekunden lang mit ${(
            1000 / flow.sampleIntervalMs
          ).toFixed(0)} FPS wiedergegeben. Kürzere Videos liefern entsprechend weniger Frames.`
        : medication
        ? `${flow.observationMs / 1000} Sekunden mit ${(
            1000 / flow.sampleIntervalMs
          ).toFixed(0)} FPS bei ${flow.resolution}; Ziel sind ${Math.round(
            flow.observationMs / flow.sampleIntervalMs
          )} Frames.`
        : `Alle ${(flow.observationIntervalMs || flow.sampleIntervalMs) / 1000} Sekunden startet eine Beobachtung mit ${(
            1000 / flow.sampleIntervalMs
          ).toFixed(0)} FPS bei ${flow.resolution}; die letzten ${
            flow.rollingBufferMs / 1000
          } Sekunden bleiben im Ringpuffer.`,
    },
    {
      stage: "YOLO",
      title: "3. Lokales YOLO",
      text: medication
        ? `Die Kamera erfasst ${Math.round(1_000 / flow.sampleIntervalMs)} FPS; YOLO verarbeitet für bessere Performance nur jeden ${flow.yoloFrameStride}. Frame (${Math.round(1_000 / flow.sampleIntervalMs / flow.yoloFrameStride)} FPS) in begrenzten ${flow.yoloBatchSize}er-Batches. Die lokale Relevanz kombiniert Handnähe zu Kopf/Mund (70 %) mit einem zeitlichen Score (30 %).`
        : `Bewertet Körperlage und Pose. Ab ${Math.round(
            flow.candidateThreshold * 100
          )} % und zwei Treffern in Folge wird eskaliert.`,
    },
    {
      stage: "Evidenz",
      title: "4. Evidenz auswählen",
      text: `${flow.evidence.minFrames}–${flow.evidence.maxFrames} Frames werden nach Relevanz (50 %), Bildqualität (25 %), visueller Vielfalt (15 %) und zeitlichem Abstand (10 %) gewählt. Fordert DeepAI mehr Bilder an, folgen höchstens zwei Eskalationen: Pass 2 mit bis zu ${MAX_DEEPAI_SECOND_PASS_FRAMES} und Pass 3 mit bis zu ${MAX_DEEPAI_THIRD_PASS_FRAMES} Frames.${medication ? " Dabei werden bevorzugt die aufbewahrten Zwischenframes zwischen den YOLO-Abtastungen verwendet; ihre Personenbox wird aus benachbarten YOLO-Frames interpoliert." : ""}`,
    },
    {
      stage: "Verifikation",
      title: yoloOnlyFall ? "5. Lokal abschließen" : "5. AI verifizieren",
      text: yoloOnlyFall
        ? "DeepAI ist für diesen Sturz-Flow deaktiviert. Die lokale YOLO-Pose entscheidet, es werden keine AI-Tokens verwendet und keine DeepAI-Kosten ausgelöst."
        : "Nur die ausgewählten Personen-Crops gehen an den serverseitigen Vision-Verifier; Tokenverbrauch und Kostenschätzung kommen aus der API-Antwort.",
    },
    {
      stage: "API",
      title: "6. Speichern",
      text: "Status, Konfidenzen, Erklärungen, Debugdaten, Kosten und die für die Verifikation verwendeten Evidenzbilder werden über die API gespeichert.",
    },
  ];
}

function stageIndex(stage: string): number | null {
  const indexes: Record<string, number> = {
    Trigger: 0,
    Flow: 0,
    Scheduler: 0,
    Kamera: 1,
    Aufnahme: 1,
    YOLO: 2,
    Evidenz: 3,
    Verifikation: 4,
    Ergebnis: 4,
    API: 5,
  };
  return indexes[stage] ?? null;
}

function flowStates(input: {
  entries: DetectionLogEntry[];
  run: DetectionRun | null;
  scanning: boolean;
}): FlowStepState[] {
  const states: FlowStepState[] = Array.from({ length: 6 }, () => "pending");
  if (!input.run) return states;

  let currentIndex = 0;
  let completed = false;
  let problemIndex: number | null = null;
  let problemState: "warning" | "error" = "warning";
  const runStartedAt = Date.parse(input.run.startedAt) - 1_000;
  for (const entry of input.entries) {
    if (Date.parse(entry.timestamp) < runStartedAt) continue;
    const index = stageIndex(entry.stage);
    if (index === null) continue;
    currentIndex = Math.max(currentIndex, index);
    if (entry.stage === "API" && entry.level === "success") completed = true;
    if (entry.level === "success" && problemIndex === index) {
      problemIndex = null;
    }
    if (
      entry.level === "error" ||
      (entry.stage === "API" && entry.level === "warning")
    ) {
      problemIndex = index;
      problemState = entry.level === "error" ? "error" : "warning";
    }
  }
  if (input.scanning) currentIndex = 1;

  for (let index = 0; index < states.length; index += 1) {
    if (completed || index < currentIndex) states[index] = "complete";
    else if (index === currentIndex) states[index] = "active";
  }
  if (problemIndex !== null) states[problemIndex] = problemState;
  return states;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
}

const flowStateLabels: Record<FlowStepState, string> = {
  pending: "Ausstehend",
  active: "Aktiv",
  complete: "Erledigt",
  warning: "Übersprungen",
  error: "Fehler",
};

const conclusionStatusLabels: Record<DetectionEventStatus, string> = {
  confirmed: "Bestätigt",
  probable: "Wahrscheinlich",
  uncertain: "Unsicher",
  not_detected: "Nicht erkannt",
  failed: "Fehlgeschlagen",
};

export default function DetectionLiveLog({
  open,
  entries,
  flow,
  run,
  scanning,
  processing,
  capturedFrames,
  frame,
  evidenceFrames,
  result,
  naturalWidth,
  naturalHeight,
  onClear,
  onClose,
}: Props) {
  if (!open) return null;

  const newestFirst = [...entries].reverse();
  const targetFrames = flow.observationMs
    ? Math.round(flow.observationMs / flow.sampleIntervalMs)
    : null;
  const steps = pipelineSteps(flow, run?.trigger);
  const stepStates = flowStates({ entries, run, scanning });
  const confidence = normalizedProbability(result?.probability);
  const conclusionStatus = result
    ? statusForVerification(flow.verifier, result)
    : null;
  const conclusion = conclusionStatus
    ? conclusionStatus === "confirmed"
      ? flow.verifier === "fall"
        ? "Sturz bestätigt"
        : "Medikamenteneinnahme bestätigt"
      : conclusionStatus === "probable"
      ? flow.verifier === "fall"
        ? "Sturz wahrscheinlich"
        : "Medikamenteneinnahme wahrscheinlich"
      : conclusionStatus === "uncertain"
      ? "Ergebnis unsicher"
      : flow.verifier === "fall"
      ? "Kein Sturz erkannt"
      : "Keine Einnahme erkannt"
    : null;
  const answer = typeof result?.answer === "string" ? result.answer : "";
  const reason = typeof result?.reason === "string" ? result.reason : "";
  const evidence = stringList(result?.evidence);
  const alternatives = stringList(result?.alternatives);
  const aiUsage =
    result?.aiUsage && typeof result.aiUsage === "object"
      ? (result.aiUsage as {
          model?: string;
          totalTokens?: number;
          cost?: { totalUsd?: number };
        })
      : null;

  return (
    <div className={styles.detectionSidebarBackdrop} onMouseDown={onClose}>
      <aside
        className={styles.detectionSidebar}
        role="dialog"
        aria-modal="true"
        aria-label="Live-Erkennungsdiagnose"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className={styles.detectionSidebarHeader}>
          <div>
            <span className={styles.detectionSidebarEyebrow}>
              Live-Diagnose · Taste C
            </span>
            <h2>{flow.label}</h2>
            <small>
              {run ? `Run ${run.id}` : "Noch kein aktiver Detection-Run"}
            </small>
          </div>
          <DeviceShortcuts back={onClose} />
          <Button onClick={onClose} icon={<AppIcon icon={IconX} />}>
            Schließen
          </Button>
        </header>

        <div className={styles.detectionSidebarContent}>
          <section className={styles.detectionSidebarSection}>
            <div className={styles.detectionSidebarSectionTitle}>
              <h3>Aktueller Zustand</h3>
              <span
                className={`${styles.detectionRunStatus} ${
                  scanning || processing ? styles.detectionRunStatusActive : ""
                }`}
              >
                {scanning
                  ? "Aufnahme läuft"
                  : processing
                  ? "Verarbeitung"
                  : run
                  ? "Abgeschlossen"
                  : "Bereit"}
              </span>
            </div>
            <dl className={styles.detectionConfigGrid}>
              <div>
                <dt>Trigger</dt>
                <dd>{run?.trigger || flow.triggerMode}</dd>
              </div>
              <div>
                <dt>Beobachtung</dt>
                <dd>{durationLabel(flow.observationMs)}</dd>
              </div>
              <div>
                <dt>Abtastrate</dt>
                <dd>
                  {flow.sampleIntervalMs / 1000} s / Frame
                  {flow.sampleIntervalMs <= 1000
                    ? ` (${1000 / flow.sampleIntervalMs} FPS)`
                    : ""}
                </dd>
              </div>
              <div>
                <dt>Frames</dt>
                <dd>
                  {capturedFrames}
                  {targetFrames ? ` / ${targetFrames}` : " im Puffer"}
                </dd>
              </div>
              <div>
                <dt>Evidenz</dt>
                <dd>
                  {flow.evidence.minFrames}–{flow.evidence.maxFrames} Bilder
                  <br />bis 12 bei AI-Nachforderung
                </dd>
              </div>
              <div>
                <dt>Verifier</dt>
                <dd>{flow.verifier}</dd>
              </div>
              <div>
                <dt>YOLO-Batch</dt>
                <dd>{flow.yoloBatchSize} Frames</dd>
              </div>
              <div>
                <dt>Ressourcen</dt>
                <dd>
                  Priorität {flow.resources.priority} · {flow.resources.mode}
                </dd>
              </div>
            </dl>
          </section>

          <section className={styles.detectionSidebarSection}>
            <div className={styles.detectionSidebarSectionTitle}>
              <div>
                <h3>YOLO-Frames für DeepAI</h3>
                <small>
                  {evidenceFrames.length} tatsächlich übergebene
                  {evidenceFrames.length === 1 ? "r Frame" : " Frames"} über
                  alle DeepAI-Pässe
                </small>
              </div>
            </div>
            {evidenceFrames.length ? (
              <div className={styles.detectionEvidenceFrameGrid}>
                {evidenceFrames.map((evidenceFrame) => (
                  <figure
                    key={`${evidenceFrame.frameIndex}-${evidenceFrame.capturedAt}`}
                    className={styles.detectionEvidenceFrame}
                  >
                    <div className={styles.detectionEvidencePayload}>
                      <span>Exakt an DeepAI gesendet</span>
                      <img
                        src={evidenceFrame.deepAiImage || evidenceFrame.image}
                        alt={`${evidenceFrame.label}: DeepAI-Bild`}
                      />
                    </div>
                    <div className={styles.detectionEvidenceSource}>
                      <span>YOLO-Quelle mit Overlay</span>
                      <img src={evidenceFrame.image} alt={evidenceFrame.label} />
                      <DetectionOverlay
                        detections={evidenceFrame.detections}
                        anonymize={false}
                        naturalWidthScale={naturalWidth}
                        naturalHeightScale={naturalHeight}
                      />
                    </div>
                    <figcaption>
                      <strong>Frame #{evidenceFrame.frameIndex + 1}</strong>
                      <span>{timestampLabel(evidenceFrame.capturedAt)}</span>
                    </figcaption>
                    {evidenceFrame.details ? (
                      <dl className={styles.detectionEvidenceFrameDetails}>
                        {Object.entries(evidenceFrame.details).map(
                          ([key, value]) => (
                            <div key={key}>
                              <dt>{key}</dt>
                              <dd>{String(value ?? "–")}</dd>
                            </div>
                          )
                        )}
                      </dl>
                    ) : null}
                  </figure>
                ))}
              </div>
            ) : (
              <p className={styles.detectionDiagnosticHint}>
                Noch keine YOLO-Frames wurden als Personen-Crops für DeepAI
                ausgewählt.
              </p>
            )}
          </section>

          <section className={styles.detectionSidebarSection}>
            <div className={styles.detectionSidebarSectionTitle}>
              <h3>Schlussfolgerung</h3>
              {conclusion ? (
                <span
                  className={`${styles.detectionConclusionBadge} ${
                    conclusionStatus === "confirmed"
                      ? styles.detectionConclusionBadgePositive
                      : ""
                  }`}
                >
                  {conclusion}
                </span>
              ) : null}
            </div>
            {result ? (
              <div className={styles.detectionConclusion}>
                {answer ? <strong>{answer}</strong> : null}
                {reason ? <p>{reason}</p> : null}
                <dl className={styles.detectionConclusionMetrics}>
                  <div>
                    <dt>Erkennungswahrscheinlichkeit</dt>
                    <dd>
                      {confidence === null
                        ? "–"
                        : `${Math.round(confidence * 100)} %`}
                    </dd>
                  </div>
                  <div>
                    <dt>Entscheidung</dt>
                    <dd>
                      {conclusionStatus
                        ? conclusionStatusLabels[conclusionStatus]
                        : "–"}
                    </dd>
                  </div>
                  <div>
                    <dt>Mehr Bilder</dt>
                    <dd>
                      {result.needsMoreImages === true ? "Benötigt" : "Nein"}
                    </dd>
                  </div>
                  <div>
                    <dt>Modell</dt>
                    <dd>{aiUsage?.model || "–"}</dd>
                  </div>
                  <div>
                    <dt>Tokens</dt>
                    <dd>
                      {aiUsage?.totalTokens?.toLocaleString("de-DE") || "–"}
                    </dd>
                  </div>
                  <div>
                    <dt>Kosten</dt>
                    <dd>
                      {typeof aiUsage?.cost?.totalUsd === "number"
                        ? `${aiUsage.cost.totalUsd.toFixed(6)} USD`
                        : "–"}
                    </dd>
                  </div>
                </dl>
                {evidence.length ? (
                  <div className={styles.detectionConclusionList}>
                    <h4>Begründende Beobachtungen</h4>
                    <ul>
                      {evidence.map((item, index) => (
                        <li key={`${index}-${item}`}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {alternatives.length ? (
                  <div className={styles.detectionConclusionList}>
                    <h4>Mögliche Alternativen</h4>
                    <ul>
                      {alternatives.map((item, index) => (
                        <li key={`${index}-${item}`}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className={styles.detectionDiagnosticHint}>
                Die Schlussfolgerung erscheint nach der serverseitigen
                Verifikation. Bis dahin zeigt der Flow, welche Entscheidung
                gerade vorbereitet wird.
              </p>
            )}
          </section>

          <section className={styles.detectionSidebarSection}>
            <div className={styles.detectionSidebarSectionTitle}>
              <h3>Relevantestes Bild</h3>
              {frame ? <small>Frame #{frame.frameIndex + 1}</small> : null}
            </div>
            {frame ? (
              <>
                <figure className={styles.detectionDiagnosticFrame}>
                  <img src={frame.image} alt={frame.label} />
                  <DetectionOverlay
                    detections={frame.detections}
                    anonymize={false}
                    naturalWidthScale={naturalWidth}
                    naturalHeightScale={naturalHeight}
                  />
                  <figcaption>
                    <strong>{frame.label}</strong>
                    <span>{timestampLabel(frame.capturedAt)}</span>
                  </figcaption>
                </figure>
                {frame.detections.length === 0 ? (
                  <p className={styles.detectionDiagnosticHint}>
                    Das aktuelle Aufnahmebild wird angezeigt. Boxen, Skelett und
                    Keypoints erscheinen nach der lokalen YOLO-Analyse.
                  </p>
                ) : null}
                {frame.details ? (
                  <dl className={styles.detectionFrameDetails}>
                    {Object.entries(frame.details).map(([key, value]) => (
                      <div key={key}>
                        <dt>{key}</dt>
                        <dd>{String(value ?? "–")}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
              </>
            ) : (
              <p className={styles.detectionDiagnosticHint}>
                Noch kein Frame aufgenommen. Starte einen Testlauf, um
                das aktuelle YOLO-Bild zu sehen.
              </p>
            )}
          </section>

          <section className={styles.detectionSidebarSection}>
            <h3>Live-Flow</h3>
            <ol className={styles.detectionPipelineSteps}>
              {steps.map((step, index) => (
                <li
                  key={step.title}
                  className={
                    styles[`detectionPipelineStep_${stepStates[index]}`]
                  }
                >
                  <span className={styles.detectionPipelineMarker}>
                    {index + 1}
                  </span>
                  <div>
                    <strong>{step.title.replace(/^\d+\.\s*/, "")}</strong>
                    <span>{step.text}</span>
                  </div>
                  <em>{flowStateLabels[stepStates[index]]}</em>
                </li>
              ))}
            </ol>
          </section>

          <section className={styles.detectionSidebarSection}>
            <div className={styles.detectionSidebarSectionTitle}>
              <div>
                <h3>Live-Protokoll</h3>
                <small>{entries.length} Einträge · neueste zuerst</small>
              </div>
              <Button
                onClick={onClear}
                disabled={entries.length === 0}
                icon={<AppIcon icon={IconTrash} />}
              >
                Leeren
              </Button>
            </div>

            <div className={styles.detectionLiveLogEntries} aria-live="polite">
              {newestFirst.length === 0 ? (
                <p className={styles.detectionLiveLogEmpty}>
                  Drücke C, um die Pipeline live zu verfolgen.
                </p>
              ) : (
                newestFirst.map((entry) => (
                  <article
                    key={entry.id}
                    className={`${styles.detectionLiveLogEntry} ${
                      styles[`detectionLiveLogEntry_${entry.level}`]
                    }`}
                  >
                    <div className={styles.detectionLiveLogLine}>
                      <time dateTime={entry.timestamp}>
                        {timestampLabel(entry.timestamp)}
                      </time>
                      <strong>{entry.stage}</strong>
                      <span>{entry.message}</span>
                    </div>
                    {entry.details && Object.keys(entry.details).length > 0 ? (
                      <pre>{JSON.stringify(entry.details, null, 2)}</pre>
                    ) : null}
                  </article>
                ))
              )}
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
}
