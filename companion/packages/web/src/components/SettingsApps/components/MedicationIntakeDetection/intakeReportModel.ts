export type DiagnosticValue = string | number | boolean | null;
export type IntakeDiagnostics = {
  runId: string;
  completedAt: string;
  processingDurationMs: number;
  algorithm: Record<string, DiagnosticValue>;
  result: Record<string, DiagnosticValue | string[]>;
  logs: Array<{
    id: string;
    timestamp: string;
    level: string;
    stage: string;
    message: string;
    details?: Record<string, DiagnosticValue>;
  }>;
  frames: Array<{
    frameIndex: number;
    capturedAt: string;
    detectionCount: number | null;
    error: string | null;
    selectedForEvidence: boolean;
    score: Record<string, DiagnosticValue> | null;
  }>;
};
export type IntakeRecord = {
  key: string;
  scheduledAt: string;
  names?: string[];
  isTest?: boolean;
  startedAt?: string;
  triggerSource?: "anabox" | "puck";
  trigger?: { kind: "motion" | "button"; at: string; address: string };
  cupRemovedAt?: string;
  cupReceivedAt?: string;
  problem?: string;
  hasDiagnostics?: boolean;
  hasPreviews?: boolean;
  progress?: { phase: string; frameCount: number; receivedAt?: string };
  analysis?: {
    runId: string;
    completedAt: string;
    tookMedication: boolean;
    probability: number | null;
    reason: string;
    frameCount: number;
    firstFrameAt?: string | null;
    lastFrameAt?: string | null;
  };
  feedback?: {
    completedAt: string;
    status: "completed" | "interrupted";
    conclusion: string;
    reportedIntake?: "taken" | "not_taken" | "unclear";
    transcript?: Array<{ role: "user" | "assistant"; text: string }>;
  };
};

export const intakeProblems: Record<string, string> = {
  no_cup: "Kein Auslösesignal innerhalb der Wartezeit",
  camera_unavailable: "Keine Kamerabilder verfügbar",
  person_not_detected: "Keine Person erkannt – Kameraauswertung nicht möglich",
  analysis_failed: "Auswertung fehlgeschlagen",
  interrupted: "Aufnahme unterbrochen oder Gerät erst nach dem Auslösesignal gestartet",
};
export function cameraIntakeStatus(entry: IntakeRecord): { label: string; kind: "success" | "warning" | "info" } {
  if (entry.analysis) return entry.analysis.tookMedication
    ? { label: "Per Kamera erkannt", kind: "success" }
    : { label: "Per Kamera nicht bestätigt", kind: "warning" };
  if (entry.problem === "no_cup") return { label: entry.triggerSource === "puck" ? "Kein Puck-Signal gemeldet" : "Keine Becherentnahme gemeldet", kind: "warning" };
  if (entry.problem) return { label: "Kamera nicht auswertbar", kind: "warning" };
  return { label: "Beobachtung läuft", kind: "info" };
}

export function feedbackIntakeStatus(entry: IntakeRecord): { label: string; kind: "warning" | "info" } | null {
  const feedback = entry.feedback;
  if (!feedback) return null;
  if (feedback.status !== "completed") return { label: "Rückmeldung unvollständig", kind: "info" };
  switch (feedback.reportedIntake) {
    case "taken": return { label: "Mündlich bestätigt", kind: "info" };
    case "not_taken": return { label: "Laut Rückmeldung nicht eingenommen", kind: "warning" };
    case "unclear": return { label: "Einnahme laut Rückmeldung unklar", kind: "info" };
    // Older records have only prose: show it, never guess a structured outcome.
    default: return { label: "Gesprächsrückmeldung vorhanden", kind: "info" };
  }
}
export function dateLabel(value?: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return "–";
  return new Date(value).toLocaleString("de-DE", {
    dateStyle: "medium",
    timeStyle: "medium",
  });
}
export function metric(value: unknown, suffix = "") {
  return typeof value === "number" && Number.isFinite(value)
    ? `${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 }).format(
        value
      )}${suffix}`
    : "–";
}
export function transcriptText(entry: IntakeRecord) {
  return [
    `${entry.isTest ? "Testlauf" : "Einnahme"} · ${dateLabel(
      entry.scheduledAt
    )}`,
    ...(entry.feedback?.transcript || []).map(
      (message, index) =>
        `${index + 1}. ${
          message.role === "user" ? "Patient:in" : "Assistent"
        }:\n${message.text}`
    ),
    entry.feedback?.conclusion
      ? `Abschluss:\n${entry.feedback.conclusion}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
export function downloadReport(filename: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function pipelineTimings(diagnostics?: IntakeDiagnostics | null) {
  return (diagnostics?.logs || []).filter((log) =>
    typeof log.details?.timingStage === "string" &&
    typeof log.details?.durationMs === "number" &&
    Number.isFinite(log.details.durationMs) && log.details.durationMs >= 0
  );
}
