import { isSudokuPuzzle, sudokuValues } from "./sudokuModel";

const MAX_ID_LENGTH = 128;

export type SudokuSessionMessage =
  | {
      type: "sudoku-session.start";
      sessionId: string;
      puzzleId: string;
      puzzle: string;
    }
  | {
      type: "sudoku-session.set";
      sessionId: string;
      cell: number;
      value: number;
      operationId: string;
    }
  | {
      type: "sudoku-session.reset";
      sessionId: string;
      puzzleId: string;
      puzzle: string;
      operationId: string;
    }
  | { type: "sudoku-session.stop"; sessionId: string };

export type SudokuSessionState = {
  active: boolean;
  sessionId: string | null;
  puzzleId: string | null;
  puzzle: string;
  values: readonly number[];
  operationIds: readonly string[];
  resetOperationId: string;
};

export const EMPTY_SUDOKU_SESSION: SudokuSessionState = {
  active: false,
  sessionId: null,
  puzzleId: null,
  puzzle: "",
  values: [],
  operationIds: [],
  resetOperationId: "",
};

function validId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= MAX_ID_LENGTH
  );
}

export function isSudokuSessionMessage(
  value: Record<string, unknown>,
): value is SudokuSessionMessage {
  if (!validId(value.sessionId)) return false;
  if (value.type === "sudoku-session.stop") return true;

  if (
    value.type === "sudoku-session.start" ||
    value.type === "sudoku-session.reset"
  ) {
    return (
      validId(value.puzzleId) &&
      isSudokuPuzzle(value.puzzle) &&
      (value.type === "sudoku-session.start" || validId(value.operationId))
    );
  }

  return (
    value.type === "sudoku-session.set" &&
    Number.isInteger(value.cell) &&
    (value.cell as number) >= 0 &&
    (value.cell as number) < 81 &&
    Number.isInteger(value.value) &&
    (value.value as number) >= 0 &&
    (value.value as number) <= 9 &&
    validId(value.operationId)
  );
}

export function sudokuOperationId() {
  const timestamp = String(Date.now()).padStart(13, "0");
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : Math.random().toString(16).slice(2);
  return `${timestamp}-${random}`;
}

function startedSession(
  sessionId: string,
  puzzleId: string,
  puzzle: string,
): SudokuSessionState {
  return {
    active: true,
    sessionId,
    puzzleId,
    puzzle,
    values: sudokuValues(puzzle),
    operationIds: Array.from({ length: 81 }, () => ""),
    resetOperationId: "",
  };
}

export function reduceSudokuSession(
  current: SudokuSessionState,
  message: SudokuSessionMessage,
): SudokuSessionState {
  if (message.type === "sudoku-session.start") {
    if (current.sessionId === message.sessionId) return current;
    if (
      current.active &&
      current.sessionId &&
      current.sessionId.localeCompare(message.sessionId) > 0
    ) {
      return current;
    }
    return startedSession(message.sessionId, message.puzzleId, message.puzzle);
  }

  if (!current.active || current.sessionId !== message.sessionId) return current;

  if (message.type === "sudoku-session.stop") {
    return { ...current, active: false };
  }

  if (message.type === "sudoku-session.reset") {
    if (current.resetOperationId.localeCompare(message.operationId) >= 0) {
      return current;
    }
    return {
      ...startedSession(message.sessionId, message.puzzleId, message.puzzle),
      operationIds: Array.from({ length: 81 }, () => message.operationId),
      resetOperationId: message.operationId,
    };
  }

  if (current.puzzle[message.cell] !== "0") return current;
  if (
    current.resetOperationId.localeCompare(message.operationId) >= 0 ||
    (current.operationIds[message.cell] || "").localeCompare(
      message.operationId,
    ) >= 0
  ) {
    return current;
  }

  const values = [...current.values];
  const operationIds = [...current.operationIds];
  values[message.cell] = message.value;
  operationIds[message.cell] = message.operationId;
  return { ...current, values, operationIds };
}

