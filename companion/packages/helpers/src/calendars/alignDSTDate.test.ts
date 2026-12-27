import { describe, expect, it } from "vitest";
import { format } from "date-fns";
import { alignDSTDate } from "./alignDSTDate";
import { RRule } from "rrule";

describe("alignDSTDate", () => {
  // Helper function to abstract repetitive RRule logic
  function getWeeklyDates(startDate, endDate) {
    const rule = new RRule({
      freq: RRule.WEEKLY,
      dtstart: startDate,
      until: endDate,
    });
    return rule.all();
  }

  it("should maintain 10:00 time in Berlin when DST does not change", () => {
    const startDate = new Date("2023-10-04T08:00:00.000Z");
    const endDate = startDate;

    const weeklyDates = getWeeklyDates(startDate, endDate);

    const adjustedDate = alignDSTDate({
      currentDate: startDate,
      futureDate: new Date(weeklyDates[0]),
    });

    expect(format(adjustedDate, "HH:mm")).toBe("10:00");
  });

  it("should maintain 10:00 time in Berlin when transitioning from non-DST to DST", () => {
    const startDate = new Date("2023-10-04T08:00:00.000Z");
    const endDate = new Date("2023-11-04T08:00:00.000Z");

    const weeklyDates = getWeeklyDates(startDate, endDate);

    const adjustedDate = alignDSTDate({
      currentDate: startDate,
      futureDate: new Date(weeklyDates[weeklyDates.length - 1]),
    });

    expect(format(adjustedDate, "HH:mm")).toBe("10:00");
  });

  it("should format in local Berlin time to 9:00", () => {
    const startDate = new Date("2023-11-04T08:00:00.000Z");
    expect(format(startDate, "HH:mm")).toBe("09:00");
  });

  it("should maintain 09:00 time in Berlin when transitioning from DST to non-DST", () => {
    const startDate = new Date("2023-11-04T08:00:00.000Z");
    const endDate = new Date("2024-06-04T08:00:00.000Z");

    const weeklyDates = getWeeklyDates(startDate, endDate);

    const adjustedDate = alignDSTDate({
      currentDate: startDate,
      futureDate: new Date(weeklyDates[weeklyDates.length - 1]),
    });

    expect(format(adjustedDate, "HH:mm")).toBe("09:00");
  });
});
