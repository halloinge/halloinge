import test from "node:test";
import assert from "node:assert/strict";
import {
  packageFrameQuality,
  choosePackageFrames,
  type PackageFrame,
} from "./packageFrames";
const pixels = (fn: (x: number, y: number) => number) => {
  const width = 160,
    height = 120,
    data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const p = 4 * (y * width + x),
        v = fn(x, y);
      data[p] = data[p + 1] = data[p + 2] = v;
      data[p + 3] = 255;
    }
  return { width, height, data };
};
test("quality rejects blank, dark and smoothly blurred images but admits sharp structure", () => {
  for (const f of [
    pixels(() => 0),
    pixels(() => 255),
    pixels(() => 110),
    pixels((x) => 50 + x),
  ])
    assert.equal(packageFrameQuality(f).usable, false);
  assert.equal(
    packageFrameQuality(
      pixels((x, y) =>
        Math.floor(x / 3) % 2 === Math.floor(y / 3) % 2 ? 20 : 230
      )
    ).usable,
    true
  );
});
test("burst keeps sharpest diverse frames and restores chronological order", () => {
  const frame = (
    t: number,
    sharpness: number,
    fingerprint: number[],
    usable = true
  ): PackageFrame => ({
    image: String(t),
    capturedAt: t,
    sourceVersion: 1,
    pixels: {} as ImageData,
    quality: { usable, sharpness, fingerprint, contrast: 80, brightness: 100 },
  });
  const result = choosePackageFrames([
    frame(1, 100, [10]),
    frame(2, 200, [11]),
    frame(3, 150, [50]),
    frame(4, 500, [80], false),
  ]);
  assert.deepEqual(
    result.map((f) => f.capturedAt),
    [2, 3]
  );
  assert.equal(choosePackageFrames([frame(1, 100, [1])], 0).length, 0);
});
