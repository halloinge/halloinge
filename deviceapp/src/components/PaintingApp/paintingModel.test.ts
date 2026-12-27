/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import {
  artworkFilename,
  brushWidth,
  normalizedPoint,
} from "./paintingModel";

test("normalizes pointer coordinates independently from the canvas size", () => {
  const bounds = { left: 100, top: 50, width: 800, height: 400 };

  assert.deepEqual(normalizedPoint(500, 250, bounds), { x: 0.5, y: 0.5 });
  assert.deepEqual(normalizedPoint(20, 900, bounds), { x: 0, y: 1 });
});

test("keeps brush widths proportional and usable on small canvases", () => {
  assert.equal(brushWidth("small", 1000, 500), 6);
  assert.equal(brushWidth("large", 40, 40), 3);
});

test("creates a local, predictable PNG filename", () => {
  const now = new Date(2026, 7, 31, 9, 7);

  assert.equal(
    artworkFilename("coloring", now),
    "Hallo Inge-Ausmalbild-2026-08-31-09-07.png",
  );
});

