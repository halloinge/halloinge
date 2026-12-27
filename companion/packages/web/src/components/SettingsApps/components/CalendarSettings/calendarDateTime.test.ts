import { describe, expect, it } from "vitest";
import {
  calendarDateTimeInput,
  calendarDraftStart,
  calendarIsoDateTime,
  nextFullCalendarHour,
  normalizeCalendarTimeZone,
} from "./calendarDateTime";

describe("calendar appointment time zones", () => {
  it("opens a new appointment on the day selected in the patient’s week", () => {
    const now = new Date("2026-03-28T23:30:00Z");
    expect(calendarDraftStart("Europe/Berlin", "2026-03-30", now)).toBe(
      "2026-03-30T09:00"
    );
    expect(calendarDraftStart("Europe/Berlin", "2026-03-29", now)).toBe(
      "2026-03-29T01:00"
    );
    expect(calendarDraftStart("America/New_York", "2026-03-29", now)).toBe(
      "2026-03-29T09:00"
    );
  });

  it("shows stored UTC instants in the patient's configured time zone", () => {
    expect(
      calendarDateTimeInput("2026-08-15T08:00:00.000Z", "Europe/Berlin")
    ).toBe("2026-08-15T10:00");
    expect(
      calendarDateTimeInput("2026-08-15T08:00:00.000Z", "America/New_York")
    ).toBe("2026-08-15T04:00");
  });

  it("stores patient-local wall-clock values as UTC instants", () => {
    expect(calendarIsoDateTime("2026-08-15T10:00", "Europe/Berlin")).toBe(
      "2026-08-15T08:00:00.000Z"
    );
    expect(calendarIsoDateTime("2026-01-15T10:00", "Europe/Berlin")).toBe(
      "2026-01-15T09:00:00.000Z"
    );
  });

  it("rejects non-existent wall-clock values at the DST jump", () => {
    expect(calendarIsoDateTime("2026-03-29T02:30", "Europe/Berlin")).toBeNull();
  });

  it("chooses the next real full hour in the patient's time zone", () => {
    expect(
      nextFullCalendarHour(
        "Europe/Berlin",
        new Date("2026-08-15T08:37:30.000Z")
      )
    ).toBe("2026-08-15T11:00");
  });

  it("falls back safely when a stored time zone is invalid", () => {
    expect(normalizeCalendarTimeZone("not/a-time-zone")).toBe("Europe/Berlin");
  });
});
