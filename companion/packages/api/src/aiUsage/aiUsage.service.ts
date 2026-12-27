import { providerCredentials } from '../providerKeys/store.js';
import { createHash, randomUUID } from 'node:crypto';
import AiBudget from './aiBudget.model.js';
import AiReservation from './aiReservation.model.js';
import AiUsage from './aiUsage.model.js';
import Apps from '../apps/apps.model.js';

const MICROS_PER_EUR = 1_000_000;
const RESERVATION_TTL_MS = 15 * 60 * 1000;
const DEFAULT_TIME_ZONE = 'Europe/Berlin';
const BASE_PROVIDERS = ['openai', 'gemini', 'twilio'] as const;

export type NormalizedAiUsage = {
  provider: string;
  model: string;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  durationSeconds: number;
  direction?: 'incoming' | 'outgoing';
  costMicrosEur: number;
  estimated: boolean;
  sourceCurrency: string;
  sourceCost: number;
  exchangeRateToEur: number;
  pricing?: Record<string, unknown>;
};

type UsageInput = Record<string, any>;

export class AiBudgetExceededError extends Error {
  readonly code = 'AI_BUDGET_EXCEEDED';
  readonly status = 429;
  readonly exceeded: Array<'daily' | 'monthly'>;

  constructor(exceeded: Array<'daily' | 'monthly'>) {
    const message =
      exceeded.length === 2
        ? 'Das tägliche und monatliche Kostenbudget der Organisation ist ausgeschöpft.'
        : exceeded[0] === 'daily'
        ? 'Das tägliche Kostenbudget der Organisation ist ausgeschöpft.'
        : 'Das monatliche Kostenbudget der Organisation ist ausgeschöpft.';
    super(message);
    this.name = 'AiBudgetExceededError';
    this.exceeded = exceeded;
  }
}

