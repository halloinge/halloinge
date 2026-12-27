import React, { useEffect, useRef, useState } from "react";
import {
  Actions,
  Button,
  Callout,
  Checkbox,
  DataTable,
  Disclosure,
  DisclosureTrigger,
  Hint,
  InlineLoading,
  Pagination,
  TextInput,
} from "ui";
import { appsApi } from "ducks/appsApi";
import { feedbackIntakeStatus } from "./intakeReportModel";
import {
  collectIntakeReport, intakeColumns, intakeExportRow, intakeSummary, missingValue,
  reportCameraStatus, reportDate, reportRange, reportTimestamp, type ExportIntake,
} from "./intakeExportModel";
import styles from "./intakeTests.module.scss";

export default function IntakeEvaluation({ patientId, patientName }: { patientId: string; patientName: string }) {
  const [from, setFrom] = useState(() => reportDate(new Date(Date.now() - 29 * 86400000)));
  const [through, setThrough] = useState(() => reportDate(new Date()));
  const [includeTests, setIncludeTests] = useState(false);
  const [revision, setRevision] = useState(0);
  const [fetchPage] = appsApi.useLazyGetMedicationIntakeReportQuery();
  const [entries, setEntries] = useState<ExportIntake[]>([]);
  const [loadedKey, setLoadedKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadedCount, setLoadedCount] = useState(0);
  const [error, setError] = useState("");
  const [exportError, setExportError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [page, setPage] = useState(0);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const range = React.useMemo(() => reportRange(from, through), [from, through]);
  const requestKey = JSON.stringify([patientId, from, through, includeTests, revision]);
  const ready = Boolean(range) && loadedKey === requestKey && !loading && !error;

  useEffect(() => {
    let active = true;
    let request: { abort: () => void } | undefined;
    setEntries([]);
    setLoadedKey("");
    setError("");
    setExportError("");
    setLoadedCount(0);
    setPage(0);
    if (!range) { setLoading(false); return; }
    setLoading(true);
    collectIntakeReport(async pagination => {
      if (!active) throw new Error("Abgebrochen");
      const pending = fetchPage({ patientId, ...range, includeTests: String(includeTests), ...pagination });
      request = pending;
      return pending.unwrap();
    }, count => { if (active) setLoadedCount(count); }).then(result => {
      if (active) { setEntries(result); setLoadedKey(requestKey); }
    }).catch(() => {
      if (active) setError("Die Auswertung konnte nicht vollständig geladen werden. Bitte erneut laden.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; request?.abort(); };
  }, [patientId, range, includeTests, requestKey, fetchPage]);

  const exportExcel = async () => {
    setExporting(true);
    setExportError("");
    try {
      const { createIntakeWorkbook } = await import("./intakeWorkbook");
      const bytes = await createIntakeWorkbook(patientId, entries, patientName);
      if (!mounted.current) return;
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `Einnahmen-${patientId}-${from}-bis-${through}${includeTests ? "-mit-Tests" : ""}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      if (mounted.current) setExportError(cause instanceof Error ? cause.message : "Excel-Export fehlgeschlagen.");
    } finally { if (mounted.current) setExporting(false); }
  };
  const summary = intakeSummary(entries);
  const pageSize = 10;
  const pageCount = Math.max(1, Math.ceil(entries.length / pageSize));
  return <section className={styles.records} aria-label="Auswertung und Export">
    <h3>Auswertung &amp; Export</h3>
    <p>Gespeicherte Einnahmebeobachtungen und Dialoge für diesen Patienten. Zeitraum und Anzeige verwenden die Zeitzone Europa/Berlin; Zeitstempel in Excel sind in UTC angegeben.</p>
    <div className={styles.reportFilters}>
      <TextInput labelText="Von" id="intake-report-from" type="date" value={from} disabled={exporting} onChange={event => setFrom(event.target.value)} />
      <TextInput labelText="Bis einschließlich" id="intake-report-through" type="date" value={through} disabled={exporting} onChange={event => setThrough(event.target.value)} />
      <Checkbox id="intake-report-tests" labelText="Testläufe einbeziehen" checked={includeTests} disabled={exporting}
        onChange={event => setIncludeTests(event.target.checked)} />
    </div>
    <Actions className={styles.toolbar}>
      <Button type="button" kind="secondary" disabled={!range || loading || exporting} onClick={() => setRevision(value => value + 1)}>Aktualisieren</Button>
      <Button type="button" disabled={!ready || !entries.length || exporting} onClick={exportExcel}>
        {exporting ? "Excel-Datei wird erstellt …" : "Excel exportieren"}
      </Button>
    </Actions>
    {!range && <Callout kind="error">Bitte einen gültigen Zeitraum auswählen. Das Enddatum darf nicht vor dem Startdatum liegen.</Callout>}
    {loading && <InlineLoading description={`Auswertung wird geladen … ${loadedCount} Einträge`} />}
    {error && <Callout kind="error" title={error} />}
    {exportError && <Callout kind="error" title={exportError} />}
    {ready && <>
      <dl className={styles.metrics}>
        {[
          ["Beobachtete Ereignisse", summary.total], ["Per Kamera erkannt", summary.cameraConfirmed],
          ["Mündlich bestätigt", summary.reportedTaken], ["Gesprächsrückmeldungen", summary.conversations],
          ["Technische Probleme / Unterbrechungen", summary.technicalProblems], ["Enthaltene Testläufe", summary.tests],
        ].map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}
      </dl>
      <Hint>Kameraergebnis und Selbstauskunft können sich überschneiden und sind keine unabhängige Referenzbewertung. Die Übersicht umfasst gespeicherte Beobachtungen, nicht alle geplanten Dosen. Fehlende Daten gelten nicht als ausgebliebene Einnahme.</Hint>
      {!entries.length ? <p>Keine Einnahmebeobachtungen im gewählten Zeitraum.</p> : <>
        <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="Einnahmen im ausgewählten Zeitraum">
          <DataTable className={styles.exportTable}>
            <caption>{entries.length} Ereignisse · Excel enthält einen Dialog pro Einnahmezeile</caption>
            <thead><tr>{["Geplant", "Medikamente", "Kameraergebnis", "Selbstauskunft", "KI-Wahrscheinlichkeit", "Details"].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
            <tbody>{entries.slice(page * pageSize, (page + 1) * pageSize).map(entry => <tr key={entry.key}>
              <td data-label="Geplant">{reportTimestamp(entry.scheduledAt)}{entry.isTest && <strong> · Testlauf</strong>}</td>
              <td data-label="Medikamente">{entry.names?.join(", ") || "Nicht erfasst"}</td>
              <td data-label="Kameraergebnis">{reportCameraStatus(entry)}</td>
              <td data-label="Selbstauskunft">{feedbackIntakeStatus(entry)?.label || "Keine Rückmeldung erfasst"}</td>
              <td data-label="KI-Wahrscheinlichkeit">{typeof entry.analysis?.probability === "number" ? `${entry.analysis.probability} %` : "Nicht erfasst"}</td>
              <td><Disclosure><DisclosureTrigger>Details und Dialog</DisclosureTrigger>
                <dl className={styles.exportDetails}>{intakeExportRow(patientId, entry, patientName).map((cell, index) => <div key={intakeColumns[index]}>
                  <dt>{intakeColumns[index].replace("(UTC)", "(Europa/Berlin)")}</dt>
                  <dd>{cell instanceof Date ? reportTimestamp(cell.toISOString()) : cell === missingValue ? "Nicht erfasst" : typeof cell === "boolean" ? (cell ? "Ja" : "Nein") : String(cell)}</dd>
                </div>)}</dl>
                <h4>Dialog</h4>
                {entry.feedback?.transcript?.length ? entry.feedback.transcript.map((message, index) => <p key={index}>
                  <strong>{index + 1}. {message.role === "user" ? "Patient:in" : "Avatar"}:</strong> {message.text}
                </p>) : <p>Keine Gesprächsbeiträge gespeichert.</p>}
              </Disclosure></td>
            </tr>)}</tbody>
          </DataTable>
        </div>
        <Pagination previousLabel="Zurück" nextLabel="Weiter"
          onPrevious={page > 0 ? () => setPage(value => value - 1) : undefined}
          onNext={page + 1 < pageCount ? () => setPage(value => value + 1) : undefined}>
          Seite {page + 1} von {pageCount}
        </Pagination>
      </>}
    </>}
  </section>;
}
