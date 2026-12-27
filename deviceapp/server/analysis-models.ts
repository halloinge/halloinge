// Keep each deployment's model selection server-side and opt-in.
export const ASTRA_MODEL = "gpt-6-astra";
export function configuredAnalysisModel(
  value: string | undefined,
  fallback: "gpt-5.4" | "gpt-4o"
) {
  const model = value?.trim();
  if (!model) return fallback;
  if (model === fallback || model === ASTRA_MODEL) return model;
  throw new Error(`Unsupported analysis model: ${model}`);
}
export function analysisCompletionOptions(model: string, legacyTokens: number) {
  return model === ASTRA_MODEL
    ? {
        max_completion_tokens: Math.max(4096, legacyTokens),
        reasoning_effort: "low" as const,
        store: false,
        service_tier: "default" as const,
      }
    : { max_completion_tokens: legacyTokens };
}
