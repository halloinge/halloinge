import { validTimeZone, DEFAULT_TIME_ZONE } from "../../lib/deviceTimeZone";
import type { ReportedIntake } from "./intakeFeedback";

const MINUTE_MS = 60_000;
export const INTAKE_ALARM_PLAY_MS = 3_000;
export const INTAKE_ALARM_PAUSE_MS = 5 * MINUTE_MS;

export function intakeTiming(scheduledAt: string, timeoutMinutes: number) {
  const minutes = Number.isFinite(timeoutMinutes) && timeoutMinutes > 0 ? timeoutMinutes : 60;
  const start = Date.parse(scheduledAt);
  const duration = minutes * MINUTE_MS;
  return { start, reminderAt: start + duration * 0.3, soundAt: start + duration * 0.6, questionAt: start + duration };
}

export function intakeWaitingStage(scheduledAt: string, now: number, timeoutMinutes: number) {
  const timing = intakeTiming(scheduledAt, timeoutMinutes);
  if (now >= timing.questionAt) return "question";
  if (now >= timing.soundAt) return "alarm";
  if (now >= timing.reminderAt) return "reminder";
  return "observing";
}

function intakeTime(scheduledAt: string, timeZone: string) {
  const date = new Date(scheduledAt);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat("de-DE", {
    hour: "numeric", minute: "2-digit", timeZone: validTimeZone(timeZone) || DEFAULT_TIME_ZONE,
  }).format(date);
}

function scheduledIntakeTitle(scheduledAt: string, timeZone: string) {
  const time = intakeTime(scheduledAt, timeZone);
  return time ? `Ihre nächste Einnahmezeit: ${time} Uhr` : "Ihre nächste Einnahmezeit";
}

function recognizedIntakeTitle(scheduledAt: string, timeZone: string) {
  const time = intakeTime(scheduledAt, timeZone);
  return time ? `Einnahme von ${time} Uhr erkannt` : "Einnahme erkannt";
}

// Increase successive reminders from 20% to 100% of the configured playback
// volume across the audible phase. Each burst also fades in; mute stays intact.
export function intakeAlarmVolume(playbackPercent: number, elapsedMs: number, now: number, soundAt: number, questionAt: number) {
  const volume = Number.isFinite(playbackPercent) ? Math.max(0, Math.min(100, playbackPercent)) / 100 : 0;
  if (![now, soundAt, questionAt].every(Number.isFinite) || questionAt <= soundAt || now < soundAt || now >= questionAt) return 0;
  const progress = Math.max(0, Math.min(1, (now - soundAt) / (questionAt - soundAt)));
  const fade = Math.max(0, Math.min(1, elapsedMs / 1000));
  return volume * (0.2 + 0.8 * progress) * (0.5 + 0.5 * fade);
}

export type IntakeStage = "observing" | "reminder" | "alarm" | "camera_wait" | "recording" | "queued" | "analyzing" | "question" | "chat"
  | "recognized" | "reported_taken" | "reported_not_taken" | "unclear";
export type IntakeDisplayState = {
  patientId: string;
  key: string;
  scheduledAt: string;
  isTest: boolean;
  stage: IntakeStage;
  cameraResult?: "recognized" | "not_recognized";
};
export type IntakeResultEvidence = {
  analysis?: { tookMedication: boolean };
  feedback?: { status: string; reportedIntake?: ReportedIntake };
  problem?: string;
};

export function intakeResultStage(evidence: IntakeResultEvidence): IntakeStage | null {
  if (evidence.feedback?.status === "completed") {
    if (evidence.feedback.reportedIntake === "taken") return "reported_taken";
    if (evidence.feedback.reportedIntake === "not_taken") return "reported_not_taken";
    // A completed conversation without an explicit answer is not confirmation.
    return "unclear";
  }
  if (evidence.analysis?.tookMedication === true) return "recognized";
  if (evidence.analysis || evidence.problem) return "unclear";
  return null;
}

export function isIntakeResult(stage: IntakeStage) {
  return ["recognized", "reported_taken", "reported_not_taken", "unclear"].includes(stage);
}