const finiteNonNegative = (value: unknown): number => {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

const tokenCount = (value: unknown): number => Math.max(0, Math.round(finiteNonNegative(value)));

const providerName = (value: unknown): string => {
  const normalized = String(value || 'other')
    .trim()
    .toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{0,39}$/.test(normalized) ? normalized : 'other';
};

const configuredUsdToEurRate = (): number => {
  const configured = Number(process.env.AI_USD_TO_EUR_RATE);
  return Number.isFinite(configured) && configured > 0 ? configured : 1;
};

export function normalizeUsage(input: UsageInput): NormalizedAiUsage {
  const cost = input.cost && typeof input.cost === 'object' ? input.cost : {};
  const sourceCurrency = String(cost.currency || input.currency || 'EUR')
    .trim()
    .toUpperCase();
  const sourceCost = finiteNonNegative(cost.totalEur ?? cost.totalUsd ?? cost.total ?? input.totalCost ?? input.costEur);
  const exchangeRateToEur =
    sourceCurrency === 'EUR'
      ? 1
      : finiteNonNegative(cost.exchangeRateToEur ?? input.exchangeRateToEur) || configuredUsdToEurRate();
  const totalEur = sourceCost * exchangeRateToEur;
  const inputTokens = tokenCount(input.inputTokens ?? input.promptTokens ?? input.prompt_tokens);
  const cachedInputTokens = Math.min(
    inputTokens,
    tokenCount(input.cachedInputTokens ?? input.cachedTokens ?? input.cached_tokens)
  );
  const outputTokens = tokenCount(input.outputTokens ?? input.completionTokens ?? input.completion_tokens);
  const reasoningTokens = Math.min(
    outputTokens,
    tokenCount(input.reasoningTokens ?? input.thinkingTokens ?? input.reasoning_tokens)
  );

  return {
    provider: providerName(input.provider),
    model:
      String(input.model || 'unknown')
        .trim()
        .slice(0, 160) || 'unknown',
    inputTokens,
    cachedInputTokens,
    outputTokens,
    reasoningTokens,
    totalTokens: Math.max(
      inputTokens + outputTokens,
      tokenCount(input.totalTokens ?? input.totalTokenCount ?? input.total_tokens)
    ),
    durationSeconds: tokenCount(input.durationSeconds),
    ...(input.direction === 'incoming' || input.direction === 'outgoing' ? { direction: input.direction } : {}),
    costMicrosEur: Math.max(0, Math.round(totalEur * MICROS_PER_EUR)),
    estimated: cost.estimated !== false && input.estimated !== false,
    sourceCurrency,
    sourceCost,
    exchangeRateToEur,
    ...(cost.pricing && typeof cost.pricing === 'object' ? { pricing: cost.pricing } : {}),
  };
}

function periodKeys(date: Date, timeZone: string): { dayKey: string; monthKey: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value || '';
  const dayKey = `${value('year')}-${value('month')}-${value('day')}`;
  return { dayKey, monthKey: dayKey.slice(0, 7) };
}

function validTimeZone(value: string): string {
  try {
    new Intl.DateTimeFormat('de-DE', { timeZone: value }).format(new Date(0));
    return value;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

const microsToEur = (value: number): number => Math.round((value / MICROS_PER_EUR) * 1_000_000) / 1_000_000;

async function ensureBudget(organization: string) {
  return AiBudget.findOneAndUpdate(
    { organization },
    { $setOnInsert: { organization, timeZone: DEFAULT_TIME_ZONE } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
}

async function changeReserved(input: { organization: string; dayKey: string; monthKey: string; amountMicrosEur: number }) {
  const amount = input.amountMicrosEur;
  await AiBudget.updateOne({ organization: input.organization }, [
    {
      $set: {
        dayReservedMicrosEur: {
          $cond: [
            { $eq: ['$dayKey', input.dayKey] },
            { $max: [0, { $add: ['$dayReservedMicrosEur', amount] }] },
            '$dayReservedMicrosEur',
          ],
        },
        monthReservedMicrosEur: {
          $cond: [
            { $eq: ['$monthKey', input.monthKey] },
            { $max: [0, { $add: ['$monthReservedMicrosEur', amount] }] },
            '$monthReservedMicrosEur',
          ],
        },
      },
    },
  ]);
}

async function releaseExpiredReservations(organization: string, now = new Date()) {
  const expired = await AiReservation.find({ organization, status: 'pending', expiresAt: { $lte: now } })
    .limit(100)
    .lean();
  for (const reservation of expired) {
    const claimed = await AiReservation.findOneAndUpdate(
      { _id: reservation._id, status: 'pending' },
      { $set: { status: 'released', settledAt: now } },
      { new: true }
    );
    if (claimed) {
      await changeReserved({
        organization,
        dayKey: reservation.dayKey,
        monthKey: reservation.monthKey,
        amountMicrosEur: -reservation.reservedMicrosEur,
      });
    }
  }
}

async function ensureTwilioNumberCharges(organization: string, now: Date, timeZone: string) {
  if (!(await providerCredentials('twilio')).accountSid) return;
  const { dayKey, monthKey } = periodKeys(now, timeZone);
  const numbers = (await Apps.distinct('call.twilioPhoneNumber', {
    organization,
    'call.twilioPhoneNumber': { $type: 'string' },
  })) as string[];
  const monthlyRateUsd = finiteNonNegative(process.env.TWILIO_PHONE_NUMBER_MONTHLY_RATE_USD) || 1.35;
  const exchangeRateToEur = configuredUsdToEurRate();
  const costMicrosEur = Math.round(monthlyRateUsd * exchangeRateToEur * MICROS_PER_EUR);

  for (const phoneNumber of numbers.filter(Boolean)) {
    const numberHash = createHash('sha256').update(phoneNumber).digest('hex').slice(0, 24);
    const chargeKey = `twilio-number:${monthKey}:${numberHash}`;
    await AiUsage.findOneAndUpdate(
      { organization, externalRequestId: chargeKey },
      {
        $setOnInsert: {
          organization,
          provider: 'twilio',
          modelName: 'phone-number',
          feature: 'phone_number_monthly',
          source: 'configured-twilio-number',
          externalRequestId: chargeKey,
          inputTokens: 0,
          cachedInputTokens: 0,
          outputTokens: 0,
          reasoningTokens: 0,
          totalTokens: 0,
          durationSeconds: 0,
          costMicrosEur,
          estimated: true,
          sourceCurrency: 'USD',
          sourceCost: monthlyRateUsd,
          exchangeRateToEur,
          pricing: { source: 'configured-monthly-number-rate', monthlyRateUsd },
          occurredAt: now,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    await AiBudget.updateOne({ organization, appliedMonthlyChargeKeys: { $ne: chargeKey } }, [
      {
        $set: {
          dayKey,
          dayActualMicrosEur: {
            $add: [{ $cond: [{ $eq: ['$dayKey', dayKey] }, '$dayActualMicrosEur', 0] }, costMicrosEur],
          },
          dayReservedMicrosEur: { $cond: [{ $eq: ['$dayKey', dayKey] }, '$dayReservedMicrosEur', 0] },
          monthKey,
          monthActualMicrosEur: {
            $add: [{ $cond: [{ $eq: ['$monthKey', monthKey] }, '$monthActualMicrosEur', 0] }, costMicrosEur],
          },
          monthReservedMicrosEur: { $cond: [{ $eq: ['$monthKey', monthKey] }, '$monthReservedMicrosEur', 0] },
          appliedMonthlyChargeKeys: {
            $slice: [{ $concatArrays: [{ $ifNull: ['$appliedMonthlyChargeKeys', []] }, [chargeKey]] }, -100],
          },
        },
      },
    ]);
  }
}

export async function createReservation(input: {
  organization: string;
  provider: string;
  model: string;
  feature: string;
  source: string;
  estimatedCostEur: number;
  reservationTtlMs?: number;
}) {
  const now = new Date();
  const budget = await ensureBudget(input.organization);
  if (!budget) throw new Error('Could not initialize organization AI budget');
  await releaseExpiredReservations(input.organization, now);

  const timeZone = validTimeZone(budget.timeZone || DEFAULT_TIME_ZONE);
  if (providerName(input.provider) === 'twilio') {
    await ensureTwilioNumberCharges(input.organization, now, timeZone);
  }
  const { dayKey, monthKey } = periodKeys(now, timeZone);
  const reservedMicrosEur = Math.max(0, Math.ceil(finiteNonNegative(input.estimatedCostEur) * MICROS_PER_EUR));
  const reservationTtlMs = Math.max(60_000, Math.min(input.reservationTtlMs || RESERVATION_TTL_MS, 5 * 60 * 60 * 1_000));
  const availableBudget = await AiBudget.findOneAndUpdate(
    {
      organization: input.organization,
      $expr: {
        $and: [
          {
            $or: [
              { $eq: ['$dailyLimitMicrosEur', null] },
              {
                $lte: [
                  {
                    $add: [
                      {
                        $cond: [{ $eq: ['$dayKey', dayKey] }, { $add: ['$dayActualMicrosEur', '$dayReservedMicrosEur'] }, 0],
                      },
                      reservedMicrosEur,
                    ],
                  },
                  '$dailyLimitMicrosEur',
                ],
              },
            ],
          },
          {
            $or: [
              { $eq: ['$monthlyLimitMicrosEur', null] },
              {
                $lte: [
                  {
                    $add: [
                      {
                        $cond: [
                          { $eq: ['$monthKey', monthKey] },
                          { $add: ['$monthActualMicrosEur', '$monthReservedMicrosEur'] },
                          0,
                        ],
                      },
                      reservedMicrosEur,
                    ],
                  },
                  '$monthlyLimitMicrosEur',
                ],
              },
            ],
          },
        ],
      },
    },
    [
      {
        $set: {
          dayKey,
          dayActualMicrosEur: { $cond: [{ $eq: ['$dayKey', dayKey] }, '$dayActualMicrosEur', 0] },
          dayReservedMicrosEur: {
            $add: [{ $cond: [{ $eq: ['$dayKey', dayKey] }, '$dayReservedMicrosEur', 0] }, reservedMicrosEur],
          },
          monthKey,
          monthActualMicrosEur: { $cond: [{ $eq: ['$monthKey', monthKey] }, '$monthActualMicrosEur', 0] },
          monthReservedMicrosEur: {
            $add: [{ $cond: [{ $eq: ['$monthKey', monthKey] }, '$monthReservedMicrosEur', 0] }, reservedMicrosEur],
          },
        },
      },
    ],
    { new: true }
  );

  if (!availableBudget) {
    const current = await AiBudget.findOne({ organization: input.organization }).lean();
    const dayUsed = current?.dayKey === dayKey ? current.dayActualMicrosEur + current.dayReservedMicrosEur : 0;
    const monthUsed = current?.monthKey === monthKey ? current.monthActualMicrosEur + current.monthReservedMicrosEur : 0;
    const exceeded: Array<'daily' | 'monthly'> = [];
    if (current?.dailyLimitMicrosEur != null && dayUsed + reservedMicrosEur > current.dailyLimitMicrosEur) {
      exceeded.push('daily');
    }
    if (current?.monthlyLimitMicrosEur != null && monthUsed + reservedMicrosEur > current.monthlyLimitMicrosEur) {
      exceeded.push('monthly');
    }
    throw new AiBudgetExceededError(exceeded.length ? exceeded : ['daily', 'monthly']);
  }

  const reservationId = randomUUID();
  try {
    await AiReservation.create({
      reservationId,
      organization: input.organization,
      provider: providerName(input.provider),
      modelName: String(input.model || 'unknown').slice(0, 160),
      feature: String(input.feature || 'unknown').slice(0, 100),
      source: String(input.source || 'api').slice(0, 100),
      reservedMicrosEur,
      dayKey,
      monthKey,
      status: 'pending',
      expiresAt: new Date(now.getTime() + reservationTtlMs),
    });
  } catch (error) {
    await changeReserved({
      organization: input.organization,
      dayKey,
      monthKey,
      amountMicrosEur: -reservedMicrosEur,
    });
    throw error;
  }

  return {
    reservationId,
    expiresAt: new Date(now.getTime() + reservationTtlMs).toISOString(),
    reservedCostEur: microsToEur(reservedMicrosEur),
  };
}

async function applySettledCost(input: {
  organization: string;
  reservationId: string;
  timeZone: string;
  reservedMicrosEur: number;
  actualMicrosEur: number;
  reservationDayKey: string;
  reservationMonthKey: string;
  occurredAt: Date;
}) {
  const { dayKey, monthKey } = periodKeys(input.occurredAt, validTimeZone(input.timeZone));
  await AiBudget.updateOne(
    {
      organization: input.organization,
      appliedReservationIds: { $ne: input.reservationId },
    },
    [
      {
        $set: {
          dayKey,
          dayActualMicrosEur: {
            $add: [{ $cond: [{ $eq: ['$dayKey', dayKey] }, '$dayActualMicrosEur', 0] }, input.actualMicrosEur],
          },
          dayReservedMicrosEur: {
            $cond: [
              { $and: [{ $eq: ['$dayKey', dayKey] }, { $eq: [input.reservationDayKey, dayKey] }] },
              { $max: [0, { $subtract: ['$dayReservedMicrosEur', input.reservedMicrosEur] }] },
              0,
            ],
          },
          monthKey,
          monthActualMicrosEur: {
            $add: [{ $cond: [{ $eq: ['$monthKey', monthKey] }, '$monthActualMicrosEur', 0] }, input.actualMicrosEur],
          },
          monthReservedMicrosEur: {
            $cond: [
              { $and: [{ $eq: ['$monthKey', monthKey] }, { $eq: [input.reservationMonthKey, monthKey] }] },
              { $max: [0, { $subtract: ['$monthReservedMicrosEur', input.reservedMicrosEur] }] },
              0,
            ],
          },
          appliedReservationIds: {
            $slice: [
              {
                $concatArrays: [{ $ifNull: ['$appliedReservationIds', []] }, [input.reservationId]],
              },
              -500,
            ],
          },
        },
      },
    ]
  );
}

export async function settleReservation(input: {
  organization: string;
  reservationId: string;
  usage: UsageInput;
  occurredAt?: Date;
}) {
  const occurredAt = input.occurredAt || new Date();
  const reservation = await AiReservation.findOneAndUpdate(
    { reservationId: input.reservationId, organization: input.organization, status: 'pending' },
    { $set: { status: 'settled', settledAt: occurredAt } },
    { new: true }
  );
  if (!reservation) {
    const existing = await AiUsage.findOne({
      organization: input.organization,
      externalRequestId: input.reservationId,
    }).lean();
    if (existing) {
      const settledReservation = await AiReservation.findOne({
        reservationId: input.reservationId,
        organization: input.organization,
        status: 'settled',
      }).lean();
      if (settledReservation) {
        const budget = await ensureBudget(input.organization);
        await applySettledCost({
          organization: input.organization,
          reservationId: input.reservationId,
          timeZone: budget?.timeZone || DEFAULT_TIME_ZONE,
          reservedMicrosEur: settledReservation.reservedMicrosEur,
          actualMicrosEur: existing.costMicrosEur,
          reservationDayKey: settledReservation.dayKey,
          reservationMonthKey: settledReservation.monthKey,
          occurredAt: existing.occurredAt,
        });
      }
      return { recorded: false, usageId: String(existing._id), duplicate: true };
    }
    throw new Error('AI usage reservation is missing or no longer pending');
  }

  const normalized = normalizeUsage({
    ...input.usage,
    provider: reservation.provider,
    model: input.usage.model || reservation.modelName,
  });
  let usageId: string;
  try {
    const usage = await AiUsage.create({
      organization: input.organization,
      provider: normalized.provider,
      modelName: normalized.model,
      feature: reservation.feature,
      source: reservation.source,
      externalRequestId: reservation.reservationId,
      inputTokens: normalized.inputTokens,
      cachedInputTokens: normalized.cachedInputTokens,
      outputTokens: normalized.outputTokens,
      reasoningTokens: normalized.reasoningTokens,
      totalTokens: normalized.totalTokens,
      durationSeconds: normalized.durationSeconds,
      direction: normalized.direction,
      costMicrosEur: normalized.costMicrosEur,
      estimated: normalized.estimated,
      sourceCurrency: normalized.sourceCurrency,
      sourceCost: normalized.sourceCost,
      exchangeRateToEur: normalized.exchangeRateToEur,
      pricing: normalized.pricing,
      occurredAt,
    });
    usageId = String(usage.id);
  } catch (error) {
    await AiReservation.updateOne(
      { _id: reservation.id, status: 'settled' },
      { $set: { status: 'pending' }, $unset: { settledAt: 1 } }
    );
    throw error;
  }
  const budget = await ensureBudget(input.organization);
  await applySettledCost({
    organization: input.organization,
    reservationId: reservation.reservationId,
    timeZone: budget?.timeZone || DEFAULT_TIME_ZONE,
    reservedMicrosEur: reservation.reservedMicrosEur,
    actualMicrosEur: normalized.costMicrosEur,
    reservationDayKey: reservation.dayKey,
    reservationMonthKey: reservation.monthKey,
    occurredAt,
  });
  return { recorded: true, usageId, duplicate: false };
}

export async function reconcileSettledUsage(input: { organization: string; reservationId: string; usage: UsageInput }) {
  const existing = await AiUsage.findOne({
    organization: input.organization,
    externalRequestId: input.reservationId,
  });
  if (!existing) throw new Error('Settled usage event is missing');
  const normalized = normalizeUsage({ ...input.usage, provider: existing.provider, model: existing.modelName });
  if (!existing.estimated && normalized.estimated) return { updated: false, usageId: String(existing.id) };
  const previousCostMicrosEur = existing.costMicrosEur;
  const updated = await AiUsage.findOneAndUpdate(
    {
      _id: existing.id,
      costMicrosEur: previousCostMicrosEur,
      estimated: existing.estimated,
    },
    {
      $set: {
        durationSeconds: normalized.durationSeconds,
        direction: normalized.direction,
        costMicrosEur: normalized.costMicrosEur,
        estimated: normalized.estimated,
        sourceCurrency: normalized.sourceCurrency,
        sourceCost: normalized.sourceCost,
        exchangeRateToEur: normalized.exchangeRateToEur,
        pricing: normalized.pricing,
      },
    },
    { new: true }
  );
  if (!updated) return { updated: false, usageId: String(existing.id) };

  const delta = normalized.costMicrosEur - previousCostMicrosEur;
  if (delta !== 0) {
    const budget = await ensureBudget(input.organization);
    const keys = periodKeys(existing.occurredAt, validTimeZone(budget?.timeZone || DEFAULT_TIME_ZONE));
    await AiBudget.updateOne({ organization: input.organization }, [
      {
        $set: {
          dayActualMicrosEur: {
            $cond: [
              { $eq: ['$dayKey', keys.dayKey] },
              { $max: [0, { $add: ['$dayActualMicrosEur', delta] }] },
              '$dayActualMicrosEur',
            ],
          },
          monthActualMicrosEur: {
            $cond: [
              { $eq: ['$monthKey', keys.monthKey] },
              { $max: [0, { $add: ['$monthActualMicrosEur', delta] }] },
              '$monthActualMicrosEur',
            ],
          },
        },
      },
    ]);
  }
  return { updated: true, usageId: String(updated.id) };
}

export async function releaseReservation(input: { organization: string; reservationId: string }) {
  const now = new Date();
  const reservation = await AiReservation.findOneAndUpdate(
    { reservationId: input.reservationId, organization: input.organization, status: 'pending' },
    { $set: { status: 'released', settledAt: now } },
    { new: true }
  );
  if (!reservation) return { released: false };
  await changeReserved({
    organization: input.organization,
    dayKey: reservation.dayKey,
    monthKey: reservation.monthKey,
    amountMicrosEur: -reservation.reservedMicrosEur,
  });
  return { released: true };
}

export async function recordUsage(input: {
  organization: string;
  feature: string;
  source: string;
  externalRequestId?: string;
  usage: UsageInput;
  occurredAt?: Date;
}) {
  const normalized = normalizeUsage(input.usage);
  const { model, ...normalizedFields } = normalized;
  const occurredAt = input.occurredAt || new Date();
  if (!input.externalRequestId) {
    return AiUsage.create({
      organization: input.organization,
      feature: input.feature,
      source: input.source,
      ...normalizedFields,
      modelName: model,
      occurredAt,
    });
  }
  const usage = await AiUsage.findOneAndUpdate(
    {
      organization: input.organization,
      externalRequestId: input.externalRequestId,
    },
    {
      $setOnInsert: {
        organization: input.organization,
        feature: input.feature,
        source: input.source,
        externalRequestId: input.externalRequestId,
        ...normalizedFields,
        modelName: model,
        occurredAt,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  return usage;
}

type UsageRow = {
  provider: string;
  modelName: string;
  feature: string;
  totalTokens: number;
  durationSeconds: number;
  estimated: boolean;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  reasoningTokens: number;
  costMicrosEur: number;
  occurredAt: Date;
};

const emptyTotals = () => ({
  requests: 0,
  calls: 0,
  phoneNumbers: 0,
  inputTokens: 0,
  cachedInputTokens: 0,
  outputTokens: 0,
  reasoningTokens: 0,
  totalTokens: 0,
  durationSeconds: 0,
  estimatedRequests: 0,
  costEur: 0,
});

function addUsage(target: ReturnType<typeof emptyTotals>, row: UsageRow) {
  target.requests += 1;
  if (row.provider === 'twilio' && row.feature.startsWith('phone_call_')) target.calls += 1;
  if (row.provider === 'twilio' && row.feature === 'phone_number_monthly') target.phoneNumbers += 1;
  target.inputTokens += row.inputTokens;
  target.cachedInputTokens += row.cachedInputTokens;
  target.outputTokens += row.outputTokens;
  target.reasoningTokens += row.reasoningTokens;
  target.totalTokens += row.totalTokens;
  target.durationSeconds += row.durationSeconds || 0;
  if (row.estimated) target.estimatedRequests += 1;
  target.costEur += microsToEur(row.costMicrosEur);
  target.costEur = Math.round(target.costEur * 1_000_000) / 1_000_000;
}

export async function getUsageSummary(organization: string) {
  const now = new Date();
  const budget = await ensureBudget(organization);
  if (!budget) throw new Error('Could not load organization AI budget');
  await releaseExpiredReservations(organization, now);
  const timeZone = validTimeZone(budget.timeZone || DEFAULT_TIME_ZONE);
  await ensureTwilioNumberCharges(organization, now, timeZone);
  const current = periodKeys(now, timeZone);
  const since = new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000);
  const rows = (await AiUsage.find({ organization, occurredAt: { $gte: since } })
    .select(
      'provider modelName feature inputTokens cachedInputTokens outputTokens reasoningTokens totalTokens durationSeconds costMicrosEur estimated occurredAt'
    )
    .lean()) as UsageRow[];

  const today = emptyTotals();
  const month = emptyTotals();
  const providerMap = new Map<
    string,
    { provider: string; today: ReturnType<typeof emptyTotals>; month: ReturnType<typeof emptyTotals>; models: Set<string> }
  >();
  for (const provider of BASE_PROVIDERS) {
    providerMap.set(provider, { provider, today: emptyTotals(), month: emptyTotals(), models: new Set() });
  }
  for (const row of rows) {
    const keys = periodKeys(new Date(row.occurredAt), timeZone);
    if (keys.monthKey !== current.monthKey) continue;
    const provider = providerName(row.provider);
    const providerTotals = providerMap.get(provider) || {
      provider,
      today: emptyTotals(),
      month: emptyTotals(),
      models: new Set<string>(),
    };
    providerTotals.models.add(row.modelName);
    addUsage(month, row);
    addUsage(providerTotals.month, row);
    if (keys.dayKey === current.dayKey) {
      addUsage(today, row);
      addUsage(providerTotals.today, row);
    }
    providerMap.set(provider, providerTotals);
  }

  const latestBudget = await AiBudget.findOne({ organization }).lean();
  const dayReserved = latestBudget?.dayKey === current.dayKey ? latestBudget.dayReservedMicrosEur : 0;
  const monthReserved = latestBudget?.monthKey === current.monthKey ? latestBudget.monthReservedMicrosEur : 0;
  const dailyLimitEur = latestBudget?.dailyLimitMicrosEur == null ? null : microsToEur(latestBudget.dailyLimitMicrosEur);
  const monthlyLimitEur =
    latestBudget?.monthlyLimitMicrosEur == null ? null : microsToEur(latestBudget.monthlyLimitMicrosEur);

  return {
    organization,
    currency: 'EUR' as const,
    timeZone,
    period: { day: current.dayKey, month: current.monthKey },
    budget: {
      dailyLimitEur,
      monthlyLimitEur,
      enforcementEnabled: dailyLimitEur != null || monthlyLimitEur != null,
      maxCallMinutes: latestBudget?.maxCallMinutes || 30,
    },
    today: {
      ...today,
      reservedCostEur: microsToEur(dayReserved),
      limitEur: dailyLimitEur,
      remainingEur: dailyLimitEur == null ? null : Math.max(0, dailyLimitEur - today.costEur - microsToEur(dayReserved)),
    },
    month: {
      ...month,
      reservedCostEur: microsToEur(monthReserved),
      limitEur: monthlyLimitEur,
      remainingEur:
        monthlyLimitEur == null ? null : Math.max(0, monthlyLimitEur - month.costEur - microsToEur(monthReserved)),
    },
    providers: Array.from(providerMap.values())
      .map((entry) => ({ ...entry, models: Array.from(entry.models).sort() }))
      .sort((a, b) => {
        const baseOrder = BASE_PROVIDERS.indexOf(a.provider as (typeof BASE_PROVIDERS)[number]);
        const otherBaseOrder = BASE_PROVIDERS.indexOf(b.provider as (typeof BASE_PROVIDERS)[number]);
        if (baseOrder >= 0 || otherBaseOrder >= 0) {
          return (baseOrder < 0 ? 99 : baseOrder) - (otherBaseOrder < 0 ? 99 : otherBaseOrder);
        }
        return a.provider.localeCompare(b.provider);
      }),
    costCalculation: {
      usdToEurRate: configuredUsdToEurRate(),
      note: 'Anbieterpreise und Wechselkurs werden als Snapshot je Nutzungsereignis gespeichert.',
    },
  };
}

export async function updateBudget(input: {
  organization: string;
  dailyLimitEur: number | null;
  monthlyLimitEur: number | null;
  timeZone?: string;
  maxCallMinutes?: number;
}) {
  const timeZone = validTimeZone(input.timeZone || DEFAULT_TIME_ZONE);
  const budgetUpdate = {
    dailyLimitMicrosEur: input.dailyLimitEur == null ? null : Math.round(input.dailyLimitEur * MICROS_PER_EUR),
    monthlyLimitMicrosEur: input.monthlyLimitEur == null ? null : Math.round(input.monthlyLimitEur * MICROS_PER_EUR),
    timeZone,
    ...(input.maxCallMinutes == null
      ? {}
      : { maxCallMinutes: Math.max(1, Math.min(240, Math.round(input.maxCallMinutes))) }),
  };
  const updated = await AiBudget.findOneAndUpdate(
    { organization: input.organization },
    {
      $set: budgetUpdate,
      $setOnInsert: { organization: input.organization },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  return {
    dailyLimitEur: updated?.dailyLimitMicrosEur == null ? null : microsToEur(updated.dailyLimitMicrosEur),
    monthlyLimitEur: updated?.monthlyLimitMicrosEur == null ? null : microsToEur(updated.monthlyLimitMicrosEur),
    timeZone: updated?.timeZone || timeZone,
    maxCallMinutes: updated?.maxCallMinutes || 30,
  };
}

export async function getMaxCallMinutes(organization: string): Promise<number> {
  const budget = await ensureBudget(organization);
  return Math.max(1, Math.min(240, Math.round(budget?.maxCallMinutes || 30)));
}
