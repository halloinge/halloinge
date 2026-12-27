import { describe, expect, it } from "vitest";
import withDates from "./useDayTimeListWithDates";
import {
  getTrayCaseNumber,
  getTrayLayoutMode,
  getTrayPositionFromCaseNumber,
  SMART_7_INTAKES_4_DAYS_LAYOUT,
} from "./trayLayout";

describe("tray layout helpers", () => {
  it("keeps the existing ANABOX-smart case numbering by default", () => {
    expect(
      getTrayCaseNumber({
        date: new Date("2026-06-01T08:00:00.000Z"),
        intakeIndex: 0,
      }),
    ).toBe(1);
    expect(
      getTrayCaseNumber({
        date: new Date("2026-06-03T19:00:00.000Z"),
        intakeIndex: 3,
      }),
    ).toBe(24);
  });

  it("maps rotated ANABOX-smart case numbers as four days by seven intakes", () => {
    const trayWindowStart = new Date("2026-06-01T00:00:00.000Z");

    expect(
      getTrayCaseNumber({
        date: new Date("2026-06-01T07:00:00.000Z"),
        intakeIndex: 0,
        layoutMode: SMART_7_INTAKES_4_DAYS_LAYOUT,
        trayWindowStart,
      }),
    ).toBe(1);
    expect(
      getTrayCaseNumber({
        date: new Date("2026-06-01T20:00:00.000Z"),
        intakeIndex: 6,
        layoutMode: SMART_7_INTAKES_4_DAYS_LAYOUT,
        trayWindowStart,
      }),
    ).toBe(7);
    expect(
      getTrayCaseNumber({
        date: new Date("2026-06-04T20:00:00.000Z"),
        intakeIndex: 6,
        layoutMode: SMART_7_INTAKES_4_DAYS_LAYOUT,
        trayWindowStart,
      }),
    ).toBe(28);
  });

  it("wraps rotated case numbers after the four-day tray window", () => {
    expect(
      getTrayCaseNumber({
        date: new Date("2026-06-05T07:00:00.000Z"),
        intakeIndex: 0,
        layoutMode: SMART_7_INTAKES_4_DAYS_LAYOUT,
        trayWindowStart: new Date("2026-06-01T00:00:00.000Z"),
      }),
    ).toBe(1);
  });

  it("decodes rotated case numbers back to day and intake offsets", () => {
    expect(
      getTrayPositionFromCaseNumber({
        caseNumber: 22,
        layoutMode: SMART_7_INTAKES_4_DAYS_LAYOUT,
      }),
    ).toEqual({
      dayOffset: 3,
      intakeIndex: 0,
      date: undefined,
      isoWeekday: undefined,
    });
  });

  it("uses seven rotated intake times while preserving the first four keys", () => {
    const device = {
      kind: "anabox-smart",
      meta: { experimentalSmart7Intakes4Days: true },
    };
    const dates = withDates({
      device,
      user: { meta: {} },
      organization: { meta: {} },
    });

    expect(getTrayLayoutMode(device)).toBe(SMART_7_INTAKES_4_DAYS_LAYOUT);
    expect(dates.map((entry) => entry.key)).toEqual([
      "morning",
      "noon",
      "afternoon",
      "night",
      "fifth",
      "sixth",
      "seventh",
    ]);
    expect(dates.map((entry) => entry.name)).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
    ]);
  });
});
