import { z } from 'zod';
// Local Qwen is a selectable placeholder; inference integration is pending.
const deviceModel = z.enum(['default', 'gpt-5.4', 'gpt-6-astra', 'local-qwen-leipzig']);
const companionModel = z.enum(['default', 'gpt-4o', 'gpt-6-astra', 'local-qwen-leipzig']);
export const analysisModelSettingsSchema = z
  .object({
    deviceVideo: deviceModel.default('default'),
    packages: deviceModel.default('default'),
    companionVideo: companionModel.default('default'),
    documents: companionModel.default('default'),
  })
  .strict();
export type AnalysisModelSettings = z.infer<typeof analysisModelSettingsSchema>;
export function configuredAnalysisModels(value: unknown): AnalysisModelSettings {
  const settings = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  return {
    deviceVideo: deviceModel.catch('default').parse(settings.deviceVideo ?? 'default'),
    packages: deviceModel.catch('default').parse(settings.packages ?? 'default'),
    companionVideo: companionModel.catch('default').parse(settings.companionVideo ?? 'default'),
    documents: companionModel.catch('default').parse(settings.documents ?? 'default'),
  };
}
