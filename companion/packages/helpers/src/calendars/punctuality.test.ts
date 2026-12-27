import { expect, it } from "vitest";
import { addHours } from "date-fns";
import { punctuality } from "./punctuality";

const events = [
  {
    difference: 10,
    caseDate: addHours(new Date(), 1),
  },
  {
    difference: 300,
    caseDate: addHours(new Date(), -1),
  },
];

it("Check punctuality from difference punctual", () => {
  const punctualityResult = punctuality(events[0]);

  expect(punctualityResult).toEqual("punctual");
});

it("Check punctuality from difference unpunctual", () => {
  const punctualityResult = punctuality(events[1]);

  expect(punctualityResult).toEqual("unpunctual");
});
