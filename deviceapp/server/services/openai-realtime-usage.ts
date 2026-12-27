const TOKENS_PER_MILLION = 1_000_000;

export const GPT_REALTIME_2_1_PRICING = {
  textInputPerMillionUsd: 4,
  cachedTextInputPerMillionUsd: 0.4,
  textOutputPerMillionUsd: 24,
  audioInputPerMillionUsd: 32,
  cachedAudioInputPerMillionUsd: 0.4,
  audioOutputPerMillionUsd: 64,
  imageInputPerMillionUsd: 5,
  cachedImageInputPerMillionUsd: 0.5,
  snapshotDate: "2026-08-29",
  source: "https://developers.openai.com/api/docs/models/gpt-realtime-2.1",
} as const;

export const GPT_REALTIME_2_1_MINI_PRICING = {
  textInputPerMillionUsd: 0.6,
  cachedTextInputPerMillionUsd: 0.06,
  textOutputPerMillionUsd: 2.4,
  audioInputPerMillionUsd: 10,
  cachedAudioInputPerMillionUsd: 0.3,
  audioOutputPerMillionUsd: 20,
  imageInputPerMillionUsd: 0.8,
  cachedImageInputPerMillionUsd: 0.08,
  snapshotDate: "2026-09-05",
  source:
    "https://developers.openai.com/api/docs/models/gpt-realtime-2.1-mini",
} as const;

export type RealtimeUsageAccumulator = {
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  textInputTokens: number;
  cachedTextInputTokens: number;
  audioInputTokens: number;
  cachedAudioInputTokens: number;
  imageInputTokens: number;
  cachedImageInputTokens: number;
  textOutputTokens: number;
  audioOutputTokens: number;
};

export const emptyRealtimeUsage = (): RealtimeUsageAccumulator => ({
  inputTokens: 0,
  cachedInputTokens: 0,
  outputTokens: 0,
  reasoningTokens: 0,
  textInputTokens: 0,
  cachedTextInputTokens: 0,
  audioInputTokens: 0,
  cachedAudioInputTokens: 0,
  imageInputTokens: 0,
  cachedImageInputTokens: 0,
  textOutputTokens: 0,
  audioOutputTokens: 0,
});

const count = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : 0;

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

export function addRealtimeResponseUsage(
  accumulator: RealtimeUsageAccumulator,
  rawUsage: unknown
): RealtimeUsageAccumulator {
  const usage = object(rawUsage);
  const inputDetails = object(
    usage.input_token_details ?? usage.input_tokens_details
  );
  const outputDetails = object(
    usage.output_token_details ?? usage.output_tokens_details
  );
  const cachedDetails = object(inputDetails.cached_tokens_details);
  const inputTokens = count(usage.input_tokens);
  const outputTokens = count(usage.output_tokens);
  const audioInputTokens = count(inputDetails.audio_tokens);
  const imageInputTokens = count(inputDetails.image_tokens);
  const explicitlyTextInput = count(inputDetails.text_tokens);
  const textInputTokens = Math.max(
    explicitlyTextInput,
    inputTokens - audioInputTokens - imageInputTokens
  );
  const cachedInputTokens = Math.min(
    inputTokens,
    count(inputDetails.cached_tokens)
  );
  const cachedAudioInputTokens = Math.min(
    audioInputTokens,
    count(cachedDetails.audio_tokens)
  );
  const cachedImageInputTokens = Math.min(
    imageInputTokens,
    count(cachedDetails.image_tokens)
  );
  const cachedTextInputTokens = Math.min(
    textInputTokens,
    Math.max(
      count(cachedDetails.text_tokens),
      cachedInputTokens - cachedAudioInputTokens - cachedImageInputTokens
    )
  );
  const audioOutputTokens = count(outputDetails.audio_tokens);
  const textOutputTokens = Math.max(
    count(outputDetails.text_tokens),
    outputTokens - audioOutputTokens
  );

  return {
    inputTokens: accumulator.inputTokens + inputTokens,
    cachedInputTokens: accumulator.cachedInputTokens + cachedInputTokens,
    outputTokens: accumulator.outputTokens + outputTokens,
    reasoningTokens:
      accumulator.reasoningTokens + count(outputDetails.reasoning_tokens),
    textInputTokens: accumulator.textInputTokens + textInputTokens,
    cachedTextInputTokens:
      accumulator.cachedTextInputTokens + cachedTextInputTokens,
    audioInputTokens: accumulator.audioInputTokens + audioInputTokens,
    cachedAudioInputTokens:
      accumulator.cachedAudioInputTokens + cachedAudioInputTokens,
    imageInputTokens: accumulator.imageInputTokens + imageInputTokens,
    cachedImageInputTokens:
      accumulator.cachedImageInputTokens + cachedImageInputTokens,
    textOutputTokens: accumulator.textOutputTokens + textOutputTokens,
    audioOutputTokens: accumulator.audioOutputTokens + audioOutputTokens,
  };
}

