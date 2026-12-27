import type { DetailPoint, MediaPipeDetails, PreviewDetection, PreviewKeypoint } from "./intakePreviews";

export const bodyColors = { left: "#42d5df", right: "#ffb25e" };
export const visiblePoint = (p: PreviewKeypoint | undefined): p is NonNullable<PreviewKeypoint> =>
  !!p && [p.x, p.y, p.confidence].every(Number.isFinite) && p.confidence >= 0.3;
const distance = (a: DetailPoint, b: DetailPoint) => Math.hypot(a.x - b.x, a.y - b.y);

// Display-only association. Stored measurements and evidence remain unchanged.
// Match spatially: handedness can differ between mirrored cameras and models.
export function combinePoseDetails(detections: PreviewDetection[], details?: MediaPipeDetails) {
  const bodies = detections.map(d => ({ keypoints: d.keypoints.map(p => visiblePoint(p) ? { ...p } : null),
    hands: {} as Record<number, number>, face: -1, neckTarget: null as PreviewKeypoint }));
  const handColors: Record<number, string> = {};
  if (details?.status !== "ready") return { bodies, handColors };
  const candidates: Array<{ body: number; wrist: number; hand: number; distance: number }> = [];
  bodies.forEach((body, index) => {
    for (const wrist of [9, 10]) {
      const point = body.keypoints[wrist];
      const elbow = body.keypoints[wrist - 2];
      if (!point || !elbow) continue;
      const threshold = Math.max(6, Math.min(24, distance(point, elbow) * 0.4));
      details.hands.forEach((hand, h) => {
        const measuredWrist = hand.points[0];
        if (measuredWrist && distance(point, measuredWrist) <= threshold)
          candidates.push({ body: index, wrist, hand: h, distance: distance(point, measuredWrist) });
      });
    }
  });
  const usedHands = new Set<number>();
  for (const c of candidates.sort((a, b) => a.distance - b.distance)) {
    const body = bodies[c.body];
    if (usedHands.has(c.hand) || body.hands[c.wrist] !== undefined) continue;
    // Crossed/overlapping wrists: leave ambiguous joints separate rather than
    // attaching one person's hand to another person's arm.
    const ambiguous = candidates.some(other => other !== c &&
      (other.hand === c.hand || (other.body === c.body && other.wrist === c.wrist)) &&
      other.distance <= c.distance * 1.25 + 1);
    if (ambiguous) continue;
    body.hands[c.wrist] = c.hand;
    usedHands.add(c.hand);
    body.keypoints[c.wrist] = { ...details.hands[c.hand].points[0], confidence: body.keypoints[c.wrist]!.confidence };
    handColors[c.hand] = c.wrist === 9 ? bodyColors.left : bodyColors.right;
  }
  details.faces.forEach((face, faceIndex) => {
    const oval = face.contours.find(c => c.kind === "face")?.points;
    if (!oval?.length) return;
    const minX = Math.min(...oval.map(p => p.x)), maxX = Math.max(...oval.map(p => p.x));
    const minY = Math.min(...oval.map(p => p.y)), maxY = Math.max(...oval.map(p => p.y));
    const matches = bodies.filter(body => {
      const nose = body.keypoints[0];
      return body.face === -1 && nose && nose.x >= minX && nose.x <= maxX && nose.y >= minY && nose.y <= maxY;
    });
    if (matches.length !== 1) return;
    const body = matches[0];
    body.face = faceIndex;
    const left = body.keypoints[5], right = body.keypoints[6];
    if (!left || !right) return;
    const neck = { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 };
    // Connect to the nearest measured face outline, never through the mouth/nose.
    const chin = oval.reduce((nearest, p) => distance(p, neck) < distance(nearest, neck) ? p : nearest);
    body.neckTarget = { ...chin, confidence: body.keypoints[0]!.confidence };
  });
  return { bodies, handColors };
}
