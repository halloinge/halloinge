import { describe, expect, it } from "vitest";
import * as deviceMusic from "../../../../../deviceapp/src/components/MusicMaking/musicProtocol";
import * as music from "../../src/components/MusicMaking/musicProtocol";
import * as deviceWords from "../../../../../deviceapp/src/components/WordGuess/wordGuessProtocol";
import * as words from "../../src/components/WordGuess/wordGuessProtocol";
import * as deviceHunt from "../../../../../deviceapp/src/components/PhotoTreasureHunt/tasks";
import * as hunt from "../../src/components/PhotoTreasureHunt/tasks";
import * as deviceSudoku from "../../../../../deviceapp/src/components/Sudoku/sudokuProtocol";
import * as sudoku from "../../src/components/Sudoku/sudokuProtocol";
import * as devicePuzzles from "../../../../../deviceapp/src/components/Sudoku/sudokuModel";
import * as puzzles from "../../src/components/Sudoku/sudokuModel";
import * as devicePainting from "../../../../../deviceapp/src/components/PaintingApp/paintingProtocol";
import * as painting from "../../src/components/Painting/paintingProtocol";
import { PAINT_COLORS, BRUSH_SIZES } from "../../../../../deviceapp/src/components/PaintingApp/paintingModel";

describe("Companion and device game compatibility", () => {
  it("accepts every device instrument and chromatic piano note in both directions", () => {
    expect(music.MUSIC_INSTRUMENT_IDS).toEqual(deviceMusic.MUSIC_INSTRUMENT_IDS);
    expect(music.MUSIC_NOTE_IDS).toEqual(deviceMusic.MUSIC_NOTE_IDS);
    for (const instrument of deviceMusic.MUSIC_INSTRUMENT_IDS) {
      for (const note of deviceMusic.MUSIC_NOTE_IDS) {
        const message = { type: "music-session.note", instrument, note };
        expect(music.isMusicSessionMessage(message)).toBe(true);
        expect(deviceMusic.isMusicSessionMessage(message)).toBe(true);
      }
    }
    expect(music.isMusicSessionMessage({ type: "music-session.note", instrument: "piano", note: "invalid" })).toBe(false);
  });

  it("uses the same words, hints, alphabet, round order and win/loss rules", () => {
    expect(words.WORD_GUESS_WORDS).toEqual(deviceWords.WORD_GUESS_WORDS);
    expect(words.WORD_GUESS_ALPHABET).toEqual(deviceWords.WORD_GUESS_ALPHABET);
    expect(words.WORD_GUESS_MAX_MISTAKES).toBe(deviceWords.WORD_GUESS_MAX_MISTAKES);
    for (const entry of deviceWords.WORD_GUESS_WORDS) {
      expect(words.isWordGuessMessage({ type: "word-guess.start", roundId: "round-1", wordId: entry.id })).toBe(true);
      expect(words.nextWordGuessWordId(entry.id)).toBe(deviceWords.nextWordGuessWordId(entry.id));
      for (const guesses of [[], [...entry.word], words.WORD_GUESS_ALPHABET.filter(letter => !entry.word.includes(letter))]) {
        expect(words.wordGuessOutcome(entry.word, guesses)).toBe(deviceWords.wordGuessOutcome(entry.word, guesses));
      }
    }
  });

  it("shares all treasure hunt tasks and lifecycle messages", () => {
    expect(hunt.PHOTO_HUNT_TASKS).toEqual(deviceHunt.PHOTO_HUNT_TASKS);
    for (const task of deviceHunt.PHOTO_HUNT_TASKS) {
      for (const type of ["start", "next", "found", "complete"]) {
        const message = { type: `photo-hunt.${type}`, taskId: task.id };
        expect(hunt.isPhotoHuntMessage(message)).toBe(true);
        expect(deviceHunt.isPhotoHuntMessage(message)).toBe(true);
      }
    }
  });

  it("keeps Sudoku boards identical through edits, duplicate messages, reset and stop", () => {
    let device = deviceSudoku.EMPTY_SUDOKU_SESSION;
    let companion = sudoku.EMPTY_SUDOKU_SESSION;
    const puzzle = puzzles.nextSudokuPuzzle();
    expect(puzzles.SUDOKU_PUZZLES).toEqual(devicePuzzles.SUDOKU_PUZZLES);
    const cell = puzzle.puzzle.indexOf("0");
    const messages: sudoku.SudokuSessionMessage[] = [
      { type: "sudoku-session.start", sessionId: "session-1", puzzleId: puzzle.id, puzzle: puzzle.puzzle },
      { type: "sudoku-session.set", sessionId: "session-1", cell, value: 4, operationId: "002" },
      { type: "sudoku-session.set", sessionId: "session-1", cell, value: 8, operationId: "001" },
      { type: "sudoku-session.set", sessionId: "session-1", cell, value: 4, operationId: "002" },
      { type: "sudoku-session.reset", sessionId: "session-1", puzzleId: puzzle.id, puzzle: puzzle.puzzle, operationId: "003" },
      { type: "sudoku-session.set", sessionId: "session-1", cell, value: 4, operationId: "002" },
      { type: "sudoku-session.stop", sessionId: "session-1" },
    ];
    for (const message of messages) {
      expect(sudoku.isSudokuSessionMessage(message)).toBe(true);
      expect(deviceSudoku.isSudokuSessionMessage(message)).toBe(true);
      device = deviceSudoku.reduceSudokuSession(device, message);
      companion = sudoku.reduceSudokuSession(companion, message);
      expect(companion).toEqual(device);
    }
    expect(companion.values[cell]).toBe(0);
    expect(companion.active).toBe(false);
  });

  it("accepts every device paint color and brush size and converges after undo/clear", () => {
    expect(painting.SHARED_PAINT_COLORS).toEqual(PAINT_COLORS.map(({ label, value }) => ({ label, value })));
    let device = devicePainting.EMPTY_PAINTING_SESSION;
    let companion = painting.EMPTY_PAINTING_SESSION;
    const start = { type: "painting-session.start" as const, sessionId: "session-1" };
    device = devicePainting.reducePaintingSession(device, start);
    companion = painting.reducePaintingSession(companion, start);
    for (const color of PAINT_COLORS) {
      for (const size of BRUSH_SIZES) {
        const message = { type: "painting-session.stroke" as const, sessionId: "session-1", stroke: { id: `001-${color.id}-${size.id}`, color: color.value, size: size.id, points: [{ x: 0.25, y: 0.75 }] } };
        expect(painting.isPaintingSessionMessage(message)).toBe(true);
        expect(devicePainting.isPaintingSessionMessage(message)).toBe(true);
        device = devicePainting.reducePaintingSession(device, message);
        companion = painting.reducePaintingSession(companion, message);
      }
    }
    const messages: painting.PaintingSessionMessage[] = [
      { type: "painting-session.remove", sessionId: "session-1", operationId: "002", strokeId: companion.strokes[0].id },
      { type: "painting-session.clear", sessionId: "session-1", operationId: "003" },
      { type: "painting-session.stroke", sessionId: "session-1", stroke: { id: "001-late", color: "#e84d5b", size: "medium", points: [{ x: 0, y: 1 }] } },
      { type: "painting-session.stop", sessionId: "session-1" },
    ];
    for (const message of messages) {
      device = devicePainting.reducePaintingSession(device, message);
      companion = painting.reducePaintingSession(companion, message);
      expect(companion).toEqual(device);
    }
    expect(companion.strokes).toEqual([]);
    expect(companion.active).toBe(false);
  });
});
