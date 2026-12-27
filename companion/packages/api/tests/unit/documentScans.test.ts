import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
const mocks = vi.hoisted(() => ({
  reserve: vi.fn(),
  release: vi.fn(),
  aiReserve: vi.fn(),
  aiRelease: vi.fn(),
  aiSettle: vi.fn(),
  completion: vi.fn(),
}));
vi.mock('@internetderdinge/api', () => ({
  ApiError: class extends Error {
    constructor(public statusCode: number, message: string) {
      super(message);
    }
  },
  catchAsync: (fn: any) => (req: any, res: any, next: any) => Promise.resolve(fn(req, res)).catch(next),
}));
vi.mock('../../src/storageUsage/storageUsage.service.js', () => ({
  reserveStorage: mocks.reserve,
  releaseStorage: mocks.release,
}));
vi.mock('../../src/aiUsage/aiUsage.service.js', () => ({
  createReservation: mocks.aiReserve,
  releaseReservation: mocks.aiRelease,
  settleReservation: mocks.aiSettle,
}));
vi.mock('openai', () => ({
  OpenAI: class {
    chat = { completions: { create: mocks.completion } };
  },
}));
import DocumentScan from '../../src/documentScans/documentScans.model.js';
import {
  uploadScan,
  getScanContent,
  updateScan,
  deleteScan,
  normalizeScanImage,
  recognizeDocument,
} from '../../src/documentScans/documentScans.controller.js';
import { scanUploadSchema, scanUpdateSchema } from '../../src/documentScans/documentScans.schemas.js';
const patient = '65a63cfdc48687aa35b8a97e',
  organization = '65a63cfdc48687aa35b8a97f',
  scanId = '65a63cfdc48687aa35b8a970';
const captureId = '187aaed0-7998-44cb-8bc5-47dd8fe9fa8f';
async function invoke(handler: any, body = {}, assigned = true, deviceSettings = {}) {
  const res: any = {
    locals: {
      deviceSettings,
      device: { id: 'device', patient: assigned ? patient : null, organization },
      appsPatient: { id: patient, organization },
    },
    send: vi.fn(),
    status: vi.fn(),
    set: vi.fn(),
    type: vi.fn(),
    end: vi.fn(),
  };
  for (const name of ['status', 'set', 'type']) res[name].mockReturnValue(res);
  const next = vi.fn();
  await handler({ body, params: { patientId: patient, scanId }, query: {} }, res, next);
  return { res, error: next.mock.calls[0]?.[0] };
}
async function jpeg() {
  const image = await sharp({ create: { width: 600, height: 800, channels: 3, background: 'white' } })
    .jpeg()
    .toBuffer();
  return `data:image/jpeg;base64,${image.toString('base64')}`;
}
describe('document captures', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });
  it('rejects extra patient assignment, external URLs and oversized text', async () => {
    const image = await jpeg();
    expect(scanUploadSchema.body.safeParse({ image, captureId }).success).toBe(true);
    expect(scanUploadSchema.body.safeParse({ image, captureId, patient: 'another' }).success).toBe(false);
    expect(scanUploadSchema.body.safeParse({ image: 'https://example.org/file', captureId }).success).toBe(false);
    expect(scanUpdateSchema.body.safeParse({ title: 'A', text: 'a'.repeat(30001) }).success).toBe(false);
  });
  it('decodes images rather than trusting a MIME prefix', async () => {
    await expect(
      normalizeScanImage(`data:image/jpeg;base64,${Buffer.from('x'.repeat(200)).toString('base64')}`)
    ).rejects.toMatchObject({ statusCode: 400 });
    expect((await sharp(await normalizeScanImage(await jpeg())).metadata()).format).toBe('jpeg');
  });
  it('does not allow captures without an assigned patient', async () => {
    expect((await invoke(uploadScan, {}, false)).error?.statusCode).toBe(404);
    expect(mocks.reserve).not.toHaveBeenCalled();
  });
  it('retries return the existing scan without reserving or uploading twice', async () => {
    const find = vi.spyOn(DocumentScan, 'findOne').mockResolvedValue({ _id: scanId, title: 'Scan', text: '' } as any);
    const result = await invoke(uploadScan, { captureId });
    expect(result.error).toBeUndefined();
    expect(find).toHaveBeenCalledWith({ patient, organization, captureId });
    expect(mocks.reserve).not.toHaveBeenCalled();
  });
  it('stores image and text only in the authenticated device scope', async () => {
    vi.spyOn(DocumentScan, 'findOne').mockResolvedValue(null);
    const create = vi.spyOn(DocumentScan, 'create').mockResolvedValue({ _id: scanId } as any);
    expect((await invoke(uploadScan, { image: await jpeg(), captureId, text: 'Brief' })).error).toBeUndefined();
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ patient, organization, captureId, text: 'Brief' }));
    expect(mocks.reserve).toHaveBeenCalledWith(organization, expect.any(Number));
  });
  it('rolls back the storage reservation when persistence fails', async () => {
    vi.spyOn(DocumentScan, 'findOne').mockResolvedValue(null);
    vi.spyOn(DocumentScan, 'create').mockRejectedValue(new Error('write failed'));
    expect((await invoke(uploadScan, { image: await jpeg(), captureId })).error).toBeDefined();
    expect(mocks.release).toHaveBeenCalledWith(organization, expect.any(Number));
  });
  it('scopes downloads, edits and deletions to patient and organization', async () => {
    const find = vi.spyOn(DocumentScan, 'findOne').mockReturnValue({ select: async () => null } as any);
    expect((await invoke(getScanContent)).error?.statusCode).toBe(404);
    expect(find).toHaveBeenCalledWith({ patient, organization, _id: scanId });
    const update = vi.spyOn(DocumentScan, 'findOneAndUpdate').mockResolvedValue(null);
    expect((await invoke(updateScan, { title: 'New', text: '' })).error?.statusCode).toBe(404);
    expect(update.mock.calls[0][0]).toEqual({ patient, organization, _id: scanId });
    const remove = vi.spyOn(DocumentScan, 'findOneAndDelete').mockResolvedValue({ size: 123 } as any);
    await invoke(deleteScan);
    expect(remove).toHaveBeenCalledWith({ patient, organization, _id: scanId });
    expect(mocks.release).toHaveBeenCalledWith(organization, 123);
  });
});

