import assert from "node:assert/strict";
import test from "node:test";
import {
  addCoachSession,
  coachProgressSummary,
  normalizeCoachProgress,
} from "./movementCoachProgress";

test("migrates the original totals and adds the new defaults", () => {
  const progress = normalizeCoachProgress({
    completedSessions: 3,
    totalPoints: 900,
    bestCombo: 4,
  });
  assert.equal(progress.completedSessions, 3);
  assert.equal(progress.totalPoints, 900);
  assert.equal(progress.preferredRange, "gentle");
  assert.equal(progress.voiceEnabled, true);
  assert.deepEqual(progress.sessions, []);
});

test("stores a completed session and updates aggregate values", () => {
  const initial = normalizeCoachProgress(null);
  const progress = addCoachSession(initial, {
    id: "session-1",
    exerciseId: "star-reach",
    completedAt: "2026-08-31T08:00:00.000Z",
    durationSeconds: 95,
    points: 880,
    bestCombo: 5,
    range: "gentle",
  });
  assert.equal(progress.completedSessions, 1);
  assert.equal(progress.totalPoints, 880);
  assert.equal(progress.bestCombo, 5);
  assert.equal(progress.sessions.length, 1);
});

test("calculates today's sessions and a consecutive day streak", () => {
  const progress = normalizeCoachProgress({
    sessions: [
      {
        id: "today",
        exerciseId: "wing-lift",
        completedAt: "2026-08-31T10:00:00+02:00",
        durationSeconds: 80,
        points: 700,
        bestCombo: 4,
        range: "standard",
      },
      {
        id: "yesterday",
        exerciseId: "chair-march",
        completedAt: "2026-08-30T10:00:00+02:00",
        durationSeconds: 90,
        points: 800,
        bestCombo: 5,
        range: "gentle",
      },
    ],
  });
  const summary = coachProgressSummary(
    progress,
    new Date("2026-08-31T12:00:00+02:00"),
  );
  assert.equal(summary.todaySessions, 1);
  assert.equal(summary.currentStreak, 2);
});
