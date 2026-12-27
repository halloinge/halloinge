import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configuredAnalysisModel } from '../../src/ai/analysis-models.js';
import { summarizeOpenAiUsage } from '../../src/ai/openai-usage.js';
const mocks = vi.hoisted(() => ({ logError: vi.fn(), create: vi.fn(), reserve: vi.fn(), settle: vi.fn(), release: vi.fn() }));
vi.mock('openai', () => ({
  OpenAI: class {
    chat = { completions: { create: mocks.create } };
  },
  toFile: vi.fn(),
}));
vi.mock('../../src/ai/ai.model.js', () => ({ default: {} }));
vi.mock('../../src/detectionEvents/detectionEvents.service.js', () => ({}));
vi.mock('../../src/aiUsage/aiUsage.service.js', () => ({
  createReservation: mocks.reserve,
  settleReservation: mocks.settle,
  releaseReservation: mocks.release,
}));
vi.mock('@internetderdinge/api', () => ({ devicesService: {}, logger: { error: mocks.logError } }));
import { analyseVideo } from '../../src/ai/ai.service.js';
beforeEach(() => { vi.stubEnv('OPENAI_API_KEY', 'test-only'); });
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
describe('optional Astra video analysis', () => {
  it('keeps analysis content and parse errors out of diagnostic logs', async () => {
    vi.stubEnv('OPENAI_ANALYSIS_MODEL', '');
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.reserve.mockResolvedValue({ reservationId: 'test-reservation' });
    const input = { detect: 'intake' as const, images: ['test-image'], organization: 'test-organization' };
    for (const content of ['{"reason":"private-test-value"}', 'private-test-value']) {
      mocks.create.mockResolvedValueOnce({
        model: 'gpt-4o',
        usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
        choices: [{ message: { content } }],
      });
      await analyseVideo(input);
    }
    expect(log).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(mocks.logError.mock.calls).toEqual([['Invalid JSON in analysis response']]);
  });
  it.each(['', 'gpt-6-astra'])('uses the selected model and matching accounting: %s', async (selected) => {
    vi.stubEnv('OPENAI_ANALYSIS_MODEL', selected);
    const model = selected || 'gpt-4o';
    mocks.reserve.mockResolvedValue({ reservationId: 'test-reservation' });
    mocks.create.mockResolvedValue({
      model,
      usage: { prompt_tokens: 1000, completion_tokens: 100, total_tokens: 1100 },
      choices: [{ message: { content: '{"reason":"Keine Einnahme","probability":0}' } }],
    });
    const result = await analyseVideo({ detect: 'intake', images: ['test-image'], organization: 'test-organization' });
    expect(result?.probability).toBe(0);
    const request = mocks.create.mock.calls[0][0];
    expect(request.model).toBe(model);
    expect(mocks.reserve.mock.calls[0][0].model).toBe(model);
    expect(mocks.settle.mock.calls[0][0].usage.cost.totalUsd).toBe(selected ? 0.015 : 0.0035);
    if (selected) {
      expect(request).toMatchObject({ reasoning_effort: 'low', max_completion_tokens: 4096, store: false });
      expect(request).not.toHaveProperty('max_tokens');
    } else {
      expect(request.max_tokens).toBe(1024);
      expect(request).not.toHaveProperty('reasoning_effort');
    }
  });
  it('rejects unlisted models before reserving budget', async () => {
    vi.stubEnv('OPENAI_ANALYSIS_MODEL', 'gpt-realtime-2.1');
    await expect(analyseVideo({ detect: 'fall', images: [], organization: 'test' })).rejects.toThrow(
      'Unsupported analysis model'
    );
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(configuredAnalysisModel(undefined, 'gpt-4o')).toBe('gpt-4o');
  });
  it('prices cached reads and writes separately', () => {
    const result = summarizeOpenAiUsage({
      model: 'gpt-6-astra',
      usage: {
        prompt_tokens: 1000,
        completion_tokens: 100,
        total_tokens: 1100,
        prompt_tokens_details: { cached_tokens: 200, cache_write_tokens: 300 },
      },
    });
    expect(result?.cost.totalUsd).toBe(0.01395);
  });
});
