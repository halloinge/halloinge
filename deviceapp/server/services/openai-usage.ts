const TOKENS_PER_MILLION = 1_000_000;

// Standard API pricing captured with each event so a historic cost stays
// reproducible even when the public price list changes later.
export const GPT_5_4_STANDARD_PRICING = {
  inputPerMillionUsd: 2.5,
  cachedInputPerMillionUsd: 0.25,
  outputPerMillionUsd: 15,
  snapshotDate: "2026-07-14",
  source: "https://developers.openai.com/api/docs/pricing",
} as const;

export type CompletionUsage = {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  prompt_tokens_details?: {
    cached_tokens?: number;
    cache_write_tokens?: number;
  } | null;
  completion_tokens_details?: {
    reasoning_tokens?: number;
  } | null;
};

export type OpenAiUsageSummary = {
  provider: "openai";
  model: string;
  serviceTier: string;
  inputTokens: number;
  cachedInputTokens: number;
  cacheWriteTokens?: number;
  outputTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  cost: {
    currency: "USD";
    inputUsd: number;
    cachedInputUsd: number;
    outputUsd: number;
    totalUsd: number;
    estimated: true;
    pricing: {
      inputPerMillionUsd: number;
      cachedInputPerMillionUsd: number;
      outputPerMillionUsd: number;
      cacheWritePerMillionUsd?: number;
      snapshotDate: string;
      source: string;
    };
    cacheWriteUsd?: number;
  };
};

function roundUsd(value: number): number {
  return Math.round(value * 1_000_000_000_000) / 1_000_000_000_000;
}

export function summarizeOpenAiUsage(input: {
  model: string;
  serviceTier?: string | null;
  usage?: CompletionUsage | null;
}): OpenAiUsageSummary | undefined {
  if (!input.usage) return undefined;

  const inputTokens = Math.max(0, input.usage.prompt_tokens || 0);
  const cachedInputTokens = Math.min(
    inputTokens,
    Math.max(0, input.usage.prompt_tokens_details?.cached_tokens || 0)
  );
  const astra = input.model === "gpt-6-astra";
  const longContext = inputTokens > 272_000;
  const pricing = astra
    ? {
        inputPerMillionUsd: longContext ? 20 : 10,
        cachedInputPerMillionUsd: longContext ? 2 : 1,
        cacheWritePerMillionUsd: longContext ? 25 : 12.5,
        outputPerMillionUsd: longContext ? 75 : 50,
        snapshotDate: "2026-09-11",
        source: "https://developers.openai.com/api/docs/pricing",
      }
    : input.model.startsWith("gpt-4o")
    ? {
        inputPerMillionUsd: 2.5,
        cachedInputPerMillionUsd: 1.25,
        outputPerMillionUsd: 10,
        snapshotDate: "2026-08-29",
        source: "https://developers.openai.com/api/docs/models/gpt-4o",
      }
    : GPT_5_4_STANDARD_PRICING;
  const cacheWriteTokens = astra
    ? Math.min(
        inputTokens - cachedInputTokens,
        Math.max(0, input.usage.prompt_tokens_details?.cache_write_tokens || 0)
      )
    : 0;
  const cacheWriteUsd = roundUsd(
    (cacheWriteTokens *
      ("cacheWritePerMillionUsd" in pricing
        ? pricing.cacheWritePerMillionUsd ?? 0
        : 0)) /
      TOKENS_PER_MILLION
  );
  const uncachedInputTokens =
    inputTokens - cachedInputTokens - cacheWriteTokens;
  const outputTokens = Math.max(0, input.usage.completion_tokens || 0);
  const reasoningTokens = Math.min(
    outputTokens,
    Math.max(0, input.usage.completion_tokens_details?.reasoning_tokens || 0)
  );
  const inputUsd = roundUsd(
    (uncachedInputTokens * pricing.inputPerMillionUsd) / TOKENS_PER_MILLION
  );
  const cachedInputUsd = roundUsd(
    (cachedInputTokens * pricing.cachedInputPerMillionUsd) / TOKENS_PER_MILLION
  );
  const outputUsd = roundUsd(
    (outputTokens * pricing.outputPerMillionUsd) / TOKENS_PER_MILLION
  );

  return {
    provider: "openai",
    model: input.model,
    serviceTier: input.serviceTier || "default",
    inputTokens,
    cachedInputTokens,
    ...(astra ? { cacheWriteTokens } : {}),
    outputTokens,
    reasoningTokens,
    totalTokens: Math.max(
      inputTokens + outputTokens,
      input.usage.total_tokens || 0
    ),
    cost: {
      currency: "USD",
      inputUsd,
      cachedInputUsd,
      outputUsd,
      totalUsd: roundUsd(inputUsd + cachedInputUsd + cacheWriteUsd + outputUsd),
      estimated: true,
      pricing,
      ...(astra ? { cacheWriteUsd } : {}),
    },
  };
}
