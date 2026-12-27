import type { CoachExerciseId } from "./movementCoachEngine";

export type CoachRange = "gentle" | "standard";

export type CoachSessionRecord = {
  id: string;
  exerciseId: CoachExerciseId;
  completedAt: string;
  durationSeconds: number;
  points: number;
  bestCombo: number;
  range: CoachRange;
};

export type CoachProgress = {
  version: 2;
  completedSessions: number;
  totalPoints: number;
  bestCombo: number;
  preferredRange: CoachRange;
  voiceEnabled: boolean;
  sessions: CoachSessionRecord[];
};

export type CoachProgressSummary = {
  todaySessions: number;
  currentStreak: number;
  lastCompletedAt: string | null;
};

const EXERCISE_IDS = new Set<CoachExerciseId>([
  "star-reach",
  "wing-lift",
  "chair-march",
]);
const MAX_STORED_SESSIONS = 30;

export function emptyCoachProgress(): CoachProgress {
  return {
    version: 2,
    completedSessions: 0,
    totalPoints: 0,
    bestCombo: 0,
    preferredRange: "gentle",
    voiceEnabled: true,
    sessions: [],
  };
}

function nonNegativeInteger(value: unknown, fallback = 0) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function normalizeSession(value: unknown): CoachSessionRecord | null {
  if (!isRecord(value)) return null;
  const exerciseId = value.exerciseId;
  const completedAt = value.completedAt;
  if (
    typeof value.id !== "string" ||
    typeof exerciseId !== "string" ||
    !EXERCISE_IDS.has(exerciseId as CoachExerciseId) ||
    typeof completedAt !== "string" ||
    Number.isNaN(new Date(completedAt).getTime())
  ) {
    return null;
  }
  return {
    id: value.id.slice(0, 80),
    exerciseId: exerciseId as CoachExerciseId,
    completedAt,
    durationSeconds: nonNegativeInteger(value.durationSeconds),
    points: nonNegativeInteger(value.points),
    bestCombo: nonNegativeInteger(value.bestCombo),
    range: value.range === "standard" ? "standard" : "gentle",
  };
}

export function normalizeCoachProgress(value: unknown): CoachProgress {
  if (!isRecord(value)) return emptyCoachProgress();
  const sessions = Array.isArray(value.sessions)
    ? value.sessions
        .flatMap((session) => {
          const normalized = normalizeSession(session);
          return normalized ? [normalized] : [];
        })
        .sort(
          (first, second) =>
            new Date(second.completedAt).getTime() -
            new Date(first.completedAt).getTime(),
        )
        .slice(0, MAX_STORED_SESSIONS)
    : [];
  return {
    version: 2,
    completedSessions: nonNegativeInteger(value.completedSessions),
    totalPoints: nonNegativeInteger(value.totalPoints),
    bestCombo: nonNegativeInteger(value.bestCombo),
    preferredRange:
      value.preferredRange === "standard" ? "standard" : "gentle",
    voiceEnabled:
      typeof value.voiceEnabled === "boolean" ? value.voiceEnabled : true,
    sessions,
  };
}

export function addCoachSession(
  progress: CoachProgress,
  session: CoachSessionRecord,
): CoachProgress {
  return {
    ...progress,
    completedSessions: progress.completedSessions + 1,
    totalPoints: progress.totalPoints + session.points,
    bestCombo: Math.max(progress.bestCombo, session.bestCombo),
    sessions: [session, ...progress.sessions]
      .sort(
        (first, second) =>
          new Date(second.completedAt).getTime() -
          new Date(first.completedAt).getTime(),
      )
      .slice(0, MAX_STORED_SESSIONS),
  };
}

function localDayKey(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function previousLocalDay(date: Date) {
  const previous = new Date(date);
  previous.setHours(12, 0, 0, 0);
  previous.setDate(previous.getDate() - 1);
  return previous;
}

export function coachProgressSummary(
  progress: CoachProgress,
  now = new Date(),
): CoachProgressSummary {
  const completedDays = new Set(
    progress.sessions.map((session) => localDayKey(new Date(session.completedAt))),
  );
  const todayKey = localDayKey(now);
  const todaySessions = progress.sessions.filter(
    (session) => localDayKey(new Date(session.completedAt)) === todayKey,
  ).length;

  let cursor = new Date(now);
  cursor.setHours(12, 0, 0, 0);
  if (!completedDays.has(todayKey)) cursor = previousLocalDay(cursor);
  let currentStreak = 0;
  while (completedDays.has(localDayKey(cursor))) {
    currentStreak += 1;
    cursor = previousLocalDay(cursor);
  }

  return {
    todaySessions,
    currentStreak,
    lastCompletedAt: progress.sessions[0]?.completedAt || null,
  };
}
