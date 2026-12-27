import React from "react";
import type { MediaPipeDetails } from "./intakePreviews";

const fingers = [[0, 1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
const outline = "#172c38";
export default React.memo(function MediaPipeOverlay({ details, handColors = {} }: { details?: MediaPipeDetails; handColors?: Record<number, string> }) {
  if (details?.status !== "ready") return null;
  return <g strokeLinecap="round" strokeLinejoin="round">
    {details.faces.map((face, index) => <g key={`face-${index}`}>
      <title>Mit MediaPipe erkannte Gesichtskonturen</title>
      {face.contours.map((contour, i) => {
        const points = contour.points.map(p => `${p.x},${p.y}`).join(" ");
        return <g key={i} fill="none">
          <polyline points={points} stroke={outline} strokeWidth={2.6} />
          <polyline points={points} stroke={contour.kind === "lips" ? "#ff8faa" : "#f5fbff"} strokeWidth={1.1} />
        </g>;
      })}
    </g>)}
    {details.hands.map((hand, index) => {
      const color = handColors[index] ?? (hand.side === "left" ? "#42d5df" : hand.side === "right" ? "#ffb25e" : "#fff");
      const palmWidth = Math.hypot(hand.points[5].x - hand.points[17].x, hand.points[5].y - hand.points[17].y);
      const scale = Math.max(0.65, Math.min(2, palmWidth / 18));
      return <g key={`hand-${index}`}>
        <title>Mit MediaPipe erkannte Fingerpunkte</title>
        <polygon points={[0, 5, 9, 13, 17].map(i => `${hand.points[i].x},${hand.points[i].y}`).join(" ")}
          fill={color} fillOpacity={0.32} stroke={outline} strokeWidth={3 * scale} />
        <polygon points={[0, 5, 9, 13, 17].map(i => `${hand.points[i].x},${hand.points[i].y}`).join(" ")}
          fill="none" stroke={color} strokeWidth={1.5 * scale} />
        {fingers.map((finger, i) => {
          const points = finger.map(i => `${hand.points[i].x},${hand.points[i].y}`).join(" ");
          return <g key={i} fill="none">
            <polyline points={points} stroke={outline} strokeWidth={3.8 * scale} />
            <polyline points={points} stroke={color} strokeWidth={2 * scale} />
          </g>;
        })}
        {hand.points.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={(i > 0 && i % 4 === 0 ? 1.6 : 0.9) * scale}
          fill={i > 0 && i % 4 === 0 ? "#fff" : color} stroke={outline} strokeWidth={0.5} />)}
      </g>;
    })}
  </g>;
});
