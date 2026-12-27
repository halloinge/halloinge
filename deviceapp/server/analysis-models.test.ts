import test from "node:test";
import assert from "node:assert/strict";
import {
  configuredAnalysisModel,
  analysisCompletionOptions,
} from "./analysis-models.js";
import { summarizeOpenAiUsage } from "./services/openai-usage.js";
import { estimatedImageAnalysisCostEur } from "./services/companion-ai-budget.js";

test("analysis selection is opt-in and rejects unrelated/audio models", () => {
  for (const fallback of ["gpt-5.4", "gpt-4o"] as const) {
    assert.equal(configuredAnalysisModel(undefined, fallback), fallback);
    assert.equal(configuredAnalysisModel(" ", fallback), fallback);
    assert.equal(configuredAnalysisModel(fallback, fallback), fallback);
    assert.equal(
      configuredAnalysisModel(" gpt-6-astra ", fallback),
      "gpt-6-astra"
    );
    assert.throws(() => configuredAnalysisModel("gpt-realtime-2.1", fallback));
  }
  assert.deepEqual(analysisCompletionOptions("gpt-5.4", 1024), {
    max_completion_tokens: 1024,
  });
  assert.deepEqual(analysisCompletionOptions("gpt-6-astra", 1024), {
    max_completion_tokens: 4096,
    reasoning_effort: "low",
    store: false,
    service_tier: "default",
  });
  assert.equal(
    analysisCompletionOptions("gpt-6-astra", 6000).max_completion_tokens,
    6000
  );
});
test("Astra pricing separates reads, writes and reasoning-inclusive output", () => {
  const usage = {
    prompt_tokens: 1000,
    completion_tokens: 100,
    total_tokens: 1100,
    prompt_tokens_details: { cached_tokens: 200, cache_write_tokens: 300 },
    completion_tokens_details: { reasoning_tokens: 80 },
  };
  const result = summarizeOpenAiUsage({ model: "gpt-6-astra", usage })!;
  assert.equal(result.cost.totalUsd, 0.01395);
  assert.equal(result.cost.cacheWriteUsd, 0.00375);
  assert.equal(result.reasoningTokens, 80);
  assert.equal(result.cost.pricing.inputPerMillionUsd, 10);
  assert.equal(
    summarizeOpenAiUsage({ model: "gpt-5.4", usage })!.cost.totalUsd,
    0.00355
  );
  assert.equal(
    summarizeOpenAiUsage({
      model: "gpt-6-astra",
      usage: { ...usage, prompt_tokens: 272001 },
    })!.cost.pricing.inputPerMillionUsd,
    20
  );
  assert.equal(
    summarizeOpenAiUsage({
      model: "gpt-6-astra",
      usage: { ...usage, prompt_tokens: 272000 },
    })!.cost.pricing.inputPerMillionUsd,
    10
  );
  assert.equal(estimatedImageAnalysisCostEur(1), 0.06);
  assert.equal(estimatedImageAnalysisCostEur(1, "gpt-6-astra"), 0.45);
});
