import { expect, test } from "vitest";
import { sharedScreenPoint } from "../../src/components/VideoCall/sharedScreenPoint";

function video(width: number, height: number, videoWidth = 1600, videoHeight = 900) {
  return { videoWidth, videoHeight, getBoundingClientRect: () => ({ left: 20, top: 30, width, height }) } as HTMLVideoElement;
}

test("maps the whole widescreen image within a tall viewport", () => {
  const target = video(400, 600);
  expect(sharedScreenPoint(target, 20, 217.5)).toEqual({ x: 0, y: 0 });
  expect(sharedScreenPoint(target, 420, 442.5)).toEqual({ x: 1, y: 1 });
  expect(sharedScreenPoint(target, 220, 330)).toEqual({ x: 0.5, y: 0.5 });
  expect(sharedScreenPoint(target, 220, 100)).toBeNull();
  expect(sharedScreenPoint(target, 220, 600)).toBeNull();
});

test("ignores side bars while mapping portrait video correctly", () => {
  const target = video(600, 400, 900, 1600);
  expect(sharedScreenPoint(target, 207.5, 30)).toEqual({ x: 0, y: 0 });
  expect(sharedScreenPoint(target, 432.5, 430)).toEqual({ x: 1, y: 1 });
  expect(sharedScreenPoint(target, 30, 230)).toBeNull();
  expect(sharedScreenPoint(target, 610, 230)).toBeNull();
});

test("ignores zero-sized video before layout", () => {
  expect(sharedScreenPoint(video(0, 0), 20, 30)).toBeNull();
});

test("never sends a point before the shared frame is available or for invalid pointer input", () => {
  expect(sharedScreenPoint(video(500, 300, 0, 0), 200, 150)).toBeNull();
  expect(sharedScreenPoint(video(500, 300), NaN, 150)).toBeNull();
  expect(sharedScreenPoint(video(500, 300), 200, Infinity)).toBeNull();
});
