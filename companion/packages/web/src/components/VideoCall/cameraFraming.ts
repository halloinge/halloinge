export type CameraFraming = {
  mode: "room" | "group" | "person" | "manual";
  zoom: number;
  x: number;
  y: number;
};
export const ROOM_FRAMING: CameraFraming = {
  mode: "room",
  zoom: 1,
  x: 0.5,
  y: 0.5,
};
export function parseCameraFraming(value: unknown): CameraFraming | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (Object.keys(v).some((k) => !["mode", "zoom", "x", "y"].includes(k)))
    return null;
  if (!["room", "group", "person", "manual"].includes(String(v.mode)))
    return null;
  if (
    ![v.zoom, v.x, v.y].every(
      (n) => typeof n === "number" && Number.isFinite(n)
    )
  )
    return null;
  if (
    (v.zoom as number) < 1 ||
    (v.zoom as number) > 3 ||
    (v.x as number) < 0 ||
    (v.x as number) > 1 ||
    (v.y as number) < 0 ||
    (v.y as number) > 1
  )
    return null;
  return {
    mode: v.mode as CameraFraming["mode"],
    zoom: v.zoom as number,
    x: v.x as number,
    y: v.y as number,
  };
}
export function cameraCrop(
  width: number,
  height: number,
  framing: CameraFraming
) {
  const zoom = framing.mode === "room" ? 1 : framing.zoom;
  const w = width / zoom,
    h = height / zoom;
  return {
    x: Math.max(0, Math.min(width - w, framing.x * width - w / 2)),
    y: Math.max(0, Math.min(height - h, framing.y * height - h / 2)),
    width: w,
    height: h,
  };
}
