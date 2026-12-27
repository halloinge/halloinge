import { expect, test } from "vitest";
import { combinePoseDetails, bodyColors } from "../../src/components/SettingsApps/components/MedicationIntakeDetection/combinedPose";
import type { PreviewDetection, MediaPipeDetails } from "../../src/components/SettingsApps/components/MedicationIntakeDetection/intakePreviews";

const body = (): PreviewDetection => ({ keypoints: Array.from({ length: 17 }, (_, i) => ({
  x: [50, 45, 55, 40, 60, 30, 70, 20, 80, 10, 90, 35, 65, 35, 65, 35, 65][i],
  y: [20, 18, 18, 20, 20, 60, 60, 85, 85, 110, 110, 120, 120, 160, 160, 200, 200][i], confidence: 0.9,
})) });
const details = (x = 12): MediaPipeDetails => ({ version: 1, status: "ready", hands: [{ side: "right", points: Array.from({ length: 21 }, () => ({ x, y: 110 })) }], faces: [] });

test('joins the spatially matching wrist and colors it consistently despite mirrored handedness', () => {
  const original = body(), data = details();
  const combined = combinePoseDetails([original], data);
  expect(combined.bodies[0].keypoints[9]).toMatchObject({ x: 12, y: 110 });
  expect(combined.bodies[0].hands[9]).toBe(0);
  expect(combined.handColors[0]).toBe(bodyColors.left);
  expect(original.keypoints[9]?.x).toBe(10);
  expect(data.hands[0].side).toBe('right');
});
test('does not connect distant, low-confidence or ambiguous wrists', () => {
  expect(combinePoseDetails([body()], details(50)).bodies[0].hands).toEqual({});
  const hidden = body(); hidden.keypoints[9]!.confidence = 0.1;
  expect(combinePoseDetails([hidden], details()).bodies[0].hands).toEqual({});
  const overlapping = combinePoseDetails([body(), body()], details());
  expect(overlapping.bodies.every(b => Object.keys(b.hands).length === 0)).toBe(true);
});
test('assigns each hand to only one body', () => {
  const other = body(); other.keypoints[9]!.x = 18;
  const result = combinePoseDetails([body(), other], details());
  expect(result.bodies[0].hands[9]).toBe(0);
  expect(result.bodies[1].hands).toEqual({});
});
test('ends the neck at the measured face outline rather than drawing through the face', () => {
  const data = details(); data.faces = [{ contours: [{ kind: 'face', points: [
    { x: 40, y: 10 }, { x: 60, y: 10 }, { x: 60, y: 25 }, { x: 50, y: 35 }, { x: 40, y: 25 },
  ] }] }];
  const result = combinePoseDetails([body()], data);
  expect(result.bodies[0].face).toBe(0);
  expect(result.bodies[0].neckTarget).toMatchObject({ x: 50, y: 35 });
  expect(combinePoseDetails([body(), body()], data).bodies.every(b => b.face === -1)).toBe(true);
});
test('preserves body-only and unavailable-detail fallback without invented landmarks', () => {
  expect(combinePoseDetails([body()]).bodies[0].keypoints).toEqual(body().keypoints);
  expect(combinePoseDetails([body()], { ...details(), status: 'unavailable' }).bodies[0].hands).toEqual({});
});
