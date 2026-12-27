export type SudokuPuzzle = {
  id: string;
  label: string;
  puzzle: string;
};

export const SUDOKU_PUZZLES: readonly SudokuPuzzle[] = [
  {
    id: "ruhiger-start",
    label: "Ruhiger Start",
    puzzle:
      "530070000600195000098000060800060003400803001700020006060000280000419005000080079",
  },
  {
    id: "kleine-pause",
    label: "Kleine Pause",
    puzzle:
      "000260701680070090190004500820100040004602900050003028009300074040050036703018000",
  },
  {
    id: "guter-blick",
    label: "Guter Blick",
    puzzle:
      "300200000000107000706030500070009080900020004010800050009040301000702000000008006",
  },
  {
    id: "gemeinsam-knobeln",
    label: "Gemeinsam knobeln",
    puzzle:
      "000000907000420180000705026100904000050000040000507009920108000034059000507000000",
  },
] as const;

export function isSudokuPuzzle(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{81}$/.test(value)) return false;
  return getSudokuConflicts(sudokuValues(value)).size === 0;
}

export function sudokuValues(puzzle: string): number[] {
  return Array.from(puzzle, (character) => Number(character));
}

export function getSudokuConflicts(values: readonly number[]): Set<number> {
  const conflicts = new Set<number>();
  const groups: number[][] = [];

  for (let row = 0; row < 9; row += 1) {
    groups.push(Array.from({ length: 9 }, (_, column) => row * 9 + column));
  }
  for (let column = 0; column < 9; column += 1) {
    groups.push(Array.from({ length: 9 }, (_, row) => row * 9 + column));
  }
  for (let blockRow = 0; blockRow < 3; blockRow += 1) {
    for (let blockColumn = 0; blockColumn < 3; blockColumn += 1) {
      groups.push(
        Array.from({ length: 9 }, (_, offset) => {
          const row = blockRow * 3 + Math.floor(offset / 3);
          const column = blockColumn * 3 + (offset % 3);
          return row * 9 + column;
        }),
      );
    }
  }

  groups.forEach((indices) => {
    const seen = new Map<number, number[]>();
    indices.forEach((index) => {
      const value = values[index] || 0;
      if (value === 0) return;
      const matching = seen.get(value) || [];
      matching.push(index);
      seen.set(value, matching);
    });
    seen.forEach((indicesForValue) => {
      if (indicesForValue.length > 1) {
        indicesForValue.forEach((index) => conflicts.add(index));
      }
    });
  });

  return conflicts;
}

export function isSudokuComplete(values: readonly number[]) {
  return (
    values.length === 81 &&
    values.every((value) => Number.isInteger(value) && value >= 1 && value <= 9) &&
    getSudokuConflicts(values).size === 0
  );
}

export function nextSudokuPuzzle(currentId?: string | null): SudokuPuzzle {
  const currentIndex = SUDOKU_PUZZLES.findIndex(({ id }) => id === currentId);
  if (currentIndex >= 0) {
    return SUDOKU_PUZZLES[(currentIndex + 1) % SUDOKU_PUZZLES.length];
  }
  return SUDOKU_PUZZLES[Math.floor(Math.random() * SUDOKU_PUZZLES.length)];
}

