/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import type { DeviceCalendarEntry } from "@/lib/devicePairing";
import {
  homeScreenCalendarEntryWhen,
  nextHomeScreenCalendarEntry,
} from "./homeScreenCalendar";

function entry(
  id: string,
  title: string,
  startAt: string,
  overrides: Partial<DeviceCalendarEntry> = {},
): DeviceCalendarEntry {
  return {
    id,
    title,
    startAt,
    reminderMinutesBefore: null,
    ...overrides,
  };
}

const now = new Date("2026-08-29T10:00:00.000Z");
const timeZone = "Europe/Berlin";

test("prioritizes a currently running appointment over a later appointment", () => {
  const running = entry("running", "Physiotherapie", "2026-08-29T09:30:00.000Z", {
    endAt: "2026-08-29T10:30:00.000Z",
  });
  const upcoming = entry("upcoming", "Besuch", "2026-08-29T11:00:00.000Z");

  assert.equal(
    nextHomeScreenCalendarEntry([upcoming, running], now, timeZone)?.id,
    running.id,
  );
  assert.equal(nextHomeScreenCalendarEntry([{ ...running, meetingCancelled: true }, upcoming], now, timeZone)?.id, upcoming.id);
  assert.equal(
    homeScreenCalendarEntryWhen(running, now, timeZone),
    "Jetzt · bis 12:30 Uhr",
  );
});

test("keeps a multi-day all-day appointment visible until its exclusive end date", () => {
  const trip = entry("trip", "Familienbesuch", "2026-08-28T00:00:00.000Z", {
    allDay: true,
    endAt: "2026-08-31T00:00:00.000Z",
  });

  assert.equal(nextHomeScreenCalendarEntry([trip], now, timeZone)?.id, trip.id);
  assert.equal(
    homeScreenCalendarEntryWhen(trip, now, timeZone),
    "Heute · ganztägig",
  );
});

test("ignores finished and malformed appointments", () => {
  const finished = entry("finished", "Frühstück", "2026-08-29T07:00:00.000Z", {
    endAt: "2026-08-29T08:00:00.000Z",
  });
  const malformed = entry("invalid", "Ungültig", "not-a-date");

  assert.equal(
    nextHomeScreenCalendarEntry([finished, malformed], now, timeZone),
    null,
  );
});

test("tomorrow follows calendar days across both daylight saving transitions", () => {
  assert.equal(homeScreenCalendarEntryWhen(
    entry("spring", "Besuch", "2026-03-29T10:00:00Z"),
    new Date("2026-03-28T22:30:00Z"), timeZone,
  ), "Morgen um 12:00 Uhr");
  assert.equal(homeScreenCalendarEntryWhen(
    entry("autumn", "Besuch", "2026-10-26T10:00:00Z"),
    new Date("2026-10-24T22:30:00Z"), timeZone,
  ), "Morgen um 11:00 Uhr");
});

test("all-day dates do not shift to the previous day west of UTC", () => {
  assert.equal(homeScreenCalendarEntryWhen(
    entry("day", "Besuch", "2026-08-30T00:00:00Z", { allDay: true }),
    new Date("2026-08-29T16:00:00Z"), "America/Los_Angeles",
  ), "Morgen · ganztägig");
});
