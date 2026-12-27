import { expect, it } from "vitest";
import { generateAlarms } from "./generateAlarms";

it("orders cases and skips duplicate alarms for a case and time", () => {
  const date = new Date("2030-01-01T08:00:00Z");
  const later = new Date("2030-01-01T09:00:00Z");
  const events = [
    { date, caseNumber: 2 },
    { date, caseNumber: 1 },
    { date, caseNumber: 1 },
    { date: later, caseNumber: 1 },
    { date },
  ];
  expect(generateAlarms({ events })).toEqual([
    [1, date.getTime() / 1000],
    [1, later.getTime() / 1000],
    [2, date.getTime() / 1000],
  ]);
});
