export const PAINT_COLORS = [
  { id: "red", label: "Rot", value: "#e84d5b" },
  { id: "orange", label: "Orange", value: "#f58b3a" },
  { id: "yellow", label: "Gelb", value: "#f2c84b" },
  { id: "green", label: "Grün", value: "#50a96b" },
  { id: "blue", label: "Blau", value: "#4d8fe8" },
  { id: "purple", label: "Lila", value: "#916fd4" },
  { id: "pink", label: "Rosa", value: "#ed7fac" },
  { id: "brown", label: "Braun", value: "#9a6547" },
  { id: "black", label: "Schwarz", value: "#27313d" },
] as const;

export type PaintColor = (typeof PAINT_COLORS)[number];
export type PaintColorId = PaintColor["id"];

export const BRUSH_SIZES = [
  { id: "small", label: "Fein", ratio: 0.012 },
  { id: "medium", label: "Mittel", ratio: 0.025 },
  { id: "large", label: "Breit", ratio: 0.045 },
] as const;

export type BrushSizeId = (typeof BRUSH_SIZES)[number]["id"];

export type NormalizedPoint = {
  x: number;
  y: number;
};

export type PaintStroke = {
  color: string;
  size: BrushSizeId;
  points: NormalizedPoint[];
};

type RectLike = Pick<DOMRect, "left" | "top" | "width" | "height">;

function clamp(value: number) {
  return Math.max(0, Math.min(1, value));
}

export function normalizedPoint(
  clientX: number,
  clientY: number,
  bounds: RectLike,
): NormalizedPoint {
  if (bounds.width <= 0 || bounds.height <= 0) return { x: 0, y: 0 };
  return {
    x: clamp((clientX - bounds.left) / bounds.width),
    y: clamp((clientY - bounds.top) / bounds.height),
  };
}

export function brushWidth(
  size: BrushSizeId,
  width: number,
  height: number,
) {
  const brush = BRUSH_SIZES.find((entry) => entry.id === size) || BRUSH_SIZES[1];
  return Math.max(3, Math.min(width, height) * brush.ratio);
}

export function artworkFilename(mode: "free" | "coloring", now = new Date()) {
  const date = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
  const time = [
    String(now.getHours()).padStart(2, "0"),
    String(now.getMinutes()).padStart(2, "0"),
  ].join("-");
  return `Hallo Inge-${mode === "free" ? "Bild" : "Ausmalbild"}-${date}-${time}.png`;
}

