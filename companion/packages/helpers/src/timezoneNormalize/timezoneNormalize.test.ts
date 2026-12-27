import { expect, it } from "vitest";
import calendarFuturePoints from "../calendars/calendarFuturePoints";


const events = [
  {
    rrule: {
      freq: "DAILY",
    },
    bake: false,
    timeCategory: "morning",
    date: "2021-05-01T17:00:00.000Z",
    caseNumber: "28",
    id: "000000000000000000000001",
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

  expect(eventList.map((event) => event.date.toISOString())).toEqual([
    "2022-01-01T18:00:00.000Z",
    "2022-01-02T18:00:00.000Z",
    "2022-01-03T18:00:00.000Z",
    "2022-01-04T18:00:00.000Z",
  ]);
});
