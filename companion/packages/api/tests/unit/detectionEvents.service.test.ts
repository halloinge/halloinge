import { beforeEach, describe, expect, it, vi } from 'vitest';

const { detectionEventModel } = vi.hoisted(() => ({
  detectionEventModel: {
    findOneAndUpdate: vi.fn(),
    find: vi.fn(),
    findOne: vi.fn(),
  },
}));

vi.mock('../../src/detectionEvents/detectionEvents.model.js', () => ({
  default: detectionEventModel,
}));

import * as service from '../../src/detectionEvents/detectionEvents.service.js';

const ids = {
  event: '65a63cfdc48687aa35b8a97e',
  patient: '65a63cfdc48687aa35b8a97f',
  device: '65a63cfdc48687aa35b8a980',
  frame: '65a63cfdc48687aa35b8a981',
};

describe('detection events service', () => {
  beforeEach(() => vi.clearAllMocks());

  it('decodes bounded evidence frames when persisting a device event', async () => {
    const select = vi.fn().mockResolvedValue({
      _id: ids.event,
      runId: 'run-1',
      schemaVersion: 1,
      type: 'medication_intake',
      trigger: 'ui_mock',
      status: 'confirmed',
      patient: ids.patient,
      device: ids.device,
      startedAt: new Date('2026-07-14T08:00:00.000Z'),
      endedAt: new Date('2026-07-14T08:01:00.000Z'),
      summary: 'Einnahme erkannt',
      aiUsage: {
        provider: 'openai',
        model: 'gpt-5.4',
        totalTokens: 1900,
        cost: { currency: 'USD', totalUsd: 0.00925 },
      },
      evidence: [],
    });
    detectionEventModel.findOneAndUpdate.mockReturnValue({ select });

    await service.createFromDeviceLog({
      patient: ids.patient,
      deviceId: ids.device,
      event: {
        schemaVersion: 1,
        runId: 'run-1',
        type: 'medication_intake',
        trigger: 'ui_mock',
        status: 'confirmed',
        startedAt: '2026-07-14T08:00:00.000Z',
        endedAt: '2026-07-14T08:01:00.000Z',
        summary: 'Einnahme erkannt',
        aiUsage: {
          provider: 'openai',
          model: 'gpt-5.4',
          serviceTier: 'default',
          inputTokens: 1700,
          cachedInputTokens: 0,
          outputTokens: 200,
          reasoningTokens: 80,
          totalTokens: 1900,
          cost: {
            currency: 'USD',
            inputUsd: 0.00425,
            cachedInputUsd: 0,
            outputUsd: 0.003,
            totalUsd: 0.00725,
            estimated: true,
            pricing: {
              inputPerMillionUsd: 2.5,
              cachedInputPerMillionUsd: 0.25,
              outputPerMillionUsd: 15,
              snapshotDate: '2026-07-14',
              source: 'https://developers.openai.com/api/docs/pricing',
            },
          },
        },
        evidence: [
          {
            dataUrl: `data:image/jpeg;base64,${Buffer.from('frame').toString('base64')}`,
            capturedAt: '2026-07-14T08:00:30.000Z',
            sourceFrameIndex: 30,
            relevance: 0.91,
          },
        ],
      },
    });

    const update = detectionEventModel.findOneAndUpdate.mock.calls[0][1].$setOnInsert;
    expect(update.evidence).toHaveLength(1);
    expect(Buffer.isBuffer(update.evidence[0].data)).toBe(true);
    expect(update.aiUsage).toMatchObject({
      model: 'gpt-5.4',
      totalTokens: 1900,
      cost: { totalUsd: 0.00725 },
    });
    expect(update.evidence[0]).toMatchObject({
      contentType: 'image/jpeg',
      size: 5,
      sourceFrameIndex: 30,
      relevance: 0.91,
    });
  });

  it('does not create a durable event when no patient is configured', async () => {
    await expect(service.createFromDeviceLog({ deviceId: ids.device, event: undefined })).resolves.toBeNull();
    expect(detectionEventModel.findOneAndUpdate).not.toHaveBeenCalled();
  });
});
