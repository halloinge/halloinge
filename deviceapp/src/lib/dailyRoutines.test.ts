/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import {
  completeDailyRoutineOccurrence,
  dailyRoutineOccurrenceKey,
  dailyRoutinesFromSnapshot,
  parseDailyRoutineOccurrenceState,
  parsePendingDailyRoutineResponses,
  selectDueDailyRoutine,
  serializeDailyRoutineOccurrenceState,
  serializePendingDailyRoutineResponses,
  snoozeDailyRoutineOccurrence,
} from "./dailyRoutines";

const routine = {
  id: "550e8400-e29b-41d4-a716-446655440000",
  kind: "check_in" as const,
  title: "Morgen-Check-in",
  prompt: "Wie geht es Ihnen heute?",
  time: "09:00",
  daysOfWeek: [1],
  enabled: true,
  responseOptions: [
    { id: "good", label: "Gut" },
    { id: "need_help", label: "Ich brauche Unterstützung" },
  ],
  snoozeMinutes: 15,
};

test("normalizes safe daily routines and rejects duplicate or malformed entries", () => {
  assert.deepEqual(
    dailyRoutinesFromSnapshot([
      {
        ...routine,
        id: routine.id.toUpperCase(),
        title: ` ${routine.title} `,
        daysOfWeek: [1, 1],
      },
      routine,
      { ...routine, id: "not-a-uuid" },
    ]),
    [routine],
  );
});

test("finds a due routine in the configured timezone and only within its grace window", () => {
  assert.equal(
    selectDueDailyRoutine(
      [routine],
      new Date("2026-08-31T07:15:00.000Z"),
      "Europe/Berlin",
    )?.routine.id,
    routine.id,
  );
  assert.equal(
    selectDueDailyRoutine(
      [routine],
      new Date("2026-08-31T11:01:00.000Z"),
      "Europe/Berlin",
    ),
    null,
  );
});

test("suppresses completed routines and makes snoozed routines due again", () => {
  const now = new Date("2026-08-31T07:15:00.000Z");
  const key = dailyRoutineOccurrenceKey(routine.id, "2026-08-31");
  const snoozed = snoozeDailyRoutineOccurrence(
    {},
    key,
    new Date("2026-08-31T07:30:00.000Z"),
  );
  assert.equal(
    selectDueDailyRoutine([routine], now, "Europe/Berlin", snoozed),
    null,
  );
  assert.equal(
    selectDueDailyRoutine(
      [routine],
      new Date("2026-08-31T07:31:00.000Z"),
      "Europe/Berlin",
      snoozed,
    )?.key,
    key,
  );

  const completed = completeDailyRoutineOccurrence(snoozed, key, now);
  assert.equal(
    selectDueDailyRoutine([routine], now, "Europe/Berlin", completed),
    null,
  );
  assert.deepEqual(
    parseDailyRoutineOccurrenceState(
      serializeDailyRoutineOccurrenceState(completed),
    ),
    completed,
  );
});

test("round-trips an offline response queue and de-duplicates occurrences", () => {
  const occurrenceKey = dailyRoutineOccurrenceKey(routine.id, "2026-08-31");
  const base = {
    occurrenceKey,
    routineId: routine.id,
    kind: routine.kind,
    title: routine.title,
    prompt: routine.prompt,
    occurrenceDate: "2026-08-31",
    scheduledTime: routine.time,
    timeZone: "Europe/Berlin",
    response: routine.responseOptions[0],
    respondedAt: "2026-08-31T07:16:00.000Z",
  };
  const updated = {
    ...base,
    response: routine.responseOptions[1],
    respondedAt: "2026-08-31T07:17:00.000Z",
  };

  assert.deepEqual(
    parsePendingDailyRoutineResponses(
      serializePendingDailyRoutineResponses([base, updated]),
    ),
    [updated],
  );
});
