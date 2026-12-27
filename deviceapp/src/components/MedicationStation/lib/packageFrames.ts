import type { PixelFrame } from "./detector";
import type { Rect } from "@/lib/medicationStationSchema";
export const PACKAGE_CROP: Rect = { x: 0.15, y: 0.15, w: 0.7, h: 0.7 };
export type FrameQuality = {
  sharpness: number;
  contrast: number;
  brightness: number;
  usable: boolean;
  fingerprint: number[];
};

/** Small luminance image: eligibility heuristic, not a measure of OCR correctness. */
export function packageFrameQuality(frame: PixelFrame): FrameQuality {
  const { width, height, data } = frame;
  const gray = new Float32Array(width * height);
  let sum = 0,
    sum2 = 0,
    edges = 0;
  for (let i = 0; i < gray.length; i++) {
    const v =
      data[4 * i] * 0.299 + data[4 * i + 1] * 0.587 + data[4 * i + 2] * 0.114;
    gray[i] = v;
    sum += v;
    sum2 += v * v;
  }
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const laplacian =
        4 * gray[i] -
        gray[i - 1] -
        gray[i + 1] -
        gray[i - width] -
        gray[i + width];
      edges += laplacian * laplacian;
    }
  const brightness = sum / gray.length;
  const contrast = Math.sqrt(
    Math.max(0, sum2 / gray.length - brightness * brightness)
  );
  const sharpness = edges / Math.max(1, (width - 2) * (height - 2));
  const fingerprint = Array.from({ length: 192 }, (_, i) => {
    const x = Math.min(width - 1, Math.floor((((i % 16) + 0.5) * width) / 16));
    const y = Math.min(
      height - 1,
      Math.floor(((Math.floor(i / 16) + 0.5) * height) / 12)
    );
    return Math.round(gray[y * width + x]);
  });
  return {
    sharpness,
    contrast,
    brightness,
    usable:
      contrast >= 12 && sharpness >= 45 && brightness > 25 && brightness < 245,
    fingerprint,
  };
}
export function frameDifference(a: number[], b: number[]) {
  if (!a.length || a.length !== b.length) return Infinity;
  return a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
}
export type PackageFrame = {
  image: string;
  capturedAt: number;
  sourceVersion: number;
  quality: FrameQuality;
  pixels: ImageData;
};
export function choosePackageFrames(frames: PackageFrame[], maximum = 3) {
  const usable = frames
    .filter((f) => f.quality.usable)
    .sort((a, b) => b.quality.sharpness - a.quality.sharpness);
  const chosen: PackageFrame[] = [];
  for (const frame of usable) {
    if (chosen.length >= maximum) break;
    if (
      !chosen.length ||
      chosen.every(
        (f) =>
          frameDifference(f.quality.fingerprint, frame.quality.fingerprint) > 3
      )
    )
      chosen.push(frame);
  }
  return chosen.sort((a, b) => a.capturedAt - b.capturedAt);
}
