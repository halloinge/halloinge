import { describe, expect, it } from "vitest";
import { getTimezoneOffset } from "./getTimezoneOffset";

describe("getTimezoneOffset", () => {
  it("returns correct offset for DST not in effect", () => {
    const date = "2023-01-01T12:00:00Z";
    const timezone = "Europe/Berlin";
    const offset = getTimezoneOffset({ timezone, date });
    expect(offset).toBe(60);
  });

  it("returns correct offset for DST in effect", () => {
    const date = "2023-07-01T12:00:00Z";
    const timezone = "Europe/Berlin";
    const offset = getTimezoneOffset({ timezone, date });
    expect(offset).toBe(120);
  });

  it("returns correct offset for daylight saving time", () => {
    const summerDate = "2023-07-01T12:00:00Z"; // DST in effect for time zones that observe it
    const winterDate = "2023-01-01T12:00:00Z"; // no DST
    const timezone = "Europe/Berlin";
    const summerOffset = getTimezoneOffset({ timezone, date: summerDate });
    const winterOffset = getTimezoneOffset({ timezone, date: winterDate });
    expect(summerOffset).not.toBe(winterOffset);
  });
});
