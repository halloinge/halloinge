/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import { isMusicSessionMessage } from "./musicProtocol";

test("accepts allowlisted music session messages", () => {
  assert.equal(isMusicSessionMessage({ type: "music-session.start" }), true);
  assert.equal(
    isMusicSessionMessage({
      type: "music-session.note",
      instrument: "glockenspiel",
      note: "g4",
    }),
    true,
  );
  assert.equal(
    isMusicSessionMessage({
      type: "music-session.note",
      instrument: "piano",
      note: "fSharp4",
    }),
    true,
  );
});

test("rejects unknown instruments and notes", () => {
  assert.equal(
    isMusicSessionMessage({
      type: "music-session.note",
      instrument: "synthesizer",
      note: "g4",
    }),
    false,
  );
  assert.equal(
    isMusicSessionMessage({
      type: "music-session.note",
      instrument: "piano",
      note: "h9",
    }),
    false,
  );
});
