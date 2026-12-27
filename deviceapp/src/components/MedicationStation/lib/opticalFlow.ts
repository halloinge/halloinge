import type { PixelFrame } from "./detector";
import type { Rect } from "@/lib/medicationStationSchema";

type Gray = { width: number; height: number; data: Float32Array };
type Point = { x: number; y: number };
export type Pyramid = Gray[];
const PATCH = 3;

/** Bilinear sampling avoids jumps caused by rounding tiny objects to whole pixels. */
function sample(image: Gray, x: number, y: number) {
  const ix = Math.floor(x),
    iy = Math.floor(y),
    fx = x - ix,
    fy = y - iy;
  const i = iy * image.width + ix;
  return (
    (image.data[i] * (1 - fx) + image.data[i + 1] * fx) * (1 - fy) +
    (image.data[i + image.width] * (1 - fx) +
      image.data[i + image.width + 1] * fx) *
      fy
  );
}
function fits(image: Gray, p: Point, margin = PATCH + 2) {
  return (
    p.x >= margin &&
    p.y >= margin &&
    p.x < image.width - margin &&
    p.y < image.height - margin
  );
}
export function pyramid(frame: PixelFrame): Pyramid {
  const data = new Float32Array(frame.width * frame.height);
  for (let i = 0; i < data.length; i++)
    data[i] =
      0.299 * frame.data[i * 4] +
      0.587 * frame.data[i * 4 + 1] +
      0.114 * frame.data[i * 4 + 2];
  const images = [{ width: frame.width, height: frame.height, data }];
  for (let level = 1; level < 3; level++) {
    const prev = images[level - 1],
      width = Math.floor(prev.width / 2),
      height = Math.floor(prev.height / 2);
    const next = new Float32Array(width * height);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = 2 * y * prev.width + 2 * x;
        next[y * width + x] =
          (prev.data[i] +
            prev.data[i + 1] +
            prev.data[i + prev.width] +
            prev.data[i + prev.width + 1]) /
          4;
      }
    images.push({ width, height, data: next });
  }
  return images;
}

// Inverse-compositional pyramidal Lucas–Kanade; each point must also return to
// its origin when tracking backwards. Visibility is never inferred across gaps.
function follow(a: Pyramid, b: Pyramid, point: Point): Point | null {
  let dx = 0,
    dy = 0;
  for (let level = a.length - 1; level >= 0; level--) {
    dx *= 2;
    dy *= 2;
    const before = a[level],
      after = b[level],
      factor = 2 ** level;
    const p = { x: point.x / factor, y: point.y / factor };
    if (!fits(before, p)) return null;
    let xx = 0,
      xy = 0,
      yy = 0;
    const patch: Array<{
      x: number;
      y: number;
      value: number;
      gx: number;
      gy: number;
    }> = [];
    for (let y = -PATCH; y <= PATCH; y++)
      for (let x = -PATCH; x <= PATCH; x++) {
        const px = p.x + x,
          py = p.y + y;
        const gx =
          (sample(before, px + 1, py) - sample(before, px - 1, py)) / 2;
        const gy =
          (sample(before, px, py + 1) - sample(before, px, py - 1)) / 2;
        patch.push({ x: px, y: py, value: sample(before, px, py), gx, gy });
        xx += gx * gx;
        xy += gx * gy;
        yy += gy * gy;
      }
    const det = xx * yy - xy * xy;
    if (det < 1 || (xx + yy - Math.hypot(xx - yy, 2 * xy)) / 98 < 2)
      return null;
    for (let iteration = 0; iteration < 15; iteration++) {
      if (!fits(after, { x: p.x + dx, y: p.y + dy })) return null;
      let bx = 0,
        by = 0;
      // Subtract a bounded exposure offset before solving the local motion.
      const offset = Math.max(
        -20,
        Math.min(
          20,
          patch.reduce(
            (sum, v) => sum + sample(after, v.x + dx, v.y + dy) - v.value,
            0
          ) / patch.length
        )
      );
      for (const v of patch) {
        const error = v.value - sample(after, v.x + dx, v.y + dy) + offset;
        bx += v.gx * error;
        by += v.gy * error;
      }
      const sx = (yy * bx - xy * by) / det,
        sy = (xx * by - xy * bx) / det;
      if (!Number.isFinite(sx + sy) || Math.hypot(sx, sy) > 5) return null;
      dx += sx;
      dy += sy;
      if (sx * sx + sy * sy < 0.0009) break;
    }
  }
  return { x: point.x + dx, y: point.y + dy };
}
function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}
export function objectFlow(before: Pyramid, after: Pyramid, rect: Rect) {
  const image = before[0],
    points: Array<Point & { score: number }> = [];
  // Spread high-gradient corners over the selected object, not the surrounding scene.
  for (
    let y = rect.y * image.height + 2;
    y < (rect.y + rect.h) * image.height - 2;
    y += 2
  )
    for (
      let x = rect.x * image.width + 2;
      x < (rect.x + rect.w) * image.width - 2;
      x += 2
    ) {
      if (!fits(image, { x, y })) continue;
      let xx = 0,
        xy = 0,
        yy = 0;
      for (let v = -2; v <= 2; v++)
        for (let u = -2; u <= 2; u++) {
          const gx =
            sample(image, x + u + 1, y + v) - sample(image, x + u - 1, y + v);
          const gy =
            sample(image, x + u, y + v + 1) - sample(image, x + u, y + v - 1);
          xx += gx * gx;
          xy += gx * gy;
          yy += gy * gy;
        }
      const score = xx + yy - Math.hypot(xx - yy, 2 * xy);
      if (score > 200) points.push({ x, y, score });
    }
  points.sort((a, b) => b.score - a.score);
  const selected: Point[] = [];
  for (const p of points) {
    if (selected.every((q) => Math.hypot(p.x - q.x, p.y - q.y) >= 4))
      selected.push(p);
    if (selected.length === 12) break;
  }
  const flows: Array<{ from: Point; to: Point; dx: number; dy: number }> = [];
  for (const p of selected) {
    const q = follow(before, after, p);
    if (!q) continue;
    const back = follow(after, before, q);
    if (!back || Math.hypot(back.x - p.x, back.y - p.y) > 0.8) continue;
    flows.push({ from: p, to: q, dx: q.x - p.x, dy: q.y - p.y });
  }
  if (flows.length < 3 || flows.length < selected.length * 0.5) return null;
  const dx = median(flows.map((p) => p.dx)),
    dy = median(flows.map((p) => p.dy));
  const inliers = flows.filter((p) => Math.hypot(p.dx - dx, p.dy - dy) < 1.5);
  if (inliers.length < 3 || inliers.length < selected.length * 0.5) return null;
  if (
    Math.hypot(dx, dy) > Math.max(rect.w * image.width, rect.h * image.height)
  )
    return null;
  return {
    dx: median(inliers.map((p) => p.dx)) / image.width,
    dy: median(inliers.map((p) => p.dy)) / image.height,
  };
}
