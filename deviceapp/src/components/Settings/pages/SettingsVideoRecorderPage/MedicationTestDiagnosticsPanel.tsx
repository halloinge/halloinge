import {
  Anchor,
  Button,
  Disclosure,
  DisclosureTrigger,
  NativeSelect,
} from "@/components/DeviceUI";
import { DetectionOverlay } from "@/components/AiScanner/VideoScanner/MediaDebugPanels";
import type {
  MedicationTestDiagnosticFrame,
  MedicationTestDiagnostics,
  MedicationTestDiagnosticsSummary,
} from "@/lib/testRecordingTypes";
import styles from "./page.module.scss";

type DiagnosticFrameFilter = "relevant" | "errors" | "all";

type Props = {
  summary: MedicationTestDiagnosticsSummary;
  diagnostics: MedicationTestDiagnostics | null;
  loading: boolean;
  error: string;
  filter: DiagnosticFrameFilter;
  onFilterChange: (filter: DiagnosticFrameFilter) => void;
  onLoad: () => void;
  onDownload: () => void;
};

function numberValue(value: unknown, fallback = 0) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function detections(frame: MedicationTestDiagnosticFrame) {
  return Array.isArray(frame.yolo?.detections) ? frame.yolo.detections : [];
}

function hasError(frame: MedicationTestDiagnosticFrame) {
  return typeof frame.yolo?.error === "string" && Boolean(frame.yolo.error);
}

function visibleFrame(
  frame: MedicationTestDiagnosticFrame,
  filter: DiagnosticFrameFilter
) {
  if (filter === "all") return true;
  if (filter === "errors") return hasError(frame);
  return (
    frame.selectedForEvidence ||
    hasError(frame) ||
    (frame.score?.score ?? 0) > 0
  );
}

function percent(value: number) {
  return `${Math.round(value)} %`;
}

