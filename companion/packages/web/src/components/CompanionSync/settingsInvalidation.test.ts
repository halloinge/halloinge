import { describe, expect, it } from "vitest";
import { settingsChangedTags } from "./settingsInvalidation";

describe("companion settings invalidation", () => {
  it("refreshes both patient settings and redacted public-feed status", () => {
    expect(settingsChangedTags("patient-1")).toEqual([
      { type: "apps", id: "patient-1" },
      { type: "apps", id: "patient-1-calendar-public-feed" },
    ]);
  });
});
