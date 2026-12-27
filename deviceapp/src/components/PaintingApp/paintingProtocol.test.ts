import assert from "node:assert/strict";
import test from "node:test";
import {
  EMPTY_PAINTING_SESSION,
  isPaintingSessionMessage,
  reducePaintingSession,
  type PaintingSessionMessage,
  type PaintingSessionState,
  type SharedPaintingStroke,
} from "./paintingProtocol";

const sessionId = "1700000000000-session";
const stroke = {
  id: "1700000000001-stroke",
  color: "#e84d5b" as const,
  size: "medium" as const,
  points: [
    { x: 0.1, y: 0.2 },
    { x: 0.8, y: 0.9 },
  ],
};

test("validates bounded painting session messages", () => {
  assert.equal(
    isPaintingSessionMessage({
      type: "painting-session.stroke",
      sessionId,
      stroke,
    }),
    true,
  );
  assert.equal(
    isPaintingSessionMessage({
      type: "painting-session.stroke",
      sessionId,
      stroke: { ...stroke, color: "javascript:alert(1)" },
    }),
    false,
  );
  assert.equal(
    isPaintingSessionMessage({
      type: "painting-session.stroke",
      sessionId,
      stroke: { ...stroke, points: [{ x: 2, y: 0.5 }] },
    }),
    false,
  );
});

test("applies strokes, removals and clearing deterministically", () => {
  const messages: PaintingSessionMessage[] = [
    { type: "painting-session.start", sessionId },
    { type: "painting-session.stroke", sessionId, stroke },
    {
      type: "painting-session.remove",
      sessionId,
      operationId: "1700000000002-remove",
      strokeId: stroke.id,
    },
  ];
  const removed = messages.reduce(reducePaintingSession, EMPTY_PAINTING_SESSION);
  assert.equal(removed.active, true);
  assert.deepEqual(removed.strokes, []);

  const lateStroke = reducePaintingSession(removed, {
    type: "painting-session.stroke",
    sessionId,
    stroke,
  });
  assert.deepEqual(lateStroke.strokes, []);

  const cleared = reducePaintingSession(
    reducePaintingSession(EMPTY_PAINTING_SESSION, {
      type: "painting-session.start",
      sessionId,
    }),
    {
      type: "painting-session.clear",
      sessionId,
      operationId: "1700000000003-clear",
    },
  );
  assert.deepEqual(
    reducePaintingSession(cleared, {
      type: "painting-session.stroke",
      sessionId,
      stroke,
    }).strokes,
    [],
  );
});

test("the same active session is not reset by a repeated start message", () => {
  const started = reducePaintingSession(EMPTY_PAINTING_SESSION, {
    type: "painting-session.start",
    sessionId,
  });
  const painted = reducePaintingSession(started, {
    type: "painting-session.stroke",
    sessionId,
    stroke,
  });
  assert.equal(
    reducePaintingSession(painted, {
      type: "painting-session.start",
      sessionId,
    }),
    painted,
  );
});

test("concurrent strokes converge to the same layer order", () => {
  const secondStroke = {
    ...stroke,
    id: "1700000000002-stroke",
    color: "#4d8fe8" as const,
  };
  const started = reducePaintingSession(EMPTY_PAINTING_SESSION, {
    type: "painting-session.start",
    sessionId,
  });
  const add = (
    current: PaintingSessionState,
    nextStroke: SharedPaintingStroke,
  ) =>
    reducePaintingSession(current, {
      type: "painting-session.stroke",
      sessionId,
      stroke: nextStroke,
    });

  assert.deepEqual(
    add(add(started, stroke), secondStroke).strokes,
    add(add(started, secondStroke), stroke).strokes,
  );
});
