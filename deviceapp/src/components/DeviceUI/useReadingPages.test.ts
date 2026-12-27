import assert from "node:assert/strict";
import test from "node:test";
import { readingPageOffsets } from "./useReadingPages";

test("single views and hidden panels have one stop", () => {
  assert.deepEqual(readingPageOffsets(300, 240), [0]);
  assert.deepEqual(readingPageOffsets(300, 301), [0]);
  assert.deepEqual(readingPageOffsets(0, 1200), [0]);
});

test("calendar and medication entries start on a row boundary where possible", () => {
  assert.deepEqual(readingPageOffsets(300, 800, [0, 160, 320, 480, 640]), [0, 160, 320, 480, 500]);
});

test("oversized notes and continuous text have no gaps", () => {
  assert.deepEqual(readingPageOffsets(300, 1020, [0, 100, 920]), [0, 100, 400, 700, 720]);
  assert.deepEqual(readingPageOffsets(300, 760), [0, 270, 460]);
});