export function intakePresentation(state: IntakeDisplayState, timeZone = DEFAULT_TIME_ZONE) {
  const copy: Record<IntakeStage, { title: string; description: string; kind: "info" | "loading" | "success" | "warning" }> = {
    observing: { title: scheduledIntakeTitle(state.scheduledAt, timeZone), description: "", kind: "info" },
    reminder: { title: "Bitte nehmen Sie Ihre Medikamente", description: "", kind: "info" },
    alarm: { title: "Bitte nehmen Sie Ihre Medikamente", description: "", kind: "warning" },
    camera_wait: { title: "Die Kameraaufnahme wird vorbereitet", description: "Noch stehen keine Bilder zur Verfügung. Falls die Aufnahme nicht gelingt, folgt eine Rückfrage.", kind: "info" },
    recording: { title: "Die Aufnahme läuft", description: "Die Beobachtung wird noch kurz fortgesetzt. Danach wird die Aufnahme ausgewertet.", kind: "info" },
    queued: { title: "Die Aufnahme ist abgeschlossen", description: "Die Auswertung startet, sobald sie möglich ist. Das Ergebnis erscheint hier.", kind: "info" },
    analyzing: { title: "Die Aufnahme wird ausgewertet", description: "Das Ergebnis erscheint hier, sobald die Auswertung abgeschlossen ist.", kind: "loading" },
    question: { title: "Die Einnahme ist noch ungeklärt", description: "Eine Rückfrage zur Einnahme wartet auf eine Antwort.", kind: "warning" },
    chat: { title: "Gespräch zur Einnahme", description: "Die Rückmeldung wird im Gespräch erfasst.", kind: "info" },
    recognized: { title: recognizedIntakeTitle(state.scheduledAt, timeZone), description: "Die Kameraauswertung hat eine Einnahme erkannt.", kind: "success" },
    reported_taken: { title: "Als eingenommen zurückgemeldet", description: "Im Gespräch wurde angegeben: Medikamente eingenommen.", kind: "info" },
    reported_not_taken: { title: "Als nicht eingenommen zurückgemeldet", description: "Im Gespräch wurde angegeben: Medikamente noch nicht eingenommen.", kind: "warning" },
    unclear: { title: "Einnahme nicht bestätigt", description: "Ob die Medikamente eingenommen wurden, konnte nicht geklärt werden.", kind: "warning" },
  };
  const result = copy[state.stage];
  const cameraNote = state.stage.startsWith("reported_") || state.stage === "unclear"
    ? state.cameraResult === "recognized" ? " Kameraauswertung: Einnahme erkannt."
      : state.cameraResult === "not_recognized" ? " Kameraauswertung: keine Einnahme erkannt." : ""
    : "";
  return { ...result, title: `${state.isTest ? "Test: " : ""}${result.title}`, description: result.description + cameraNote };
}

// Short copy for the home-screen notice area; details stay in the intake flow.
export function intakeHomePresentation(state: IntakeDisplayState, timeZone = DEFAULT_TIME_ZONE) {
  const titles: Record<IntakeStage, string> = {
    observing: scheduledIntakeTitle(state.scheduledAt, timeZone),
    reminder: "Bitte nehmen Sie Ihre Medikamente",
    alarm: "Bitte nehmen Sie Ihre Medikamente",
    camera_wait: "Kamera wird vorbereitet",
    recording: "Aufnahme läuft",
    queued: "Auswertung wartet",
    analyzing: "Wird ausgewertet",
    question: "Rückfrage zur Einnahme",
    chat: "Gespräch läuft",
    recognized: recognizedIntakeTitle(state.scheduledAt, timeZone),
    reported_taken: "Eingenommen",
    reported_not_taken: "Noch nicht eingenommen",
    unclear: "Einnahme unklar",
  };
  const reported = state.stage.startsWith("reported_");
  const source = reported ? "Rückmeldung im Gespräch" : "";
  const cameraNote = reported && state.cameraResult
    ? state.cameraResult === "recognized" ? "Kamera: Einnahme erkannt" : "Kamera: nicht erkannt"
    : "";
  return {
    title: `${state.isTest ? "Test: " : ""}${titles[state.stage]}`,
    kind: intakePresentation(state, timeZone).kind,
    source,
    cameraNote,
  };
}

// Restore only a bounded result, never an active recording, prompt or test.
export function readIntakeResult(raw: string | null, patientId: string): IntakeDisplayState | null {
  try {
    const value = JSON.parse(raw || "null");
    if (!value || value.patientId !== patientId || value.isTest !== false ||
        typeof value.key !== "string" || value.key.length > 200 ||
        typeof value.scheduledAt !== "string" || !Number.isFinite(Date.parse(value.scheduledAt)) ||
        !isIntakeResult(value.stage)) return null;
    return { patientId, key: value.key, scheduledAt: value.scheduledAt, isTest: false, stage: value.stage,
      ...(value.cameraResult === "recognized" || value.cameraResult === "not_recognized" ? { cameraResult: value.cameraResult } : {}) };
  } catch { return null; }
}

export function latestIntakeDisplay(states: IntakeDisplayState[], now: number): IntakeDisplayState | null {
  return states.filter(state => Number.isFinite(Date.parse(state.scheduledAt)) && Date.parse(state.scheduledAt) <= now)
    .sort((a, b) => Number(b.isTest) - Number(a.isTest) || Date.parse(b.scheduledAt) - Date.parse(a.scheduledAt))[0] || null;
}
