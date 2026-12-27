import type { Rect } from "@/lib/medicationStationSchema";
export type PixelFrame = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};
export type Detection = {
  rect: Rect;
  x: number;
  y: number;
  area: number;
  color: [number, number, number];
  aspectRatio?: number;
};
export type DetectionResult = {
  detections: Detection[];
  occluders: Rect[];
  changedRatio: number;
  unstable: boolean;
};
export type DetectorSettings = {
  threshold: number;
  minPixels: number;
  maxAreaRatio: number;
};
export const defaultDetectorSettings: DetectorSettings = {
  threshold: 38,
  minPixels: 9,
  maxAreaRatio: 0.0025,
};

/** Fixed-reference foreground segmentation. All coordinates are normalized to the original frame.
 * This detects small changed objects, NOT pharmaceutical identity. No frame is sent anywhere.
 * A persistent reference (rather than a rolling average) keeps stationary tablets detectable.
 */
export function detectObjects(
  frame: PixelFrame,
  background: PixelFrame,
  settings = defaultDetectorSettings
): DetectionResult {
  const { width, height, data } = frame;
  if (width !== background.width || height !== background.height)
    return { detections: [], occluders: [], changedRatio: 1, unstable: true };
  const size = width * height;
  const offsets = [[], [], []] as number[][];
  for (let i = 0; i < size; i += 211)
    for (let c = 0; c < 3; c++)
      offsets[c].push(data[i * 4 + c] - background.data[i * 4 + c]);
  const shift = offsets.map(
    (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0
  );
  const mask = new Uint8Array(size);
  let changed = 0;
  for (let i = 0; i < size; i++) {
    const p = i * 4;
    const delta = Math.sqrt(
      [0, 1, 2].reduce(
        (s, c) => s + (data[p + c] - background.data[p + c] - shift[c]) ** 2,
        0
      ) / 3
    );
    if (delta > settings.threshold) {
      mask[i] = 1;
      changed++;
    }
  }
  const detections: Detection[] = [],
    occluders: Rect[] = [];
  const queue = new Int32Array(size);
  for (let origin = 0; origin < size; origin++) {
    if (mask[origin] !== 1) continue;
    let head = 0,
      tail = 1,
      sumX = 0,
      sumY = 0;
    let minX = width,
      minY = height,
      maxX = 0,
      maxY = 0;
    const colors = [0, 0, 0];
    queue[0] = origin;
    mask[origin] = 2;
    while (head < tail) {
      const index = queue[head++],
        x = index % width,
        y = Math.floor(index / width);
      minX = Math.min(x, minX);
      minY = Math.min(y, minY);
      maxX = Math.max(x, maxX);
      maxY = Math.max(y, maxY);
      sumX += x;
      sumY += y;
      for (let c = 0; c < 3; c++) colors[c] += data[index * 4 + c];
      for (const neighbor of [
        x > 0 ? index - 1 : -1,
        x + 1 < width ? index + 1 : -1,
        y > 0 ? index - width : -1,
        y + 1 < height ? index + width : -1,
      ]) {
        if (neighbor >= 0 && mask[neighbor] === 1) {
          mask[neighbor] = 2;
          queue[tail++] = neighbor;
        }
      }
    }
    const w = maxX - minX + 1,
      h = maxY - minY + 1;
    const rect = {
      x: minX / width,
      y: minY / height,
      w: w / width,
      h: h / height,
    };
    if (tail > size * settings.maxAreaRatio) {
      occluders.push(rect);
      continue;
    }
    if (
      tail < settings.minPixels ||
      tail / (w * h) < 0.4 ||
      w / h > 4.5 ||
      h / w > 4.5
    )
      continue;
    detections.push({
      rect,
      x: sumX / tail / width,
      y: sumY / tail / height,
      area: tail / size,
      aspectRatio: Math.max(w / h, h / w),
      color: colors.map((c) => c / tail / 255) as [number, number, number],
    });
  }
  return {
    detections: detections.slice(0, 100),
    occluders,
    changedRatio: changed / size,
    unstable:
      changed / size > 0.28 ||
      detections.length > 100 ||
      shift.some((s) => Math.abs(s) > 65),
  };
}
