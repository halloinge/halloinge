import assert from "node:assert/strict";
import test from "node:test";
import { mediaPipeLandmarksToPose } from "./movementCoachPoseProtocol";

test("maps MediaPipe landmarks to the COCO layout used by the coach", () => {
  const landmarks = Array.from({ length: 33 }, (_, index) => ({
    x: index / 100,
    y: index / 50,
    visibility: 0.9,
  }));
  const pose = mediaPipeLandmarksToPose(landmarks, 1_000, 500);

  assert.ok(pose);
  assert.equal(pose.class_name, "person");
  assert.equal(pose.keypoints?.length, 17);
  assert.deepEqual(pose.keypoints?.[5], {
    x: 110,
    y: 110,
    confidence: 0.9,
  });
  assert.deepEqual(pose.keypoints?.[15], {
    x: 270,
    y: 270,
    confidence: 0.9,
  });
});

test("rejects incomplete MediaPipe results", () => {
  assert.equal(mediaPipeLandmarksToPose([], 640, 480), null);
  assert.equal(
    mediaPipeLandmarksToPose(
      Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 1 })),
      0,
      480,
    ),
    null,
  );
});
