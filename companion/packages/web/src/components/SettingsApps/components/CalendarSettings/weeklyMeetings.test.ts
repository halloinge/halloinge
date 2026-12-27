import { expect, test } from "vitest";
import { weeklyOccurrence } from "./weeklyMeetings";

test("the coffee round stays at three through both clock changes", () => {
  expect(weeklyOccurrence("2026-03-25T15:00", 1, "Europe/Berlin")).toBe("2026-04-01T15:00");
  expect(weeklyOccurrence("2026-10-21T15:00", 1, "Europe/Berlin")).toBe("2026-10-28T15:00");
  expect(weeklyOccurrence("2026-03-22T02:30", 1, "Europe/Berlin")).toBeNull();
});