describe('document recognition', () => {
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    mocks.aiReserve.mockResolvedValue({ reservationId: 'reservation' });
    vi.stubEnv('OPENAI_API_KEY', 'test-key');
  });
  it('uses the authenticated patient choice ahead of the server and ignores body model values', async () => {
    vi.stubEnv('OPENAI_DOCUMENT_MODEL', 'gpt-6-astra');
    mocks.completion.mockResolvedValue({ model: 'gpt-4o', choices: [{ message: { content: '{"text":"Brief"}' }, finish_reason: 'stop' }] });
    try {
      const { error } = await invoke(recognizeDocument, { image: await jpeg(), model: 'gpt-6-astra' }, true,
        { analysisModels: { documents: 'gpt-4o' } });
      expect(error).toBeUndefined();
      expect(mocks.completion.mock.calls[0][0]).toMatchObject({ model: 'gpt-4o', temperature: 0 });
      expect(mocks.aiReserve.mock.calls[0][0].model).toBe('gpt-4o');
    } finally { vi.unstubAllEnvs(); }
  });
  it('uses Astra only when explicitly selected, without temperature or legacy token parameters', async () => {
    vi.stubEnv('OPENAI_DOCUMENT_MODEL', 'gpt-6-astra');
    mocks.completion.mockResolvedValue({
      model: 'gpt-6-astra',
      usage: { prompt_tokens: 1000, completion_tokens: 100, total_tokens: 1100 },
      choices: [{ message: { content: '{"text":"Brief"}' }, finish_reason: 'stop' }],
    });
    try {
      const { error } = await invoke(recognizeDocument, { image: await jpeg() });
      expect(error).toBeUndefined();
      const request = mocks.completion.mock.calls[0][0];
      expect(request).toMatchObject({
        model: 'gpt-6-astra',
        reasoning_effort: 'low',
        max_completion_tokens: 6000,
        store: false,
        service_tier: 'default',
      });
      expect(request).not.toHaveProperty('temperature');
      expect(request).not.toHaveProperty('max_tokens');
      expect(mocks.aiReserve.mock.calls[0][0]).toMatchObject({ model: 'gpt-6-astra', estimatedCostEur: 0.6 });
      expect(mocks.aiSettle.mock.calls[0][0].usage.cost.totalUsd).toBe(0.015);
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it('settles usage and reports truncated text without persisting the reading capture', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'test-key');
    mocks.completion.mockResolvedValue({
      model: 'gpt-4o',
      usage: { prompt_tokens: 100, completion_tokens: 20 },
      choices: [{ message: { content: JSON.stringify({ text: 'Brief' }) }, finish_reason: 'length' }],
    });
    const create = vi.spyOn(DocumentScan, 'create');
    const { res, error } = await invoke(recognizeDocument, { image: await jpeg() });
    expect(error).toBeUndefined();
    expect(res.send).toHaveBeenCalledWith({ text: 'Brief', truncated: true });
    expect(create).not.toHaveBeenCalled();
    expect(mocks.aiSettle).toHaveBeenCalled();
    expect(mocks.completion.mock.calls[0][0]).toMatchObject({
      model: 'gpt-4o',
      max_tokens: 6000,
      temperature: 0,
      store: false,
      response_format: { type: 'json_schema', json_schema: { strict: true } },
    });
    vi.unstubAllEnvs();
  });
  it.each([
    {
      name: 'an explicit refusal',
      message: { content: null, refusal: "I'm sorry I can't help identify or provide information about people in images" },
      finish_reason: 'stop',
    },
    {
      name: 'a refusal alongside content',
      message: { content: '{"text":"Brief"}', refusal: 'Cannot help' },
      finish_reason: 'stop',
    },
    {
      name: 'a plain-text refusal',
      message: { content: "I'm sorry I can't help identify or provide information about people in images" },
      finish_reason: 'stop',
    },
    { name: 'a filtered response', message: { content: '{"text":"Brief"}' }, finish_reason: 'content_filter' },
    { name: 'incomplete JSON', message: { content: '{"text":"Brief' }, finish_reason: 'length' },
    { name: 'missing text', message: { content: '{}' }, finish_reason: 'stop' },
    { name: 'non-string text', message: { content: '{"text":42}' }, finish_reason: 'stop' },
    { name: 'no content', message: { content: null }, finish_reason: 'stop' },
  ])('rejects $name without exposing or persisting provider prose', async (choice) => {
    const create = vi.spyOn(DocumentScan, 'create');
    mocks.completion.mockResolvedValue({
      model: 'gpt-4o',
      usage: { prompt_tokens: 100, completion_tokens: 20 },
      choices: [choice],
    });
    const { res, error } = await invoke(recognizeDocument, { image: await jpeg() });
    expect(error).toMatchObject({ statusCode: 422, message: 'The document text could not be recognized' });
    expect(res.send).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(mocks.aiSettle).toHaveBeenCalledOnce();
    expect(mocks.aiRelease).not.toHaveBeenCalled();
  });
  it.each([
    '',
    'Erika Beispiel\n\nTermin am Montag.\n[unleserlich]',
    "An English article quotes: I'm sorry I can't help identify or provide information about people in images",
  ])('preserves valid document text verbatim, including names and quoted refusal wording', async (text) => {
    mocks.completion.mockResolvedValue({
      model: 'gpt-4o',
      choices: [{ message: { content: JSON.stringify({ text }) }, finish_reason: 'stop' }],
    });
    const { res, error } = await invoke(recognizeDocument, { image: await jpeg() });
    expect(error).toBeUndefined();
    expect(res.send).toHaveBeenCalledWith({ text, truncated: false });
  });
  it('reports the character limit as truncation', async () => {
    mocks.completion.mockResolvedValue({
      model: 'gpt-4o',
      choices: [{ message: { content: JSON.stringify({ text: 'a'.repeat(30001) }) }, finish_reason: 'stop' }],
    });
    const { res, error } = await invoke(recognizeDocument, { image: await jpeg() });
    expect(error).toBeUndefined();
    expect(res.send).toHaveBeenCalledWith({ text: 'a'.repeat(30000), truncated: true });
  });
  it('releases reserved AI budget on provider failure', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'test-key');
    mocks.completion.mockRejectedValue(new Error('provider failure'));
    expect((await invoke(recognizeDocument, { image: await jpeg() })).error?.statusCode).toBe(502);
    expect(mocks.aiRelease).toHaveBeenCalledWith({ organization, reservationId: 'reservation' });
    vi.unstubAllEnvs();
  });
});
