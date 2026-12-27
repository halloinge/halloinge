import {
  BODY_SKELETON,
  CONF_THRESH,
  LINE_CONF_THRESH,
} from "./videoScan.shared";

type Point = {
  x: number;
  y: number;
};

type Keypoint = Point & {
  confidence: number;
};

type Detection = {
  class_name?: string;
  keypoints?: Array<Keypoint | undefined>;
};

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

const dist = (a: Point, b: Point) => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
};

const loadImageEl = async (src: string) => {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
};

export const anonymizedSvgForDetections = (
  detections: Detection[],
  width: number,
  height: number,
) => {
  const personDets = (detections || []).filter(
    (d) => d?.class_name === "person" && Array.isArray(d?.keypoints),
  );

  const lines: string[] = [];
  const circles: string[] = [];

  for (const det of personDets) {
    const kps = det.keypoints;

    for (const [a, b] of BODY_SKELETON) {
      const pA = kps?.[a];
      const pB = kps?.[b];
      if (!pA || !pB) continue;
      if (
        pA.confidence < LINE_CONF_THRESH ||
        pB.confidence < LINE_CONF_THRESH
      ) {
        continue;
      }

      const avgC = (pA.confidence + pB.confidence) / 2;
      lines.push(
        `<line x1="${pA.x}" y1="${pA.y}" x2="${pB.x}" y2="${
          pB.y
        }" stroke="white" stroke-width="${6 + avgC * 6}" stroke-opacity="${
          0.85 + avgC * 0.15
        }" stroke-linecap="round" />`,
      );
    }

    const headPoints = [0, 1, 2, 3, 4]
      .map((idx) => kps?.[idx])
      .filter((kp): kp is Keypoint =>
        Boolean(kp && kp.confidence > CONF_THRESH),
      );

    if (headPoints.length === 0) continue;

    const sum = headPoints.reduce(
      (acc, kp) => ({
        x: acc.x + kp.x,
        y: acc.y + kp.y,
        confidence: acc.confidence + kp.confidence,
      }),
      { x: 0, y: 0, confidence: 0 },
    );
    const count = headPoints.length;
    const midX = sum.x / count;
    const midY = sum.y / count;
    const avgC = sum.confidence / count;

    const leftEye = kps?.[1];
    const rightEye = kps?.[2];
    const leftEar = kps?.[3];
    const rightEar = kps?.[4];
    const leftShoulder = kps?.[5];
    const rightShoulder = kps?.[6];

    let headRadius = 26;
    if (
      leftEar &&
      rightEar &&
      leftEar.confidence > CONF_THRESH &&
      rightEar.confidence > CONF_THRESH
    ) {
      headRadius = clamp(dist(leftEar, rightEar) * 0.7, 18, 60);
    } else if (
      leftShoulder &&
      rightShoulder &&
      leftShoulder.confidence > CONF_THRESH &&
      rightShoulder.confidence > CONF_THRESH
    ) {
      headRadius = clamp(dist(leftShoulder, rightShoulder) * 0.45, 18, 60);
    }

    circles.push(
      `<circle cx="${midX}" cy="${midY}" r="${headRadius}" fill="white" fill-opacity="1" stroke="white" stroke-width="4" />`,
    );

    const eyeRadius = 5 + avgC * 3;
    const earRadius = 3.5 + avgC * 2;

    if (leftEar && leftEar.confidence > CONF_THRESH) {
      circles.push(
        `<circle cx="${leftEar.x}" cy="${leftEar.y}" r="${earRadius}" fill="white" fill-opacity="0.85" />`,
      );
    }
    if (rightEar && rightEar.confidence > CONF_THRESH) {
      circles.push(
        `<circle cx="${rightEar.x}" cy="${rightEar.y}" r="${earRadius}" fill="white" fill-opacity="0.85" />`,
      );
    }
    if (leftEye && leftEye.confidence > CONF_THRESH) {
      circles.push(
        `<circle cx="${leftEye.x}" cy="${leftEye.y}" r="${eyeRadius}" fill="black" fill-opacity="0.95" />`,
      );
    }
    if (rightEye && rightEye.confidence > CONF_THRESH) {
      circles.push(
        `<circle cx="${rightEye.x}" cy="${rightEye.y}" r="${eyeRadius}" fill="black" fill-opacity="0.95" />`,
      );
    }
  }

  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${lines.join(
    "",
  )}${circles.join("")}</svg>`;
};

export const compositeBaseAndSvgToPng = async (
  baseImageUrl: string,
  svg: string,
  width: number,
  height: number,
) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No 2d context");

  const baseImg = await loadImageEl(baseImageUrl);
  ctx.drawImage(baseImg, 0, 0, canvas.width, canvas.height);

  const svgBlob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const svgUrl = URL.createObjectURL(svgBlob);
  try {
    const svgImg = await loadImageEl(svgUrl);
    ctx.drawImage(svgImg, 0, 0, canvas.width, canvas.height);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }

  return canvas.toDataURL("image/png");
};
