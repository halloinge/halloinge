import { beforeEach, describe, expect, it, vi } from 'vitest';

const { budgetModel, reservationModel, usageModel } = vi.hoisted(() => ({
  budgetModel: {
    findOneAndUpdate: vi.fn(),
    findOne: vi.fn(),
    updateOne: vi.fn(),
  },
  reservationModel: {
    find: vi.fn(),
    findOne: vi.fn(),
    findOneAndUpdate: vi.fn(),
    create: vi.fn(),
    updateOne: vi.fn(),
  },
  usageModel: {
    create: vi.fn(),
    findOne: vi.fn(),
    findOneAndUpdate: vi.fn(),
    find: vi.fn(),
  },
}));

vi.mock('../../src/aiUsage/aiBudget.model.js', () => ({ default: budgetModel }));
vi.mock('../../src/aiUsage/aiReservation.model.js', () => ({ default: reservationModel }));
vi.mock('../../src/aiUsage/aiUsage.model.js', () => ({ default: usageModel }));

import * as service from '../../src/aiUsage/aiUsage.service.js';

const organization = '65a63cfdc48687aa35b8a97f';

describe('organization AI usage service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.AI_USD_TO_EUR_RATE = '0.9';
    reservationModel.find.mockReturnValue({ limit: () => ({ lean: vi.fn().mockResolvedValue([]) }) });
  });

  it('normalizes provider token usage and snapshots USD costs in euro micros', () => {
    expect(
      service.normalizeUsage({
        provider: 'OpenAI',
        model: 'gpt-5.4',
        inputTokens: 1_200,
        cachedInputTokens: 200,
        outputTokens: 300,
        reasoningTokens: 100,
        totalTokens: 1_500,
        cost: { currency: 'USD', totalUsd: 0.02, estimated: true },
      }),
    ).toMatchObject({
      provider: 'openai',
      model: 'gpt-5.4',
      inputTokens: 1_200,
      cachedInputTokens: 200,
      outputTokens: 300,
      reasoningTokens: 100,
      totalTokens: 1_500,
      costMicrosEur: 18_000,
      sourceCurrency: 'USD',
      exchangeRateToEur: 0.9,
    });
  });

  it('atomically reserves both daily and monthly organization budget before a request', async () => {
    budgetModel.findOneAndUpdate
      .mockResolvedValueOnce({ timeZone: 'Europe/Berlin' })
      .mockResolvedValueOnce({ organization });
    reservationModel.create.mockResolvedValue({});

    const result = await service.createReservation({
      organization,
      provider: 'gemini',
      model: 'gemini-2.5-pro',
      feature: 'medication-plan',
      source: 'companion-api',
      estimatedCostEur: 0.25,
    });

    expect(result.reservedCostEur).toBe(0.25);
    expect(budgetModel.findOneAndUpdate).toHaveBeenCalledTimes(2);
    expect(budgetModel.findOneAndUpdate.mock.calls[1][0]).toMatchObject({
      organization,
      $expr: { $and: expect.any(Array) },
    });
    expect(reservationModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        organization,
        provider: 'gemini',
        modelName: 'gemini-2.5-pro',
        reservedMicrosEur: 250_000,
        status: 'pending',
      }),
    );
  });

  it('rejects the request when an organization limit cannot cover its reservation', async () => {
    budgetModel.findOneAndUpdate.mockResolvedValueOnce({ timeZone: 'Europe/Berlin' }).mockResolvedValueOnce(null);
    budgetModel.findOne.mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        dayKey: new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Europe/Berlin',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date()),
        monthKey: new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Europe/Berlin',
          year: 'numeric',
          month: '2-digit',
        }).format(new Date()),
        dailyLimitMicrosEur: 100_000,
        monthlyLimitMicrosEur: 1_000_000,
        dayActualMicrosEur: 90_000,
        dayReservedMicrosEur: 0,
        monthActualMicrosEur: 90_000,
        monthReservedMicrosEur: 0,
      }),
    });

    await expect(
      service.createReservation({
        organization,
        provider: 'openai',
        model: 'gpt-5.4',
        feature: 'video-analysis:intake',
        source: 'deviceapp',
        estimatedCostEur: 0.05,
      }),
    ).rejects.toMatchObject({ code: 'AI_BUDGET_EXCEEDED', status: 429, exceeded: ['daily'] });
    expect(reservationModel.create).not.toHaveBeenCalled();
  });

  it('updates fixed limits without overwriting concurrently settled counters', async () => {
    budgetModel.findOneAndUpdate.mockResolvedValue({
      dailyLimitMicrosEur: 5_000_000,
      monthlyLimitMicrosEur: 100_000_000,
      timeZone: 'Europe/Berlin',
      maxCallMinutes: 30,
    });

    await expect(
      service.updateBudget({
        organization,
        dailyLimitEur: 5,
        monthlyLimitEur: 100,
        timeZone: 'Europe/Berlin',
        maxCallMinutes: 30,
      }),
    ).resolves.toEqual({
      dailyLimitEur: 5,
      monthlyLimitEur: 100,
      timeZone: 'Europe/Berlin',
      maxCallMinutes: 30,
    });

    const update = budgetModel.findOneAndUpdate.mock.calls[0][1];
    expect(update.$set).toEqual({
      dailyLimitMicrosEur: 5_000_000,
      monthlyLimitMicrosEur: 100_000_000,
      timeZone: 'Europe/Berlin',
      maxCallMinutes: 30,
    });
  });

  it('settles actual provider usage into the ledger and replaces the reservation in budget counters', async () => {
    reservationModel.findOneAndUpdate.mockResolvedValue({
      id: 'reservation-document',
      reservationId: 'ba9051c7-a964-42a0-b530-52f31208d45d',
      provider: 'openai',
      modelName: 'gpt-5.4',
      feature: 'video-analysis:intake',
      source: 'deviceapp',
      reservedMicrosEur: 250_000,
      dayKey: '2026-08-29',
      monthKey: '2026-08',
    });
    usageModel.create.mockResolvedValue({ id: 'usage-document' });
    budgetModel.findOneAndUpdate.mockResolvedValue({ timeZone: 'Europe/Berlin' });
    budgetModel.updateOne.mockResolvedValue({ acknowledged: true });

    await expect(
      service.settleReservation({
        organization,
        reservationId: 'ba9051c7-a964-42a0-b530-52f31208d45d',
        occurredAt: new Date('2026-08-29T10:00:00.000Z'),
        usage: {
          provider: 'openai',
          model: 'gpt-5.4',
          inputTokens: 1_000,
          outputTokens: 100,
          totalTokens: 1_100,
          cost: { currency: 'USD', totalUsd: 0.02 },
        },
      }),
    ).resolves.toEqual({ recorded: true, usageId: 'usage-document', duplicate: false });

    expect(usageModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        organization,
        provider: 'openai',
        modelName: 'gpt-5.4',
        totalTokens: 1_100,
        costMicrosEur: 18_000,
        externalRequestId: 'ba9051c7-a964-42a0-b530-52f31208d45d',
      }),
    );
    expect(budgetModel.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({
        organization,
        appliedReservationIds: { $ne: 'ba9051c7-a964-42a0-b530-52f31208d45d' },
      }),
      expect.any(Array),
    );
  });

  it('retries a settled reservation without applying its budget counters twice', async () => {
    reservationModel.findOneAndUpdate.mockResolvedValue(null);
    usageModel.findOne.mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        _id: 'usage-document',
        costMicrosEur: 18_000,
        occurredAt: new Date('2026-08-29T10:00:00.000Z'),
      }),
    });
    reservationModel.findOne.mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        reservedMicrosEur: 250_000,
        dayKey: '2026-08-29',
        monthKey: '2026-08',
      }),
    });
    budgetModel.findOneAndUpdate.mockResolvedValue({ timeZone: 'Europe/Berlin' });
    budgetModel.updateOne.mockResolvedValue({ acknowledged: true, modifiedCount: 0 });

    await expect(
      service.settleReservation({
        organization,
        reservationId: 'ba9051c7-a964-42a0-b530-52f31208d45d',
        usage: {},
      }),
    ).resolves.toEqual({ recorded: false, usageId: 'usage-document', duplicate: true });

    expect(budgetModel.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({
        appliedReservationIds: { $ne: 'ba9051c7-a964-42a0-b530-52f31208d45d' },
      }),
      expect.any(Array),
    );
  });
});