export default function MedicationTestDiagnosticsPanel({
  summary,
  diagnostics,
  loading,
  error,
  filter,
  onFilterChange,
  onLoad,
  onDownload,
}: Props) {
  const frames = diagnostics?.frames.filter((frame) =>
    visibleFrame(frame, filter)
  );
  const problemLogs = diagnostics?.logs.filter(
    (entry) => entry.level === "warning" || entry.level === "error"
  );
  const naturalWidth = numberValue(diagnostics?.algorithm.sourceWidth, 1280);
  const naturalHeight = numberValue(diagnostics?.algorithm.sourceHeight, 720);

  return (
    <section className={styles.diagnosticsPanel}>
      <div className={styles.diagnosticsHeader}>
        <div>
          <strong>Gespeicherte Erkennungsdiagnostik</strong>
          <span>
            {summary.storedFrames} YOLO-Frames · {summary.personDetectedFrames}{" "}
            mit Person · {summary.poseCandidateFrames} mit Hand-/Kopf-Pose
          </span>
        </div>
        <div className={styles.diagnosticsActions}>
          <Button kind="secondary" type="button" onClick={onLoad} disabled={loading}>
            {loading
              ? "Diagnose wird geladen …"
              : diagnostics
              ? "Diagnose neu laden"
              : "Diagnose analysieren"}
          </Button>
          <Button kind="secondary" type="button" onClick={onDownload}>
            JSON herunterladen
          </Button>
        </div>
      </div>

      <dl className={styles.diagnosticSummaryGrid}>
        <div>
          <dt>YOLO-Batches</dt>
          <dd>{summary.yoloBatches}</dd>
        </div>
        <div>
          <dt>Fehlgeschlagen</dt>
          <dd>{summary.failedYoloBatches}</dd>
        </div>
        <div>
          <dt>Max. lokaler Score</dt>
          <dd>
            {summary.maxLocalScore === null
              ? "–"
              : `${summary.maxLocalScore.toFixed(1)} / 100`}
          </dd>
        </div>
        <div>
          <dt>Bestes Frame</dt>
          <dd>
            {summary.maxLocalScoreFrameIndex === null
              ? "–"
              : `#${summary.maxLocalScoreFrameIndex + 1}`}
          </dd>
        </div>
      </dl>

      {error ? <p className={styles.diagnosticsError}>{error}</p> : null}

      {diagnostics ? (
        <>
          <Disclosure className={styles.diagnosticSection}>
            <DisclosureTrigger>Algorithmusparameter</DisclosureTrigger>
            <dl className={styles.diagnosticKeyValues}>
              {Object.entries(diagnostics.algorithm).map(([key, value]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{String(value ?? "–")}</dd>
                </div>
              ))}
            </dl>
          </Disclosure>

          <Disclosure className={styles.diagnosticSection}>
            <DisclosureTrigger>
              Fehler und Warnungen ({problemLogs?.length ?? 0})
            </DisclosureTrigger>
            {problemLogs?.length ? (
              <ol className={styles.diagnosticLogs}>
                {problemLogs.map((entry, index) => (
                  <li key={`${entry.timestamp}-${index}`}>
                    <div>
                      <strong>{entry.stage}</strong>
                      <time dateTime={entry.timestamp}>
                        {new Date(entry.timestamp).toLocaleTimeString("de-DE")}
                      </time>
                    </div>
                    <p>{entry.message}</p>
                    {entry.details ? (
                      <pre>{JSON.stringify(entry.details, null, 2)}</pre>
                    ) : null}
                  </li>
                ))}
              </ol>
            ) : (
              <p className={styles.diagnosticEmpty}>Keine Warnungen.</p>
            )}
          </Disclosure>

          <Disclosure className={styles.diagnosticSection}>
            <DisclosureTrigger>Vollständiges Laufprotokoll ({diagnostics.logs.length})</DisclosureTrigger>
            <ol className={styles.diagnosticLogs}>
              {diagnostics.logs.map((entry, index) => (
                <li key={`${entry.timestamp}-${index}`}>
                  <div>
                    <strong>
                      {entry.stage} · {entry.level}
                    </strong>
                    <time dateTime={entry.timestamp}>
                      {new Date(entry.timestamp).toLocaleTimeString("de-DE")}
                    </time>
                  </div>
                  <p>{entry.message}</p>
                  {entry.details ? (
                    <pre>{JSON.stringify(entry.details, null, 2)}</pre>
                  ) : null}
                </li>
              ))}
            </ol>
          </Disclosure>

          <div className={styles.diagnosticFramesHeader}>
            <div>
              <strong>YOLO-Frames</strong>
              <span>
                {frames?.length ?? 0} von {diagnostics.frames.length} sichtbar
              </span>
            </div>
            <label>
              <span>Filter</span>
              <NativeSelect
                value={filter}
                onChange={(event) =>
                  onFilterChange(event.currentTarget.value as DiagnosticFrameFilter)
                }
              >
                <option value="relevant">Relevant / Score / Fehler</option>
                <option value="errors">Nur Fehler</option>
                <option value="all">Alle YOLO-Frames</option>
              </NativeSelect>
            </label>
          </div>

          {frames?.length ? (
            <div className={styles.diagnosticFrameGrid}>
              {frames.map((frame) => {
                const frameDetections = detections(frame);
                return (
                  <article
                    key={frame.frameIndex}
                    className={`${styles.diagnosticFrameCard} ${
                      hasError(frame) ? styles.diagnosticFrameCardError : ""
                    }`}
                  >
                    <Anchor
                      className={styles.diagnosticFrameImage}
                      href={frame.imageUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <img
                        src={frame.imageUrl}
                        alt={`YOLO-Diagnoseframe ${frame.frameIndex + 1}`}
                        loading="lazy"
                      />
                      <DetectionOverlay
                        detections={frameDetections}
                        anonymize={false}
                        naturalWidthScale={naturalWidth}
                        naturalHeightScale={naturalHeight}
                      />
                    </Anchor>
                    <div className={styles.diagnosticFrameBody}>
                      <div className={styles.diagnosticFrameTitle}>
                        <strong>Frame #{frame.frameIndex + 1}</strong>
                        <span>{(frame.offsetMs / 1000).toFixed(2)} s</span>
                      </div>
                      <dl className={styles.diagnosticFrameMetrics}>
                        <div>
                          <dt>Lokal</dt>
                          <dd>{percent(frame.score?.score ?? 0)}</dd>
                        </div>
                        <div>
                          <dt>Räumlich</dt>
                          <dd>{percent(frame.score?.spatialScore ?? 0)}</dd>
                        </div>
                        <div>
                          <dt>Zeitlich</dt>
                          <dd>{percent(frame.score?.temporalScore ?? 0)}</dd>
                        </div>
                        <div>
                          <dt>Phase</dt>
                          <dd>{frame.score?.temporalPhase ?? "–"}</dd>
                        </div>
                        <div>
                          <dt>Verfolgte Hand</dt>
                          <dd>
                            {frame.score?.activeHand === "left"
                              ? "Links"
                              : frame.score?.activeHand === "right"
                                ? "Rechts"
                                : "–"}
                          </dd>
                        </div>
                        <div>
                          <dt>Handkontinuität</dt>
                          <dd>
                            {percent(frame.score?.sameHandContinuity ?? 0)}
                          </dd>
                        </div>
                        <div>
                          <dt>Ereignisframes</dt>
                          <dd>
                            {[
                              frame.score?.approachFrameIndex,
                              frame.score?.contactFrameIndex,
                              frame.score?.retreatFrameIndex,
                            ]
                              .map((index) =>
                                typeof index === "number" ? `#${index + 1}` : "–"
                              )
                              .join(" → ")}
                          </dd>
                        </div>
                        <div>
                          <dt>Detections</dt>
                          <dd>{frameDetections.length}</dd>
                        </div>
                        <div>
                          <dt>Hand–Mundziel</dt>
                          <dd>
                            {frame.score?.handDistance === null ||
                            frame.score?.handDistance === undefined
                              ? "–"
                              : `${frame.score.handDistance.toFixed(1)} px`}
                          </dd>
                        </div>
                        <div>
                          <dt>Pose-Schema</dt>
                          <dd>
                            {frame.score?.keypointSchema === "coco17"
                              ? "COCO-17 (Handgelenk)"
                              : frame.score?.keypointSchema === "wholebody59"
                                ? "Whole-body (Handpunkte)"
                                : frame.score?.keypointSchema || "–"}
                          </dd>
                        </div>
                      </dl>
                      {frame.selectedForEvidence ? (
                        <strong className={styles.diagnosticEvidenceBadge}>
                          Für DeepAI ausgewählt
                        </strong>
                      ) : null}
                      {frame.evidence.length ? (
                        <ul className={styles.diagnosticEvidenceList}>
                          {frame.evidence.map((entry, index) => (
                            <li key={`${entry.label}-${index}`}>{entry.label}</li>
                          ))}
                        </ul>
                      ) : null}
                      {hasError(frame) ? (
                        <p className={styles.diagnosticsError}>
                          {String(frame.yolo?.error)}
                        </p>
                      ) : null}
                      <Disclosure className={styles.diagnosticRawData}>
                        <DisclosureTrigger>YOLO-Rohdaten und Score</DisclosureTrigger>
                        <pre>
                          {JSON.stringify(
                            { yolo: frame.yolo, score: frame.score },
                            null,
                            2
                          )}
                        </pre>
                      </Disclosure>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <p className={styles.diagnosticEmpty}>
              Für diesen Filter wurden keine Frames gefunden.
            </p>
          )}
        </>
      ) : (
        <p className={styles.diagnosticEmpty}>
          Diagnosedaten werden erst auf Wunsch geladen, damit die Bibliothek
          schnell bleibt.
        </p>
      )}
    </section>
  );
}