const usd = (tokens: number, perMillion: number) =>
  (tokens * perMillion) / TOKENS_PER_MILLION;
const roundedUsd = (value: number) =>
  Math.round(value * 1_000_000_000_000) / 1_000_000_000_000;

export function summarizeRealtimeUsage(
  model: string,
  usage: RealtimeUsageAccumulator
) {
  const pricing =
    model === "gpt-realtime-2.1-mini"
      ? GPT_REALTIME_2_1_MINI_PRICING
      : GPT_REALTIME_2_1_PRICING;
  const textInputUsd = usd(
    Math.max(0, usage.textInputTokens - usage.cachedTextInputTokens),
    pricing.textInputPerMillionUsd
  );
  const cachedTextInputUsd = usd(
    usage.cachedTextInputTokens,
    pricing.cachedTextInputPerMillionUsd
  );
  const audioInputUsd = usd(
    Math.max(0, usage.audioInputTokens - usage.cachedAudioInputTokens),
    pricing.audioInputPerMillionUsd
  );
  const cachedAudioInputUsd = usd(
    usage.cachedAudioInputTokens,
    pricing.cachedAudioInputPerMillionUsd
  );
  const imageInputUsd = usd(
    Math.max(0, usage.imageInputTokens - usage.cachedImageInputTokens),
    pricing.imageInputPerMillionUsd
  );
  const cachedImageInputUsd = usd(
    usage.cachedImageInputTokens,
    pricing.cachedImageInputPerMillionUsd
  );
  const textOutputUsd = usd(
    usage.textOutputTokens,
    pricing.textOutputPerMillionUsd
  );
  const audioOutputUsd = usd(
    usage.audioOutputTokens,
    pricing.audioOutputPerMillionUsd
  );
  const totalUsd = roundedUsd(
    textInputUsd +
      cachedTextInputUsd +
      audioInputUsd +
      cachedAudioInputUsd +
      imageInputUsd +
      cachedImageInputUsd +
      textOutputUsd +
      audioOutputUsd
  );
  return {
    provider: "openai" as const,
    model,
    serviceTier: "realtime",
    inputTokens: usage.inputTokens,
    cachedInputTokens: usage.cachedInputTokens,
    outputTokens: usage.outputTokens,
    reasoningTokens: usage.reasoningTokens,
    totalTokens: usage.inputTokens + usage.outputTokens,
    cost: {
      currency: "USD" as const,
      totalUsd,
      estimated: true as const,
      pricing,
      breakdown: {
        textInputUsd: roundedUsd(textInputUsd),
        cachedTextInputUsd: roundedUsd(cachedTextInputUsd),
        audioInputUsd: roundedUsd(audioInputUsd),
        cachedAudioInputUsd: roundedUsd(cachedAudioInputUsd),
        imageInputUsd: roundedUsd(imageInputUsd),
        cachedImageInputUsd: roundedUsd(cachedImageInputUsd),
        textOutputUsd: roundedUsd(textOutputUsd),
        audioOutputUsd: roundedUsd(audioOutputUsd),
      },
    },
  };
}
