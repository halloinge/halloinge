export type SharedPoint = { x: number; y: number };

export function readSharedPoint(message: Record<string, unknown>, sharingTab: boolean, active: boolean): SharedPoint | null {
  const { type, x, y } = message;
  if (!sharingTab || !active || type !== "remote-control.point" ||
      typeof x !== "number" || typeof y !== "number" ||
      !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) return null;
  return { x, y };
}
