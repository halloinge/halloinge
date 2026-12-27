import assert from "node:assert/strict";
import test from "node:test";
import { normalizeAudioInputState } from "./audioInputControl";

test("bounds native gain options while preserving mixed channels and actual gain", () => {
  assert.deepEqual(
    normalizeAudioInputState({
      supported: true,
      controls: [
        {
          id: "mic",
          label: "Mikrofon",
          currentDb: null,
          optionsDb: [30, 10, 0, 10, 40, -1, "20", NaN],
        },
      ],
    }),
    {
      supported: true,
      message: null,
      controls: [
        {
          id: "mic",
          label: "Mikrofon",
          currentDb: null,
          optionsDb: [0, 10, 30],
        },
      ],
    }
  );
  assert.throws(() => normalizeAudioInputState(null));
  assert.equal(
    normalizeAudioInputState({ supported: true, controls: [{ id: "" }] })
      .supported,
    false
  );
});
