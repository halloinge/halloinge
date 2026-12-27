/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import { movementCoachSpeechInstructions } from "./movement-coach-speech";

test("builds enthusiastic, clear German instructions while respecting the configured speech speed", () => {
  const slow = movementCoachSpeechInstructions(0.75);
  const normal = movementCoachSpeechInstructions(1);

  assert.match(slow, /Deutsch/);
  assert.match(slow, /langsam/);
  assert.match(normal, /natürlichem Tempo/);
  assert.match(normal, /nichts hinzu/);
  assert.match(normal, /motivierend/);
  assert.match(normal, /begeistert/);
  assert.match(normal, /deutlich/);
  assert.match(normal, /ohne zu rufen oder zu drängen/);
});
