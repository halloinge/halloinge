import React from "react";
import type { PreviewDetection, PreviewKeypoint, MediaPipeDetails } from "./intakePreviews";

import MediaPipeOverlay from "./MediaPipeOverlay";
import { combinePoseDetails, bodyColors, visiblePoint } from "./combinedPose";

type Point = NonNullable<PreviewKeypoint>;
const outline = "#172c38";
const leftColor = bodyColors.left;
const rightColor = bodyColors.right;
const limbs: Array<[number, number, string]> = [
  [5, 7, leftColor], [7, 9, leftColor], [6, 8, rightColor], [8, 10, rightColor],
  [5, 11, leftColor], [6, 12, rightColor],
  [11, 13, leftColor], [13, 15, leftColor], [12, 14, rightColor], [14, 16, rightColor],
];
const joints = [5, 6, 7, 8, 11, 12, 13, 14, 15, 16];
const pointIsVisible = visiblePoint;
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const midpoint = (a: Point, b: Point): Point => ({
  x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, confidence: Math.min(a.confidence, b.confidence),
});

// Contours are display aids around the measured joints, not a body segmentation.
function Limb({ from, to, color, width }: { from: Point; to: Point; color: string; width: number }) {
  const length = distance(from, to);
  if (length < 0.01) return null;
  const uncertain = Math.min(from.confidence, to.confidence) < 0.55;
  if (uncertain) return <g opacity={0.65}>
    <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={outline} strokeWidth={4} />
    <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={color} strokeWidth={2} strokeDasharray="4 4" />
  </g>;
  const radius = Math.min(width / 2, length / 5);
  const nx = -(to.y - from.y) / length;
  const ny = (to.x - from.x) / length;
  const tip = radius * 0.72;
  return <path d={`M ${from.x + nx * radius} ${from.y + ny * radius}
    L ${to.x + nx * tip} ${to.y + ny * tip}
    Q ${to.x + (to.x - from.x) / length * tip} ${to.y + (to.y - from.y) / length * tip} ${to.x - nx * tip} ${to.y - ny * tip}
    L ${from.x - nx * radius} ${from.y - ny * radius}
    Q ${from.x - (to.x - from.x) / length * radius} ${from.y - (to.y - from.y) / length * radius} ${from.x + nx * radius} ${from.y + ny * radius} Z`}
    fill={color} fillOpacity={0.85} stroke={outline} strokeWidth={1.2} />;
}

function Body({ keypoints, hands, face, neckTarget }: ReturnType<typeof combinePoseDetails>["bodies"][number]) {
  const points = keypoints.map((point) => pointIsVisible(point) ? point : null);
  const [nose, , , , , leftShoulder, rightShoulder, , , leftWrist, rightWrist, leftHip, rightHip] = points;
  const shoulderSpan = leftShoulder && rightShoulder ? distance(leftShoulder, rightShoulder) : 0;
  const hipSpan = leftHip && rightHip ? distance(leftHip, rightHip) : 0;
  const scale = Math.max(0.65, Math.min(2.4, (shoulderSpan || hipSpan || 60) / 60));
  const neck = leftShoulder && rightShoulder ? midpoint(leftShoulder, rightShoulder) : null;
  const torso = leftShoulder && rightShoulder && leftHip && rightHip
    && [leftShoulder, rightShoulder, leftHip, rightHip].every((p) => p.confidence >= 0.55);
  return <g strokeLinecap="round" strokeLinejoin="round">
    {torso && <path d={`M ${leftShoulder.x} ${leftShoulder.y} L ${rightShoulder.x} ${rightShoulder.y}
      Q ${(rightShoulder.x + rightHip.x) / 2 - (rightShoulder.x - leftShoulder.x) * 0.06} ${(rightShoulder.y + rightHip.y) / 2} ${rightHip.x} ${rightHip.y}
      L ${leftHip.x} ${leftHip.y}
      Q ${(leftShoulder.x + leftHip.x) / 2 + (rightShoulder.x - leftShoulder.x) * 0.06} ${(leftShoulder.y + leftHip.y) / 2} ${leftShoulder.x} ${leftShoulder.y} Z`}
      fill="#e5f4f7" fillOpacity={0.22} />}
    {nose && neck && <Limb from={neck} to={neckTarget ?? {
      ...nose, x: nose.x + (neck.x - nose.x) * 0.3, y: nose.y + (neck.y - nose.y) * 0.3,
    }} color="#f5fbff" width={7 * scale} />}
    {limbs.map(([a, b, color]) => {
      const from = points[a], to = points[b];
      const torsoEdge = (a === 5 && b === 11) || (a === 6 && b === 12);
      return from && to ? <Limb key={`${a}-${b}`} from={from} to={to} color={color} width={(torsoEdge ? 4 : a === 7 || a === 8 ? 8 : a === 13 || a === 14 ? 9 : 11) * scale} /> : null;
    })}
    {[[5, 6], [11, 12]].map(([a, b]) => {
      const from = points[a], to = points[b];
      return from && to ? <Limb key={`${a}-${b}`} from={from} to={to} color="#f5fbff" width={4 * scale} /> : null;
    })}
    {nose && face < 0 && <g opacity={nose.confidence < 0.55 ? 0.65 : 1}>
      <ellipse cx={nose.x} cy={nose.y - 2 * scale} rx={9 * scale} ry={12 * scale}
        fill={outline} fillOpacity={0.65} stroke={outline} strokeWidth={4}
        strokeDasharray={nose.confidence < 0.55 ? "4 4" : undefined} />
      <ellipse cx={nose.x} cy={nose.y - 2 * scale} rx={9 * scale} ry={12 * scale}
        fill="none" stroke="#f5fbff" strokeWidth={1.8} strokeDasharray={nose.confidence < 0.55 ? "4 4" : undefined} />
    </g>}
    {joints.map((index) => {
      const point = points[index];
      return point && <circle key={index} cx={point.x} cy={point.y} r={3 * scale}
        fill={point.confidence >= 0.55 ? "#f5fbff" : outline} stroke={index % 2 ? leftColor : rightColor}
        strokeWidth={1.5} opacity={point.confidence < 0.55 ? 0.65 : 1} />;
    })}
    {([ [leftWrist, leftColor, "Linkes Handgelenk", 9], [rightWrist, rightColor, "Rechtes Handgelenk", 10] ] as const).map(([point, color, label, wrist]) =>
      point && hands[wrist] === undefined && <g key={label} opacity={point.confidence < 0.55 ? 0.65 : 1}>
        <title>{label} · Handmarkierung, keine erkannten Finger</title>
        <circle cx={point.x} cy={point.y} r={8 * scale} fill={outline} fillOpacity={0.85} stroke={outline} strokeWidth={2} />
        <circle cx={point.x} cy={point.y} r={7 * scale} fill="none" stroke={color} strokeWidth={2}
          strokeDasharray={point.confidence < 0.55 ? "3 3" : undefined} />
        <circle cx={point.x} cy={point.y} r={1.8 * scale} fill="#fff" />
      </g>
    )}
  </g>;
}

export default React.memo(function PreviewSkeleton({ detections, details }: { detections: PreviewDetection[]; details?: MediaPipeDetails }) {
  const { bodies, handColors } = React.useMemo(() => combinePoseDetails(detections, details), [detections, details]);
  return <>{bodies.map((body, index) => <Body key={index} {...body} />)}
    <MediaPipeOverlay details={details} handColors={handColors} />
  </>;
});
