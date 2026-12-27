import { paintingOperationId, isPaintingSessionMessage, type SharedPaintingStroke } from "./paintingProtocol";
import { PAINT_COLORS } from "./paintingModel";

export type ColoringHistories = Record<string, Record<string, string>[]>;
export type PaintingDraft = {
  strokes: SharedPaintingStroke[];
  clearedStrokes: SharedPaintingStroke[];
  coloringHistories: ColoringHistories;
};
export const PAINTING_DRAFT_KEY = "avatarmediki.painting-draft.v1";
export const emptyPaintingDraft = (): PaintingDraft => ({ strokes: [], clearedStrokes: [], coloringHistories: {} });

export function readPaintingDraft(storage: Pick<Storage, "getItem">): PaintingDraft {
  try {
    const value = JSON.parse(storage.getItem(PAINTING_DRAFT_KEY) || "null");
    const strokesValid = (strokes: unknown): strokes is SharedPaintingStroke[] =>
      Array.isArray(strokes) && strokes.every(stroke => {
        if (!stroke || !Array.isArray(stroke.points) || !stroke.points.length) return false;
        // Local strokes may exceed the network protocol's per-message limit.
        // Validate all points in bounded chunks without discarding a long drawing.
        for (let offset = 0; offset < stroke.points.length; offset += 4096) {
          if (!isPaintingSessionMessage({
            type: "painting-session.stroke",
            sessionId: "draft",
            stroke: { ...stroke, points: stroke.points.slice(offset, offset + 4096) },
          })) return false;
        }
        return true;
      });
    if (!value || !strokesValid(value.strokes) || !strokesValid(value.clearedStrokes) ||
        !value.coloringHistories || typeof value.coloringHistories !== "object" || Array.isArray(value.coloringHistories)) return emptyPaintingDraft();
    for (const history of Object.values(value.coloringHistories)) {
      if (!Array.isArray(history) || !history.length || !history.every(fills =>
        fills && typeof fills === "object" && !Array.isArray(fills) &&
        Object.values(fills).every(color => PAINT_COLORS.some(entry => entry.value === color)))) return emptyPaintingDraft();
    }
    return value;
  } catch {
    return emptyPaintingDraft();
  }
}

export function savePaintingDraft(storage: Pick<Storage, "setItem">, draft: PaintingDraft): boolean {
  try {
    storage.setItem(PAINTING_DRAFT_KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function restoreClearedStrokes(strokes: readonly SharedPaintingStroke[], clearedThrough: string | null) {
  let after = clearedThrough || "";
  return strokes.map(stroke => {
    const id = paintingOperationId([after, stroke.id]);
    after = id;
    return { ...stroke, id };
  });
}
