import assert from "node:assert/strict";
import test from "node:test";
import { emptyPaintingDraft, readPaintingDraft, savePaintingDraft, type PaintingDraft } from "./paintingDraft";

test("restores drawings, a cleared picture and coloring undo history after reopening", () => {
  let stored: string | null = null;
  const storage = { getItem: () => stored, setItem: (_: string, value: string) => { stored = value; } };
  const stroke = { id: "1700000000001-test", color: "#e84d5b", size: "medium" as const, points: [{ x: 0.1, y: 0.2 }] };
  const draft: PaintingDraft = { strokes: [stroke], clearedStrokes: [stroke], coloringHistories: { flower: [{}, { petal: "#e84d5b" }, {}] } };
  assert.equal(savePaintingDraft(storage, draft), true);
  assert.deepEqual(readPaintingDraft(storage), draft);
});

test("invalid or unavailable storage leaves painting usable", () => {
  for (const value of [null, "broken json", '{"strokes":[]}', JSON.stringify({ strokes: [{ points: [] }], clearedStrokes: [], coloringHistories: {} })]) {
    assert.deepEqual(readPaintingDraft({ getItem: () => value }), emptyPaintingDraft());
  }
  assert.deepEqual(readPaintingDraft({ getItem: () => { throw new Error("blocked"); } }), emptyPaintingDraft());
  assert.equal(savePaintingDraft({ setItem: () => { throw new Error("quota"); } }, emptyPaintingDraft()), false);
});

test("restored shared strokes survive the clear watermark without duplicate strokes", async () => {
  const { restoreClearedStrokes } = await import("./paintingDraft");
  const { EMPTY_PAINTING_SESSION, reducePaintingSession } = await import("./paintingProtocol");
  const stroke = { id: "1700000000001-stroke", color: "#e84d5b", size: "medium" as const, points: [{ x: 0.2, y: 0.3 }] };
  let session = reducePaintingSession(EMPTY_PAINTING_SESSION, { type: "painting-session.start", sessionId: "test" });
  session = reducePaintingSession(session, { type: "painting-session.stroke", sessionId: "test", stroke });
  session = reducePaintingSession(session, { type: "painting-session.clear", sessionId: "test", operationId: "1700000000002-clear" });
  const restored = restoreClearedStrokes([stroke], session.clearedThrough);
  assert.notEqual(restored[0].id, stroke.id);
  session = reducePaintingSession(session, { type: "painting-session.stroke", sessionId: "test", stroke: restored[0] });
  assert.equal(session.strokes.length, 1);
  assert.deepEqual(session.strokes[0].points, stroke.points);
  const duplicate = reducePaintingSession(session, { type: "painting-session.stroke", sessionId: "test", stroke: restored[0] });
  assert.equal(duplicate.strokes.length, 1);
});

test("local drafts retain long strokes beyond the network message limit", () => {
  const draft = { ...emptyPaintingDraft(), strokes: [{ id: "long-stroke", color: "#e84d5b", size: "medium", points: Array.from({ length: 5000 }, () => ({ x: 0.5, y: 0.5 })) }] };
  assert.equal(readPaintingDraft({ getItem: () => JSON.stringify(draft) }).strokes[0].points.length, 5000);
  draft.strokes[0].points[4999].x = 2;
  assert.deepEqual(readPaintingDraft({ getItem: () => JSON.stringify(draft) }), emptyPaintingDraft());
});
