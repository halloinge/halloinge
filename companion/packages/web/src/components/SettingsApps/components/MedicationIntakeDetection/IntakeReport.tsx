import {
  Accordion,
  AccordionItem,
  Actions,
  Button,
  Disclosure,
  DisclosureTrigger,
  Empty,
  Hint,
  InlineLoading,
  LoadError,
  Pagination,
  Pressable,
  Select,
  SelectItem,
  Tab,
  Table,
  Tabs,
  Tooltip,
} from "ui";
import { AppIcon } from "ui/AppIcon";
import { IconInfoCircle } from "@tabler/icons-react";
import IntakePreviewGallery from "./IntakePreviewGallery";
import React, { useId, useState } from "react";
import { appsApi } from "ducks/appsApi";
import {
  dateLabel,
  downloadReport,
  intakeProblems,
  cameraIntakeStatus,
  feedbackIntakeStatus,
  pipelineTimings,
  metric,
  transcriptText,
  type IntakeDiagnostics,
  type IntakeRecord,
} from "./intakeReportModel";
import styles from "./intakeTests.module.scss";

function ReportHint({ label, children }: { label: string; children: string }) {
  return (
    <Tooltip content={children}>
      <Pressable type="button" className={styles.reportHint} aria-label={label}>
        <AppIcon icon={IconInfoCircle} />
      </Pressable>
    </Tooltip>
  );
}

