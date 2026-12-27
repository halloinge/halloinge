import { describe, expect, it } from "vitest";
import { isDST } from "./isDST";

describe("isDST", () => {
  it("should detect if currentTime and futureTime have different DST statuses in Europe/Berlin", () => {
    const currentDate = new Date("2023-03-24T23:00:00Z"); // This is just before DST starts in 2023 for Europe/Berlin
    const futureDate = new Date("2023-04-26T01:00:00Z"); // This is just after DST starts in 2023 for Europe/Berlin

    const currentDSTStatus = isDST({ currentDate, futureDate: currentDate });
    const futureDSTStatus = isDST({ currentDate, futureDate });

    expect(currentDSTStatus).not.toEqual(futureDSTStatus);
  });
});
