/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import {
  activationEntriesFromSnapshot,
  biographyEntriesFromSnapshot,
  DEFAULT_DEVICE_ACTIVATION_ENTRIES,
  DEFAULT_DEVICE_BIOGRAPHY_ENTRIES,
  DEFAULT_DEVICE_MOVEMENT_ENTRIES,
  movementEntriesFromSnapshot,
} from "./wellbeingContent";

test("provides built-in content when no synchronized entries exist", () => {
  assert.deepEqual(
    activationEntriesFromSnapshot(undefined),
    DEFAULT_DEVICE_ACTIVATION_ENTRIES,
  );
  assert.deepEqual(
    movementEntriesFromSnapshot([]),
    DEFAULT_DEVICE_MOVEMENT_ENTRIES,
  );
  assert.deepEqual(
    biographyEntriesFromSnapshot(null),
    DEFAULT_DEVICE_BIOGRAPHY_ENTRIES,
  );
});

test("normalizes synchronized wellbeing content", () => {
  assert.deepEqual(
    activationEntriesFromSnapshot([
      {
        id: "550e8400-e29b-41d4-a716-446655440000",
        title: " Wörter finden ",
        prompt: " Drei Begriffe ",
        instructions: [" Erst denken ", " Dann nennen "],
        durationMinutes: 5,
        category: "thinking",
      },
    ]),
    [
      {
        id: "550e8400-e29b-41d4-a716-446655440000",
        title: "Wörter finden",
        prompt: "Drei Begriffe",
        instructions: ["Erst denken", "Dann nennen"],
        durationMinutes: 5,
        category: "thinking",
      },
    ],
  );
});

test("does not expose malformed movement or biography entries", () => {
  assert.deepEqual(
    movementEntriesFromSnapshot([{ id: "invalid" }]),
    DEFAULT_DEVICE_MOVEMENT_ENTRIES,
  );
  assert.deepEqual(
    biographyEntriesFromSnapshot([{ id: "invalid" }]),
    DEFAULT_DEVICE_BIOGRAPHY_ENTRIES,
  );
});
