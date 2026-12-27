import { expect, it } from "vitest";
import calendarFuturePoints from "./calendarFuturePoints";

const events = [
  {
    rrule: {
      freq: "DAILY",
      //byweekday: [],
      //exclude: [],
    },
    bake: false,
    timeCategory: "morning",
    date: "2021-05-01T17:00:00.000Z",
    caseNumber: "28",
    id: "000000000000000000000001",
  },
  {
    rrule: {
      byweekday: [],
      exclude: [],
    },
    bake: true,
    timeCategory: "noon",
    date: "2022-01-03T17:00:00.000Z",
    caseNumber: "20",
  },
];

const from = "2022-01-01T05:00:00.000Z";
const to = "2022-01-05T05:00:00.000Z";

it("Generate future points from calendar", () => {
  const eventList = calendarFuturePoints({
    events,
    from: new Date(from),
    to: new Date(to),
  });

  expect(eventList.map((event) => event.caseNumber)).toEqual(["28", "28", "28", "28", "20"]);
});

it("respects recurrence interval for calendar events", () => {
  const eventList = calendarFuturePoints({
    events: [
      {
        rrule: {
          freq: "DAILY",
          interval: 2,
        },
        bake: false,
        date: "2022-01-01T17:00:00.000Z",
        id: "interval-test",
      },
    ],
    from: new Date("2022-01-01T00:00:00.000Z"),
    to: new Date("2022-01-06T23:59:59.000Z"),
  });

  expect(eventList.map((event) => event.date.toISOString())).toEqual([
    "2022-01-01T17:00:00.000Z",
    "2022-01-03T17:00:00.000Z",
    "2022-01-05T17:00:00.000Z",
  ]);
});
