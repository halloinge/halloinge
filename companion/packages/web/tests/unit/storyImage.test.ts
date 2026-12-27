import { expect, it } from "vitest";
import { point, storyImage } from "../../src/components/SettingsApps/components/PhotoSettings/storyImage";

it("keeps keyboard and pointer markers on the map", () => {
  expect(point(-.1, 1.01)).toEqual({ x: 0, y: 1 });
  expect(point(.23, .42)).toEqual({ x: .23, y: .42 });
});
it("refuses SVG and oversized files before decoding", async () => {
  await expect(storyImage({ type: "image/svg+xml" } as File, false)).rejects.toThrow();
  await expect(storyImage({ type: "image/png", size: 13000000 } as File, true)).rejects.toThrow();
});
