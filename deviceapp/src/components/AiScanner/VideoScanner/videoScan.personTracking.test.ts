/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import { trackPersonsAcrossFrames } from "./videoScan.personTracking";

const person = (x1: number, wristY: number) => ({
  class_name: "person",
  box: { x1, y1: 0, x2: x1 + 100, y2: 220 },
  keypoints: Array.from({ length: 17 }, (_, index) => ({
    x: x1 + 40 + index,
    y: index === 9 ? wristY : 30 + index * 7,
    confidence: 1,
  })),
});

test("keeps person ids when detection order changes and people move", () => {
  const result = trackPersonsAcrossFrames([
    { detections: [person(0, 120), person(300, 190)] },
    { detections: [person(280, 190), person(20, 120)] },
    { detections: [person(40, 120), person(260, 190)] },
  ]);

  assert.equal(result.tracks.length, 2);
  assert.deepEqual(
    result.tracks.map((track) =>
      track.observations.map(({ detection }) => detection.box?.x1),
    ),
    [
      [0, 20, 40],
      [300, 280, 260],
    ],
  );
});

test("restores the same track after a short occlusion", () => {
  const result = trackPersonsAcrossFrames(
    [
      { detections: [person(100, 120)] },
      { detections: [] },
      { detections: [] },
      { detections: [person(115, 120)] },
    ],
    { maximumGapFrames: 5 },
  );

  assert.equal(result.tracks.length, 1);
  assert.deepEqual(
    result.tracks[0].observations.map(({ frameIndex }) => frameIndex),
    [0, 3],
  );
});