export function IntakeReportContent({
  entry,
  diagnostics,
  patientId,
  loading = false,
  error = false,
  onRetry,
}: {
  entry: IntakeRecord;
  diagnostics?: IntakeDiagnostics | null;
  patientId?: string;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
}) {
  const [section, setSection] = useState("recognition");
  const [framePage, setFramePage] = useState(0);
  const [filter, setFilter] = useState("all");
  const id = useId();
  const timings = pipelineTimings(diagnostics);
  const result = diagnostics?.result;
  const analysis = entry.analysis;
  const transcript = entry.feedback?.transcript || [];
  const frames = (diagnostics?.frames || []).filter((frame) =>
    filter === "evidence"
      ? frame.selectedForEvidence
      : filter === "errors"
      ? frame.error
      : true
  );
  const framePageSize = 25;
  const framePageCount = Math.max(1, Math.ceil(frames.length / framePageSize));
  const currentFramePage = Math.min(framePage, framePageCount - 1);
  const scores = (diagnostics?.frames || []).flatMap((frame) =>
    typeof frame.score?.score === "number" ? [frame.score.score] : []
  );
  const tabs = [
    { id: "recognition", label: "Erkennungsergebnisse" },
    { id: "details", label: "Details" },
    { id: "previews", label: "Skelettbilder" },
    { id: "conversation", label: `Gespräch (${transcript.length})` },
    { id: "log", label: "Laufprotokoll" },
  ];
  const detailState = loading ? (
    <InlineLoading description="Erkennungsdetails werden geladen …" />
  ) : error ? (
    <LoadError title="Erkennungsdetails konnten nicht geladen werden." onReload={onRetry} />
  ) : !diagnostics ? (
    <Empty compact>
      {entry.hasDiagnostics
        ? "Für diesen Lauf sind keine Diagnosedaten verfügbar."
        : analysis || entry.problem
        ? "Für diesen Lauf wurden keine detaillierten Erkennungsdaten gespeichert. Neue Kameratests speichern die Bildbewertungen und das Laufprotokoll automatisch."
        : "Die Erkennungsdetails erscheinen nach der Kameraauswertung."}
    </Empty>
  ) : null;
  return (
    <div className={styles.report}>
      <Tabs className={styles.tabs} aria-label="Auswertung" selected={section}>
        {tabs.map((item, index) => (
          <Tab
            key={item.id}
            label={item.label}
            selected={section === item.id}
            onClick={() => setSection(item.id)}
            renderAnchor={() => (
              <Pressable
                type="button"
                role="tab"
                id={`${id}-${item.id}`}
                aria-controls={`${id}-panel`}
                aria-selected={section === item.id}
                tabIndex={section === item.id ? 0 : -1}
              >
                {item.label}
              </Pressable>
            )}
            onKeyDown={(event) => {
              const next =
                event.key === "ArrowRight"
                  ? (index + 1) % tabs.length
                  : event.key === "ArrowLeft"
                  ? (index + tabs.length - 1) % tabs.length
                  : event.key === "Home"
                  ? 0
                  : event.key === "End"
                  ? tabs.length - 1
                  : null;
              if (next === null) return;
              event.preventDefault();
              setSection(tabs[next].id);
              document.getElementById(`${id}-${tabs[next].id}`)?.focus();
            }}
          />
        ))}
      </Tabs>
      <div
        className={styles.reportBody}
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-${section}`}
        tabIndex={0}
      >
        {section === "previews" && (
          patientId ? <IntakePreviewGallery patientId={patientId} entry={entry}
            requested={diagnostics?.algorithm.generatePreviews === true} /> :
            <Empty compact>Skelettbilder sind in der Patientenansicht verfügbar.</Empty>
        )}
        {section === "recognition" && (
          <>
            <div className={styles.resultSummary}>
              <strong>
                {cameraIntakeStatus(entry).label}
              </strong>
              {entry.problem && <p>{intakeProblems[entry.problem] || entry.problem}</p>}
              {analysis?.reason && <p>{analysis.reason}</p>}
              {entry.feedback && <>
                <strong>{feedbackIntakeStatus(entry)?.label}</strong>
                <ReportHint label="Zur Gesprächsrückmeldung">
                  Gesprächsrückmeldung und Kameraergebnis werden getrennt dokumentiert.
                </ReportHint>
                {entry.feedback.conclusion && <p>{entry.feedback.conclusion}</p>}
              </>}
              {entry.isTest && (
                <small>Testdaten · kein regulärer Einnahmenachweis</small>
              )}
            </div>
            <dl className={styles.metrics}>
              <div>
                <dt>KI-Wahrscheinlichkeit</dt>
                <dd>{metric(analysis?.probability, " %")}</dd>
              </div>
              <div>
                <dt>Aufgenommene Bilder</dt>
                <dd>
                  {metric(analysis?.frameCount ?? entry.progress?.frameCount)}
                </dd>
              </div>
              <div>
                <dt>Auswertungsdauer</dt>
                <dd>
                  {metric(
                    diagnostics
                      ? diagnostics.processingDurationMs / 1000
                      : null,
                    " s"
                  )}
                </dd>
              </div>
            </dl>
            {detailState}
            {diagnostics && (
              <>
                <h4>KI-Verifikation</h4>
                <dl className={styles.verification}>
                  {Object.entries({
                    organizerRecognized: "Medikamentenbox erkannt",
                    extractionObserved: "Entnahme beobachtet",
                    mouthContactObserved: "Mundkontakt beobachtet",
                    discardObserved: "Wegwerfen beobachtet",
                    stationaryFaceTouch: "Statische Gesichtsberührung",
                    needsMoreImages: "Weitere Bilder benötigt",
                  }).map(([key, label]) => (
                    <div key={key}>
                      <dt>{label}</dt>
                      <dd>
                        {result?.[key] === true
                          ? "Ja"
                          : result?.[key] === false
                          ? "Nein"
                          : "Nicht bewertet"}
                      </dd>
                    </div>
                  ))}
                  <div>
                    <dt>Kontinuität derselben Hand</dt>
                    <dd>{metric(result?.sameHandContinuity, " %")}</dd>
                  </div>
                </dl>
                {Object.entries({
                  evidence: "Hinweise für die Erkennung",
                  alternatives: "Alternative Erklärungen",
                  contradictoryEvidence: "Widersprüchliche Hinweise",
                }).map(([key, label]) => (
                  <section key={key} className={styles.findings}>
                    <h4>{label}</h4>
                    {Array.isArray(result?.[key]) && result[key].length ? (
                      <ul>
                        {(result[key] as string[]).map((text, index) => (
                          <li key={index}>{text}</li>
                        ))}
                      </ul>
                    ) : (
                      <Hint>Keine Angaben.</Hint>
                    )}
                  </section>
                ))}
              </>
            )}
          </>
        )}
        {section === "details" && (
          <>
            {detailState}
            {diagnostics && (
              <>
                <h4>
                  Laufzeiten der Auswertung
                  <ReportHint label="Wie werden die Laufzeiten gemessen?">
                    Die Aufrufzeit umfasst Übertragung und Serververarbeitung. Modellzeiten sind darin enthalten. Die Providerzeit umfasst auch Wartezeit und Wiederholungen. Fehlende Messwerte bleiben offen.
                  </ReportHint>
                </h4>
                {timings.length ? (
                  <>
                    <dl className={styles.verification}>
                      {["YOLO", "Bildaufbereitung", "DeepAI"].map((stage) => {
                        const entries = timings.filter(
                          (log) => log.details?.timingStage === stage
                        );
                        return (
                          <div key={stage}>
                            <dt>
                              {stage} gesamt ({entries.length} Aufrufe)
                            </dt>
                            <dd>
                              {entries.length
                                ? metric(
                                    entries.reduce(
                                      (sum, log) =>
                                        sum + Number(log.details?.durationMs),
                                      0
                                    ),
                                    " ms"
                                  )
                                : "Nicht ausgeführt"}
                            </dd>
                          </div>
                        );
                      })}
                    </dl>
                    <div className={styles.timingList}>
                      {timings.map((log, index) => (
                        <Disclosure key={log.id}>
                          <DisclosureTrigger>
                            {index + 1}. {String(log.details?.timingStage)}:{" "}
                            {metric(log.details?.durationMs, " ms")}
                            {log.details?.success === false
                              ? " – fehlgeschlagen"
                              : ""}
                          </DisclosureTrigger>
                          <dl className={styles.verification}>
                            {Object.entries({
                              frames: "Bilder",
                              serverMs: "Server gesamt",
                              upstreamMs: "YOLO-Service-Aufrufe gesamt",
                              decodeMs: "YOLO Bilddekodierung",
                              preprocessMs: "YOLO Vorverarbeitung",
                              inferenceMs: "YOLO Modellinferenz",
                              postprocessMs: "YOLO Nachverarbeitung",
                              providerMs: "DeepAI Provider-Aufruf",
                              measuredFrames: "Bilder mit YOLO-Messdaten",
                              failedFrames: "Fehlgeschlagene Bilder",
                            })
                              .filter(([key]) => log.details?.[key] !== undefined)
                              .map(([key, label]) => (
                                <div key={key}>
                                  <dt>{label}</dt>
                                  <dd>
                                    {metric(
                                      log.details?.[key],
                                      key.endsWith("Ms") ? " ms" : ""
                                    )}
                                  </dd>
                                </div>
                              ))}
                          </dl>
                        </Disclosure>
                      ))}
                    </div>
                  </>
                ) : (
                  <p>
                    Für diesen Bericht sind keine einzelnen Laufzeitmessungen
                    vorhanden.
                  </p>
                )}
                <h4>Technische Kennzahlen</h4>
                <dl className={styles.metrics}>
                  <div>
                    <dt>
                      Höchster lokaler Score
                      <ReportHint label="Was bedeutet der lokale Score?">
                        Höchster Bewertungswert eines einzelnen Kamerabilds in diesem Lauf.
                      </ReportHint>
                    </dt>
                    <dd>
                      {metric(scores.length ? Math.max(...scores) : null, " / 100")}
                    </dd>
                  </div>
                  <div>
                    <dt>YOLO-Bilder</dt>
                    <dd>
                      {diagnostics.frames.filter((frame) => frame.detectionCount !== null).length}
                    </dd>
                  </div>
                  <div>
                    <dt>Ausgewählte Evidenzbilder</dt>
                    <dd>
                      {diagnostics.frames.filter((frame) => frame.selectedForEvidence).length}
                    </dd>
                  </div>
                </dl>
                <dl className={styles.verification}>
                  <div>
                    <dt>Verifikationsdurchläufe</dt>
                    <dd>{metric(result?.deepAiVerificationAttempts)}</dd>
                  </div>
                  <div>
                    <dt>Tokenverbrauch</dt>
                    <dd>{metric(result?.totalTokens)}</dd>
                  </div>
                  <div>
                    <dt>Geschätzte API-Kosten</dt>
                    <dd>
                      {typeof result?.totalUsd === "number"
                        ? new Intl.NumberFormat("de-DE", {
                            style: "currency",
                            currency: "USD",
                            minimumFractionDigits: 4,
                            maximumFractionDigits: 6,
                          }).format(result.totalUsd)
                        : "–"}
                    </dd>
                  </div>
                </dl>
                <Accordion allowMultiple mountOnEnter>
                  <AccordionItem
                    header={`Bildbewertungen (${diagnostics.frames.length})`}
                    headingTag="h4"
                  >
                    <Actions className={styles.frameToolbar}>
                      <Select
                        id={`${id}-frame-filter`}
                        labelText="Bildfilter"
                        value={filter}
                        onChange={(event) => { setFilter(event.target.value); setFramePage(0); }}
                      >
                        <SelectItem value="all" text="Alle Bilder" />
                        <SelectItem
                          value="evidence"
                          text="Für die KI ausgewählt"
                        />
                        <SelectItem value="errors" text="Nur Fehler" />
                      </Select>
                      <span>
                        {frames.length} von {diagnostics.frames.length} Bildern
                      </span>
                    </Actions>
                    {frames.length ? (
                      <div
                        className={styles.tableScroll}
                        tabIndex={0}
                        role="region"
                        aria-label="Bildbewertungen"
                      >
                        <Table>
                          <caption>
                            YOLO-Erkennung und lokale Bewertung je Kamerabild
                          </caption>
                          <thead>
                            <tr>
                              <th>Bild</th>
                              <th>Objekte</th>
                              <th>Lokal</th>
                              <th>Räumlich</th>
                              <th>Zeitlich</th>
                              <th>Phase</th>
                              <th>Evidenz</th>
                            </tr>
                          </thead>
                          <tbody>
                            {frames.slice(currentFramePage * framePageSize, (currentFramePage + 1) * framePageSize).map((frame) => (
                              <tr key={frame.frameIndex}>
                                <th scope="row">#{frame.frameIndex + 1}</th>
                                <td>{metric(frame.detectionCount)}</td>
                                <td>{metric(frame.score?.score)}</td>
                                <td>{metric(frame.score?.spatialScore)}</td>
                                <td>{metric(frame.score?.temporalScore)}</td>
                                <td>
                                  {frame.error ||
                                    {
                                      approach: "Annäherung",
                                      interaction: "Kontakt",
                                      retreat: "Rückbewegung",
                                      context: "Kontext",
                                    }[String(frame.score?.temporalPhase)] ||
                                    "–"}
                                </td>
                                <td>
                                  {frame.selectedForEvidence
                                    ? "Ausgewählt"
                                    : "–"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </Table>
                      </div>
                    ) : (
                      <Empty compact>
                        Keine Bilder für diesen Filter.
                      </Empty>
                    )}
                    {framePageCount > 1 && <Pagination previousLabel="Vorherige Bewertungen" nextLabel="Weitere Bewertungen"
                        onPrevious={currentFramePage > 0 ? () => setFramePage(currentFramePage - 1) : undefined}
                        onNext={currentFramePage + 1 < framePageCount ? () => setFramePage(currentFramePage + 1) : undefined}>
                        Seite {currentFramePage + 1} von {framePageCount}
                      </Pagination>}
                  </AccordionItem>
                  <AccordionItem
                    header="Vollständige Erkennungsdaten und Parameter"
                    headingTag="h4"
                  >
                    <pre>{JSON.stringify(diagnostics, null, 2)}</pre>
                  </AccordionItem>
                </Accordion>
                <Button
                  kind="secondary"
                  type="button"
                  onClick={() =>
                    downloadReport(
                      `einnahme-${entry.key}.json`,
                      JSON.stringify({ ...entry, diagnostics }, null, 2),
                      "application/json"
                    )
                  }
                >
                  Auswertung herunterladen (JSON)
                </Button>
              </>
            )}
          </>
        )}
        {section === "conversation" && (
          <>
            <div className={styles.sectionHeading}>
              <div>
                <h4>Vollständiger Gesprächsverlauf</h4>
                <Hint>
                  {entry.feedback?.status === "completed"
                    ? "Gespräch abgeschlossen"
                    : entry.progress?.phase === "chat"
                    ? "Gespräch läuft · wird automatisch aktualisiert"
                    : entry.feedback
                    ? "Gespräch unterbrochen · bisheriger Verlauf"
                    : "Noch kein Sprachgespräch"}
                </Hint>
              </div>
              <Button
                kind="secondary"
                type="button"
                disabled={!transcript.length}
                onClick={() =>
                  downloadReport(
                    `gespraech-${entry.key}.txt`,
                    transcriptText(entry),
                    "text/plain;charset=utf-8"
                  )
                }
              >
                Gespräch herunterladen
              </Button>
            </div>
            {transcript.length ? (
              <ol className={styles.transcript}>
                {transcript.map((message, index) => (
                  <li
                    key={index}
                    className={
                      message.role === "user"
                        ? styles.patientMessage
                        : styles.assistantMessage
                    }
                  >
                    <div>
                      <strong>
                        {message.role === "user" ? "Patient:in" : "Assistent"}
                      </strong>
                      <span>Beitrag {index + 1}</span>
                    </div>
                    <p>{message.text}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <Empty compact>
                Für diesen Lauf wurden noch keine Gesprächsbeiträge gespeichert.
                Bei einer Rückfrage erscheint hier der vollständige Dialog.
              </Empty>
            )}
            {entry.feedback?.conclusion && (
              <div className={styles.resultSummary}>
                <h4>Abschluss des Gesprächs</h4>
                <p>{entry.feedback.conclusion}</p>
              </div>
            )}
          </>
        )}
        {section === "log" && (
          <>
            <h4>Zeitlicher Ablauf</h4>
            <dl className={styles.verification}>
              {Object.entries({
                scheduledAt: "Geplante Einnahmezeit",
                startedAt: "Vom Gerät gestartet",
                cupRemovedAt: entry.triggerSource === "puck" ? "Puck-Signal gemeldet" : "Becherentnahme gemeldet",
                cupReceivedAt: "Auslösesignal empfangen",
              }).map(([key, label]) => (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>{dateLabel(entry[key])}</dd>
                </div>
              ))}
              <div>
                <dt>Erstes Kamerabild</dt>
                <dd>{dateLabel(analysis?.firstFrameAt)}</dd>
              </div>
              <div>
                <dt>Letztes Kamerabild</dt>
                <dd>{dateLabel(analysis?.lastFrameAt)}</dd>
              </div>
              <div>
                <dt>Auswertung beendet</dt>
                <dd>
                  {dateLabel(analysis?.completedAt || diagnostics?.completedAt)}
                </dd>
              </div>
              <div>
                <dt>Gespräch zuletzt gespeichert</dt>
                <dd>{dateLabel(entry.feedback?.completedAt)}</dd>
              </div>
            </dl>
            <h4>
              Protokoll der Erkennung{" "}
              {diagnostics ? `(${diagnostics.logs.length})` : ""}
            </h4>
            {detailState}
            {diagnostics &&
              (diagnostics.logs.length ? (
                <ol className={styles.logs}>
                  {diagnostics.logs.map((log, index) => (
                    <li key={`${log.id}-${index}`}>
                      <div className={styles.sectionHeading}>
                        <strong>
                          {log.stage} ·{" "}
                          {{
                            info: "Info",
                            success: "Erfolgreich",
                            warning: "Warnung",
                            error: "Fehler",
                          }[log.level] || log.level}
                        </strong>
                        <time dateTime={log.timestamp}>
                          {dateLabel(log.timestamp)}
                        </time>
                      </div>
                      <p>{log.message}</p>
                      {log.details && (
                        <Accordion mountOnEnter>
                          <AccordionItem header="Details">
                            <pre>{JSON.stringify(log.details, null, 2)}</pre>
                          </AccordionItem>
                        </Accordion>
                      )}
                    </li>
                  ))}
                </ol>
              ) : (
                <Empty compact>
                  Keine Protokolleinträge gespeichert.
                </Empty>
              ))}
          </>
        )}
      </div>
    </div>
  );
}

export default function IntakeReport({
  entry,
  patientId,
  defaultOpen = false,
}: {
  entry: IntakeRecord;
  patientId: string;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const details = appsApi.useGetMedicationIntakeDiagnosticsQuery(
    { patientId, key: entry.key },
    { skip: !open || !entry.hasDiagnostics }
  );
  return (
    <Accordion
      className={styles.reportDisclosure}
      onStateChange={({ current }) => setOpen(current.isEnter)}
    >
      <AccordionItem
        initialEntered={defaultOpen}
        header={`Auswertung und Gespräch · ${
          entry.feedback?.transcript?.length || 0
        } Gesprächsbeiträge`}
        headingTag="h4"
      >
        {open && (
          <IntakeReportContent
            entry={entry}
            patientId={patientId}
            diagnostics={details.currentData}
            loading={
              entry.hasDiagnostics && (details.isLoading || details.isFetching)
            }
            error={details.isError}
            onRetry={details.refetch}
          />
        )}
      </AccordionItem>
    </Accordion>
  );
}
