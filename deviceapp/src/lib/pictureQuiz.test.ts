import assert from "node:assert/strict";
import test from "node:test";
import { pictureQuizEntriesFromSnapshot } from "./pictureQuiz";

const entry = {
  id: "d4400000-0000-4000-8000-000000000001",
  photoId: "507f1f77bcf86cd799439011",
  question: "Wer ist auf diesem Foto?",
  answer: "Maria und Paul im Garten",
  conversationPrompt: "Was haben Sie im Garten gern gemacht?",
};

test("normalizes safe personal picture quiz entries", () => {
  assert.deepEqual(
    pictureQuizEntriesFromSnapshot([
      { ...entry, question: ` ${entry.question} ` },
    ]),
    [entry],
  );
});

test("rejects malformed and duplicate picture quiz entries", () => {
  assert.deepEqual(
    pictureQuizEntriesFromSnapshot([
      entry,
      { ...entry, id: "d4400000-0000-4000-8000-000000000002" },
      { ...entry, id: "invalid", photoId: "507f1f77bcf86cd799439012" },
      { ...entry, id: "d4400000-0000-4000-8000-000000000003", photoId: "invalid" },
    ]),
    [entry],
  );
});

test("omits an empty optional conversation prompt", () => {
  assert.deepEqual(
    pictureQuizEntriesFromSnapshot([
      { ...entry, conversationPrompt: "   " },
    ]),
    [{
      id: entry.id,
      photoId: entry.photoId,
      question: entry.question,
      answer: entry.answer,
    }],
  );
});
