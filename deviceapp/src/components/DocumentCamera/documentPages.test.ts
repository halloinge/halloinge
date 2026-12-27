import assert from "node:assert/strict";
import test from "node:test";
import {
  documentPages,
  documentCaptureRegion,
  layoutDocumentPages,
} from "./documentPages";
test("reading pages never lose text, paragraphs or long words", () => {
  for (const text of [
    "",
    "kurz",
    "a".repeat(30000),
    "Ein Brief.\n\nMit Absätzen und Umlauten: Grüße! ".repeat(40),
  ])
    for (const limit of [150, 260]) {
      const pages = documentPages(text, limit);
      assert.equal(pages.join(""), text);
      assert.ok(pages.every((page) => page.length <= limit + 1));
    }
});
test("document frame cuts only the visible center and preserves full-frame mode", () => {
  assert.deepEqual(documentCaptureRegion(1920, 1080, false), {
    x: 0,
    y: 0,
    width: 1920,
    height: 1080,
  });
  const crop = documentCaptureRegion(1920, 1080, true);
  assert.ok(Math.abs(crop.height / crop.width - Math.sqrt(2)) < 0.00001);
  assert.ok(crop.x > 0 && crop.y > 0 && crop.height < 1080);
});

test("layout pagination handles dense line breaks and long words without loss", () => {
  for (const text of [
    "a\n".repeat(40),
    "word ".repeat(100),
    "x".repeat(1000),
    "Grüße\n\n".repeat(30),
  ]) {
    const pages = layoutDocumentPages(text, 40, 4, (value) => value.length);
    assert.equal(pages.join(""), text);
    assert.ok(pages.every((page) => page.length <= 165));
  }
});
