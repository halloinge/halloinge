import { fromZonedTime } from "date-fns-tz";
import {
  cameraIntakeStatus, feedbackIntakeStatus, intakeProblems,
  type IntakeDiagnostics, type IntakeRecord,
} from "./intakeReportModel";

export type ExportIntake = IntakeRecord & {
  diagnostics?: Pick<IntakeDiagnostics, "runId" | "processingDurationMs" | "result">;
};
export const reportTimeZone = "Europe/Berlin";
export const missingValue = "not_recorded";
export type ReportCell = string | number | boolean | Date;

export function reportCameraStatus(entry: IntakeRecord) {
  return !entry.analysis && !entry.problem ? "Kein Kameraergebnis erfasst" : cameraIntakeStatus(entry).label;
}

export function reportDate(value: Date) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: reportTimeZone }).format(value);
}

export function reportRange(from: string, through: string) {
  const valid = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  if (!valid(from) || !valid(through) || from > through) return null;
  const next = new Date(`${through}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return {
    from: fromZonedTime(`${from}T00:00:00`, reportTimeZone).toISOString(),
    to: fromZonedTime(`${next.toISOString().slice(0, 10)}T00:00:00`, reportTimeZone).toISOString(),
  };
}

export function reportTimestamp(value?: string | null) {
  return value && Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleString("de-DE", { timeZone: reportTimeZone }) : "Nicht erfasst";
}

export function intakeSummary(entries: ExportIntake[]) {
  return {
    total: entries.length,
    cameraConfirmed: entries.filter(entry => entry.analysis?.tookMedication === true).length,
    reportedTaken: entries.filter(entry => entry.feedback?.status === "completed" && entry.feedback.reportedIntake === "taken").length,
    conversations: entries.filter(entry => entry.feedback).length,
    technicalProblems: entries.filter(entry => entry.problem && entry.problem !== "no_cup").length,
    tests: entries.filter(entry => entry.isTest).length,
  };
}

const value = (input: unknown): ReportCell => {
  if (typeof input === "number" && Number.isFinite(input)) return input;
  if (typeof input === "boolean") return input;
  if (typeof input === "string" && input.length) return input;
  if (Array.isArray(input) && input.length) return input.join("\n");
  return missingValue;
};
const timestamp = (input?: string | null): ReportCell =>
  input && Number.isFinite(Date.parse(input)) ? new Date(input) : missingValue;

export { intakeColumns } from "./intakeColumns";

export function intakeExportRow(patientId: string, entry: ExportIntake, patientName: string): ReportCell[] {
  const result = entry.diagnostics?.result;
  const delta = (Date.parse(entry.cupRemovedAt || "") - Date.parse(entry.scheduledAt)) / 60000;
  return [
    patientId, value(patientName.trim()), entry.key, Boolean(entry.isTest), timestamp(entry.scheduledAt), value(entry.names),
    timestamp(entry.startedAt), timestamp(entry.cupRemovedAt), timestamp(entry.cupReceivedAt),
    value(delta), reportCameraStatus(entry), value(entry.analysis?.probability),
    value(entry.analysis?.reason), timestamp(entry.analysis?.completedAt),
    value(entry.analysis?.runId || entry.diagnostics?.runId),
    value(entry.diagnostics ? entry.diagnostics.processingDurationMs / 1000 : undefined),
    value(entry.analysis?.frameCount), timestamp(entry.analysis?.firstFrameAt), timestamp(entry.analysis?.lastFrameAt),
    ...["organizerRecognized", "extractionObserved", "mouthContactObserved", "sameHandContinuity",
      "discardObserved", "stationaryFaceTouch", "needsMoreImages", "deepAiVerificationAttempts", "evidence",
      "alternatives", "contradictoryEvidence"].map(key => value(result?.[key])),
    entry.problem || "none_recorded", entry.problem ? (intakeProblems[entry.problem] || entry.problem) : "Kein Problem protokolliert",
    feedbackIntakeStatus(entry)?.label || "Keine Rückmeldung erfasst", value(entry.feedback?.reportedIntake),
    value(entry.feedback?.status), value(entry.feedback?.conclusion), timestamp(entry.feedback?.completedAt),
    value(entry.feedback?.transcript?.length),
    entry.isTest ? "Simulation" : entry.triggerSource === "puck" ? `Puck.js ${entry.trigger?.kind === "button" ? "Taste" : entry.trigger ? "Bewegung" : "(ohne Signal)"}` : "ANABOX smart",
  ];
}

export function formatIntakeDialogue(entry: ExportIntake): string {
  return entry.feedback?.transcript?.length
    ? entry.feedback.transcript.map(message =>
      `${message.role === "user" ? "Patient:in" : "Avatar"}:\n${message.text}`,
    ).join("\n\n")
    : missingValue;
}

export type ReportPage = { results: ExportIntake[]; nextCursor: string | null; asOf: string };
export async function collectIntakeReport(
  fetchPage: (page: { cursor?: string; asOf?: string }) => Promise<ReportPage>,
  onProgress: (count: number) => void = () => {},
) {
  const entries: ExportIntake[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  let asOf: string | undefined;
  do {
    const page = await fetchPage({ cursor, asOf });
    asOf = page.asOf;
    entries.push(...page.results);
    onProgress(entries.length);
    cursor = page.nextCursor || undefined;
    if (cursor && seen.has(cursor)) throw new Error("Wiederholte Ergebnisse beim Laden");
    if (cursor) seen.add(cursor);
  } while (cursor);
  return entries.sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt) || a.key.localeCompare(b.key));
}
