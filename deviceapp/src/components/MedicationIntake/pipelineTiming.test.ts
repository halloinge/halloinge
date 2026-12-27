import assert from "node:assert/strict";
import test from "node:test";
import { measurePipelineStep } from "./pipelineTiming";

test("keeps server durations as subsets and filters invalid provider fields", async () => {
  const ticks = [100, 350];
  const result = {
    timing: { serverMs: 200, providerMs: 150, inferenceMs: NaN, secret: 42 },
  };
  let details: Record<string, unknown> | undefined;
  assert.equal(
    await measurePipelineStep(
      "DeepAI",
      async () => result,
      (_stage, _message, _level, value) => {
        details = value;
      },
      { frames: 3 },
      () => ticks.shift()!
    ),
    result
  );
  assert.deepEqual(details, {
    frames: 3,
    timingStage: "DeepAI",
    durationMs: 250,
    success: true,
    serverMs: 200,
    providerMs: 150,
  });
});

test("records failed request duration and preserves the original rejection", async () => {
  const failure = new Error("offline");
  const ticks = [10, 70];
  let details: Record<string, unknown> | undefined;
  await assert.rejects(
    measurePipelineStep(
      "YOLO",
      async () => {
        throw failure;
      },
      (_stage, _message, level, value) => {
        assert.equal(level, "error");
        details = value;
      },
      {},
      () => ticks.shift()!
    ),
    (error) => error === failure
  );
  assert.equal(details?.durationMs, 60);
  assert.equal(details?.success, false);
});
