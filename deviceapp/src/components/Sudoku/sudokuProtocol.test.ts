/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import {
  SUDOKU_PUZZLES,
  getSudokuConflicts,
  isSudokuComplete,
  isSudokuPuzzle,
} from "./sudokuModel";
import {
  EMPTY_SUDOKU_SESSION,
  isSudokuSessionMessage,
  reduceSudokuSession,
} from "./sudokuProtocol";

const puzzle = SUDOKU_PUZZLES[0];

test("starts, updates, resets and stops a shared sudoku", () => {
  const started = reduceSudokuSession(EMPTY_SUDOKU_SESSION, {
    type: "sudoku-session.start",
    sessionId: "100-a",
    puzzleId: puzzle.id,
    puzzle: puzzle.puzzle,
  });
  const updated = reduceSudokuSession(started, {
    type: "sudoku-session.set",
    sessionId: "100-a",
    cell: 2,
    value: 4,
    operationId: "101-a",
  });
  assert.equal(updated.values[2], 4);

  const ignoredGiven = reduceSudokuSession(updated, {
    type: "sudoku-session.set",
    sessionId: "100-a",
    cell: 0,
    value: 1,
    operationId: "102-a",
  });
  assert.equal(ignoredGiven.values[0], 5);

  const reset = reduceSudokuSession(ignoredGiven, {
    type: "sudoku-session.reset",
    sessionId: "100-a",
    puzzleId: puzzle.id,
    puzzle: puzzle.puzzle,
    operationId: "103-a",
  });
  assert.equal(reset.values[2], 0);
  assert.equal(
    reduceSudokuSession(reset, {
      type: "sudoku-session.stop",
      sessionId: "100-a",
    }).active,
    false,
  );
});

test("validates messages and detects conflicts", () => {
  assert.equal(SUDOKU_PUZZLES.every(({ puzzle: value }) => isSudokuPuzzle(value)), true);
  assert.equal(
    isSudokuSessionMessage({
      type: "sudoku-session.start",
      sessionId: "session",
      puzzleId: puzzle.id,
      puzzle: puzzle.puzzle,
    }),
    true,
  );
  assert.equal(
    isSudokuSessionMessage({
      type: "sudoku-session.set",
      sessionId: "session",
      cell: 81,
      value: 12,
      operationId: "move",
    }),
    false,
  );

  const solved = Array.from(
    "534678912672195348198342567859761423426853791713924856961537284287419635345286179",
    Number,
  );
  assert.equal(isSudokuComplete(solved), true);
  solved[1] = 5;
  assert.deepEqual([...getSudokuConflicts(solved)].sort((a, b) => a - b).slice(0, 2), [0, 1]);
});
