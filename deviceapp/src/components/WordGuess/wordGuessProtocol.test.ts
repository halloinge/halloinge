/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import {
  incorrectWordGuessLetters,
  isWordGuessMessage,
  wordGuessOutcome,
} from "./wordGuessProtocol";

test("accepts allowlisted word-guess messages", () => {
  assert.equal(
    isWordGuessMessage({
      type: "word-guess.start",
      roundId: "round-1",
      wordId: "sonne",
    }),
    true,
  );
  assert.equal(
    isWordGuessMessage({
      type: "word-guess.guess",
      roundId: "round-1",
      letter: "S",
    }),
    true,
  );
  assert.equal(isWordGuessMessage({ type: "word-guess.stop" }), true);
});

test("rejects unknown words, lowercase letters and invalid round ids", () => {
  assert.equal(
    isWordGuessMessage({
      type: "word-guess.start",
      roundId: "round-1",
      wordId: "geheim",
    }),
    false,
  );
  assert.equal(
    isWordGuessMessage({
      type: "word-guess.guess",
      roundId: "round-1",
      letter: "s",
    }),
    false,
  );
  assert.equal(
    isWordGuessMessage({
      type: "word-guess.guess",
      roundId: "round with spaces",
      letter: "S",
    }),
    false,
  );
});

test("derives mistakes and the result from the shared guesses", () => {
  assert.deepEqual(incorrectWordGuessLetters("SONNE", ["S", "A", "N"]), [
    "A",
  ]);
  assert.equal(wordGuessOutcome("SONNE", ["S", "O", "N", "E"]), "won");
  assert.equal(
    wordGuessOutcome("SONNE", ["A", "B", "C", "D", "F", "G"]),
    "lost",
  );
});
