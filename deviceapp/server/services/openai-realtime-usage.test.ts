import assert from "node:assert/strict";
import test from "node:test";
import {
  addRealtimeResponseUsage,
  emptyRealtimeUsage,
  summarizeRealtimeUsage,
} from "./openai-realtime-usage.js";

test("accumulates realtime text, audio, cached, and reasoning token details", () => {
  const usage = addRealtimeResponseUsage(emptyRealtimeUsage(), {
    input_tokens: 1_000,
    output_tokens: 500,
    input_token_details: {
      text_tokens: 200,
      audio_tokens: 800,
      cached_tokens: 300,
      cached_tokens_details: { text_tokens: 100, audio_tokens: 200 },
    },
    output_token_details: {
      text_tokens: 100,
      audio_tokens: 400,
      reasoning_tokens: 50,
    },
  });

  assert.deepEqual(usage, {
    inputTokens: 1_000,
    cachedInputTokens: 300,
    outputTokens: 500,
    reasoningTokens: 50,
    textInputTokens: 200,
    cachedTextInputTokens: 100,
    audioInputTokens: 800,
    cachedAudioInputTokens: 200,
    imageInputTokens: 0,
    cachedImageInputTokens: 0,
    textOutputTokens: 100,
    audioOutputTokens: 400,
  });

  const summary = summarizeRealtimeUsage("gpt-realtime-2.1", usage);
  assert.equal(summary.totalTokens, 1_500);
  assert.equal(summary.cost.currency, "USD");
  assert.equal(summary.cost.totalUsd, 0.04772);

  const miniSummary = summarizeRealtimeUsage(
    "gpt-realtime-2.1-mini",
    usage,
  );
  assert.equal(miniSummary.cost.totalUsd, 0.014366);
  assert.match(miniSummary.cost.pricing.source, /gpt-realtime-2\.1-mini/);
});

test("adds multiple response.done usage payloads for one session", () => {
  const first = addRealtimeResponseUsage(emptyRealtimeUsage(), {
    input_tokens: 100,
    output_tokens: 20,
  });
  const second = addRealtimeResponseUsage(first, {
    input_tokens: 150,
    output_tokens: 30,
  });
  assert.equal(second.inputTokens, 250);
  assert.equal(second.outputTokens, 50);
  assert.equal(second.textInputTokens, 250);
  assert.equal(second.textOutputTokens, 50);
});
