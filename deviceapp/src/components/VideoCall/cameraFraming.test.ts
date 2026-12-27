import assert from "node:assert/strict";
import test from "node:test";
import { cameraCrop, parseCameraFraming, ROOM_FRAMING } from "./cameraFraming";
test("camera commands reject malformed, oversized and non-finite settings", () => {
  for (const value of [
    null,
    [],
    {},
    { ...ROOM_FRAMING, zoom: 4 },
    { ...ROOM_FRAMING, x: -1 },
    { ...ROOM_FRAMING, y: Infinity },
    { ...ROOM_FRAMING, zoom: "2" },
    { ...ROOM_FRAMING, url: "bad" },
    { ...ROOM_FRAMING, mode: "unknown" },
  ])
    assert.equal(parseCameraFraming(value), null);
  assert.deepEqual(parseCameraFraming(ROOM_FRAMING), ROOM_FRAMING);
});
test("crop remains within the original camera at every corner and preserves aspect", () => {
  for (const width of [640, 1920])
    for (const height of [480, 1080])
      for (const zoom of [1, 1.4, 2, 3])
        for (const x of [0, 0.5, 1])
          for (const y of [0, 0.5, 1]) {
            const crop = cameraCrop(width, height, {
              mode: "manual",
              zoom,
              x,
              y,
            });
            assert.ok(
              crop.x >= 0 &&
                crop.y >= 0 &&
                crop.x + crop.width <= width + 0.001 &&
                crop.y + crop.height <= height + 0.001
            );
            assert.ok(
              Math.abs(crop.width / crop.height - width / height) < 0.0001
            );
          }
  assert.deepEqual(cameraCrop(1920, 1080, { ...ROOM_FRAMING, zoom: 3 }), {
    x: 0,
    y: 0,
    width: 1920,
    height: 1080,
  });
});
