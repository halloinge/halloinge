export const SHARED_PAINT_COLORS = [
  { label: "Rot", value: "#e84d5b" },
  { label: "Orange", value: "#f58b3a" },
  { label: "Gelb", value: "#f2c84b" },
  { label: "Grün", value: "#50a96b" },
  { label: "Blau", value: "#4d8fe8" },
  { label: "Lila", value: "#916fd4" },
  { label: "Rosa", value: "#ed7fac" },
  { label: "Braun", value: "#9a6547" },
  { label: "Schwarz", value: "#27313d" },
] as const;
const BRUSH_SIZES = ["small", "medium", "large"] as const;
const MAX_ID_LENGTH = 128;
const MAX_STROKE_POINTS = 4_096;

export type SharedPaintingStroke = {
  id: string;
  color: (typeof SHARED_PAINT_COLORS)[number]["value"];
  size: (typeof BRUSH_SIZES)[number];
  points: Array<{ x: number; y: number }>;
};

export type PaintingSessionMessage =
  | { type: "painting-session.start"; sessionId: string }
  | { type: "painting-session.stop"; sessionId: string }
  | {
      type: "painting-session.stroke";
      sessionId: string;
      stroke: SharedPaintingStroke;
    }
  | {
      type: "painting-session.remove";
      sessionId: string;
      operationId: string;
      strokeId: string;
    }
  | {
      type: "painting-session.clear";
      sessionId: string;
      operationId: string;
    };

export type PaintingSessionState = {
  active: boolean;
  sessionId: string | null;
  strokes: readonly SharedPaintingStroke[];
  clearedThrough: string | null;
  removedStrokeIds: readonly string[];
};

export const EMPTY_PAINTING_SESSION: PaintingSessionState = {
  active: false,
  sessionId: null,
  strokes: [],
  clearedThrough: null,
  removedStrokeIds: [],
};

function validId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= MAX_ID_LENGTH
  );
}

function validStroke(value: unknown): value is SharedPaintingStroke {
  if (!value || typeof value !== "object") return false;
  const stroke = value as Record<string, unknown>;
  const points = stroke.points;
  return (
    validId(stroke.id) &&
    SHARED_PAINT_COLORS.some(({ value: color }) => color === stroke.color) &&
    BRUSH_SIZES.some((size) => size === stroke.size) &&
    Array.isArray(points) &&
    points.length > 0 &&
    points.length <= MAX_STROKE_POINTS &&
    points.every((point) => {
      if (!point || typeof point !== "object") return false;
      const { x, y } = point as Record<string, unknown>;
      return (
        typeof x === "number" &&
        Number.isFinite(x) &&
        x >= 0 &&
        x <= 1 &&
        typeof y === "number" &&
        Number.isFinite(y) &&
        y >= 0 &&
        y <= 1
      );
    })
  );
}

export function isPaintingSessionMessage(
  value: Record<string, unknown>,
): value is PaintingSessionMessage {
  if (!validId(value.sessionId)) return false;
  if (
    value.type === "painting-session.start" ||
    value.type === "painting-session.stop"
  ) {
    return true;
  }
  if (value.type === "painting-session.stroke") {
    return validStroke(value.stroke);
  }
  if (value.type === "painting-session.remove") {
    return validId(value.operationId) && validId(value.strokeId);
  }
  return (
    value.type === "painting-session.clear" && validId(value.operationId)
  );
}

export function paintingOperationId(after: readonly string[] = []) {
  const latestTimestamp = after.reduce((latest, id) => {
    const parsed = Number(id.slice(0, 13));
    return Number.isFinite(parsed) ? Math.max(latest, parsed) : latest;
  }, 0);
  const timestamp = String(
    Math.max(Date.now(), latestTimestamp > 0 ? latestTimestamp + 1 : 0),
  ).padStart(13, "0");
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : Math.random().toString(16).slice(2);
  return `${timestamp}-${random}`;
}

export function reducePaintingSession(
  current: PaintingSessionState,
  message: PaintingSessionMessage,
): PaintingSessionState {
  if (message.type === "painting-session.start") {
    if (
      current.active &&
      current.sessionId &&
      current.sessionId.localeCompare(message.sessionId) > 0
    ) {
      return current;
    }
    if (current.active && current.sessionId === message.sessionId) return current;
    return {
      active: true,
      sessionId: message.sessionId,
      strokes: [],
      clearedThrough: null,
      removedStrokeIds: [],
    };
  }

  if (!current.active || current.sessionId !== message.sessionId) return current;

  if (message.type === "painting-session.stop") {
    return { ...current, active: false };
  }

  if (message.type === "painting-session.stroke") {
    if (
      current.strokes.some(({ id }) => id === message.stroke.id) ||
      current.removedStrokeIds.includes(message.stroke.id) ||
      (current.clearedThrough !== null &&
        message.stroke.id.localeCompare(current.clearedThrough) <= 0)
    ) {
      return current;
    }
    return {
      ...current,
      strokes: [...current.strokes, message.stroke].sort((left, right) =>
        left.id.localeCompare(right.id),
      ),
    };
  }

  if (message.type === "painting-session.remove") {
    if (current.removedStrokeIds.includes(message.strokeId)) return current;
    return {
      ...current,
      strokes: current.strokes.filter(({ id }) => id !== message.strokeId),
      removedStrokeIds: [...current.removedStrokeIds, message.strokeId],
    };
  }

  if (
    current.clearedThrough !== null &&
    message.operationId.localeCompare(current.clearedThrough) <= 0
  ) {
    return current;
  }
  return {
    ...current,
    strokes: current.strokes.filter(
      ({ id }) => id.localeCompare(message.operationId) > 0,
    ),
    clearedThrough: message.operationId,
  };
}
