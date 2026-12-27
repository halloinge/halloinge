import assert from "node:assert/strict";
import test from "node:test";
import { albumOrder, reviewDate } from "./gallery";

test("album respects curated order and ignores missing or unrelated media", () => {
  const photos = ["a","b","c"].map(id => ({ id }));
  assert.deepEqual(albumOrder(photos, { id: "1", title: "Test", photoIds: ["c","d","a"], autoPlay: false }), [photos[2], photos[0]]);
  assert.equal(albumOrder(photos), photos);
});

test("review keeps the same date through midnight and excludes the end minute", () => {
  const review = { time: "23:55", minutes: 10, photos: true, calendar: false, greetings: false };
  const day = (time: string) => reviewDate(review, new Date("2026-12-31T" + time + ":00Z"), "Europe/Berlin");
  assert.equal(day("22:54"), null);
  assert.equal(day("22:55"), "2026-12-31");
  assert.equal(day("23:04"), "2026-12-31");
  assert.equal(day("23:05"), null);
});
