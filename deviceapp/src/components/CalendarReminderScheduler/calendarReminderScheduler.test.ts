/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import {
  acknowledgeCalendarReminder,
  selectDueCalendarReminder,
} from "@/lib/calendarEvents";
import type { DeviceCalendarEntry } from "@/lib/devicePairing";
import {
  CALENDAR_CACHE_STORAGE_KEY,
  CALENDAR_REMINDER_SOURCE,
  calendarReminderDetails,
  calendarReminderDisplayDecision,
  loadCalendarReminderAcknowledgements,
  loadCalendarSnapshot,
  saveCalendarReminderAcknowledgements,
  saveCalendarSnapshot,
  type CalendarReminderStorage,
} from "./calendarReminderScheduler";

const PATIENT_A = "patient-a";
const PATIENT_B = "patient-b";
const NOW = new Date("2026-08-15T10:00:00.000Z");

const FIRST_ENTRY: DeviceCalendarEntry = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Hausarzttermin",
  startAt: "2026-08-15T09:30:00.000Z",
  location: "Praxis am Markt",
  notes: "Versichertenkarte mitbringen",
  reminderMinutesBefore: 0,
};

const SECOND_ENTRY: DeviceCalendarEntry = {
  id: "22222222-2222-4222-8222-222222222222",
  title: "Physiotherapie",
  startAt: "2026-08-15T09:45:00.000Z",
  reminderMinutesBefore: 0,
};

function memoryStorage(): CalendarReminderStorage & {
  values: Map<string, string>;
} {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

test("shows due reminders sequentially and advances only after acknowledgement", () => {
  const entries = [FIRST_ENTRY, SECOND_ENTRY];
  const first = selectDueCalendarReminder(entries, NOW);
  assert.ok(first);
  assert.equal(
    calendarReminderDisplayDecision({
      currentInfo: undefined,
      patientId: PATIENT_A,
      dueReminder: first,
      medicationIntakeActive: false,
    }),
    "show"
  );

  const displayedFirst = {
    status: "reminder",
    calendarReminderSource: CALENDAR_REMINDER_SOURCE,
    calendarReminderPatientId: PATIENT_A,
    calendarReminderKey: first.key,
  };
  assert.equal(
    calendarReminderDisplayDecision({
      currentInfo: displayedFirst,
      patientId: PATIENT_A,
      dueReminder: first,
      medicationIntakeActive: false,
    }),
    "keep"
  );

  const acknowledgements = acknowledgeCalendarReminder({}, first.key, NOW);
  const second = selectDueCalendarReminder(entries, NOW, acknowledgements);
  assert.ok(second);
  assert.equal(second.entry.id, SECOND_ENTRY.id);
  assert.equal(
    calendarReminderDisplayDecision({
      currentInfo: displayedFirst,
      patientId: PATIENT_A,
      dueReminder: second,
      medicationIntakeActive: false,
    }),
    "clear"
  );
  assert.equal(
    calendarReminderDisplayDecision({
      currentInfo: undefined,
      patientId: PATIENT_A,
      dueReminder: second,
      medicationIntakeActive: false,
    }),
    "show"
  );
});

test("does not replace protected notifications or an active medication intake", () => {
  const dueReminder = selectDueCalendarReminder([FIRST_ENTRY], NOW);
  assert.ok(dueReminder);

  for (const status of ["warning", "error", "question", "analyzing"]) {
    assert.equal(
      calendarReminderDisplayDecision({
        currentInfo: { status },
        patientId: PATIENT_A,
        dueReminder,
        medicationIntakeActive: false,
      }),
      "keep"
    );
  }
  assert.equal(
    calendarReminderDisplayDecision({
      currentInfo: undefined,
      patientId: PATIENT_A,
      dueReminder,
      medicationIntakeActive: true,
    }),
    "keep"
  );
});

test("clears its own reminder on patient change or medication intake", () => {
  const dueReminder = selectDueCalendarReminder([FIRST_ENTRY], NOW);
  assert.ok(dueReminder);
  const currentInfo = {
    status: "reminder",
    calendarReminderSource: CALENDAR_REMINDER_SOURCE,
    calendarReminderPatientId: PATIENT_A,
    calendarReminderKey: dueReminder.key,
  };

  assert.equal(
    calendarReminderDisplayDecision({
      currentInfo,
      patientId: PATIENT_B,
      dueReminder,
      medicationIntakeActive: false,
    }),
    "clear"
  );
  assert.equal(
    calendarReminderDisplayDecision({
      currentInfo,
      patientId: PATIENT_A,
      dueReminder,
      medicationIntakeActive: true,
    }),
    "clear"
  );
});

test("keeps an offline calendar snapshot strictly patient-bound", () => {
  const storage = memoryStorage();
  assert.equal(
    saveCalendarSnapshot(storage, PATIENT_A, [FIRST_ENTRY], NOW),
    true
  );

  const serialized = storage.values.get(CALENDAR_CACHE_STORAGE_KEY);
  assert.ok(serialized);
  assert.deepEqual(Object.keys(JSON.parse(serialized)).sort(), [
    "entries",
    "patientId",
    "savedAt",
  ]);
  assert.deepEqual(loadCalendarSnapshot(storage, PATIENT_A), {
    patientId: PATIENT_A,
    savedAt: NOW.toISOString(),
    entries: [FIRST_ENTRY],
  });
  assert.equal(loadCalendarSnapshot(storage, PATIENT_B), null);
});

test("persists acknowledgements per patient and tolerates storage failures", () => {
  const storage = memoryStorage();
  const dueReminder = selectDueCalendarReminder([FIRST_ENTRY], NOW);
  assert.ok(dueReminder);
  const acknowledgements = acknowledgeCalendarReminder(
    {},
    dueReminder.key,
    NOW
  );

  assert.equal(
    saveCalendarReminderAcknowledgements(storage, PATIENT_A, acknowledgements),
    true
  );
  assert.deepEqual(
    loadCalendarReminderAcknowledgements(storage, PATIENT_A),
    acknowledgements
  );
  assert.deepEqual(
    loadCalendarReminderAcknowledgements(storage, PATIENT_B),
    {}
  );

  const throwingStorage: CalendarReminderStorage = {
    getItem: () => {
      throw new Error("storage denied");
    },
    setItem: () => {
      throw new Error("quota exceeded");
    },
  };
  assert.equal(
    saveCalendarSnapshot(throwingStorage, PATIENT_A, [FIRST_ENTRY], NOW),
    false
  );
  assert.equal(loadCalendarSnapshot(throwingStorage, PATIENT_A), null);
  assert.equal(
    saveCalendarReminderAcknowledgements(
      throwingStorage,
      PATIENT_A,
      acknowledgements
    ),
    false
  );
  assert.deepEqual(
    loadCalendarReminderAcknowledgements(throwingStorage, PATIENT_A),
    {}
  );
});

test("includes a note only when the appointment provides one", () => {
  assert.match(
    calendarReminderDetails(FIRST_ENTRY),
    /Notiz: Versichertenkarte mitbringen/
  );
  assert.doesNotMatch(
    calendarReminderDetails({ ...FIRST_ENTRY, notes: undefined }),
    /Notiz:/
  );
  assert.match(
    calendarReminderDetails({ ...FIRST_ENTRY, allDay: true }),
    /Uhrzeit: ganztägig/
  );
});
