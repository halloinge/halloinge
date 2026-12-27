import { beforeEach, describe, expect, it, vi } from 'vitest';

const { greetingsModel, scansModel, appsModel, storageUsageModel } = vi.hoisted(() => ({
  greetingsModel: { aggregate: vi.fn() },
  scansModel: { aggregate: vi.fn() },
  appsModel: { aggregate: vi.fn() },
  storageUsageModel: {
    findOne: vi.fn(),
    create: vi.fn(),
    findOneAndUpdate: vi.fn(),
    updateOne: vi.fn(),
  },
}));

vi.mock('../../src/apps/videoGreeting.model.js', () => ({ default: greetingsModel }));
vi.mock('../../src/documentScans/documentScans.model.js', () => ({ default: scansModel }));
vi.mock('../../src/apps/apps.model.js', () => ({ default: appsModel }));
vi.mock('../../src/storageUsage/storageUsage.model.js', async () => {
  const actual = await vi.importActual<any>('../../src/storageUsage/storageUsage.model.js');
  return { ...actual, default: storageUsageModel };
});

import {
  getUsageSummary,
  releaseStorage,
  reserveStorage,
  StorageQuotaExceededError,
  updateLimit,
} from '../../src/storageUsage/storageUsage.service.js';
import { DEFAULT_ORGANIZATION_STORAGE_LIMIT_BYTES } from '../../src/storageUsage/storageUsage.model.js';

const organization = '65a63cfdc48687aa35b8a97f';

describe('organization storage usage service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    greetingsModel.aggregate.mockResolvedValue([]);
    scansModel.aggregate.mockResolvedValue([]);
  });

  it('initializes the default 500 MB limit with existing media usage', async () => {
    storageUsageModel.findOne.mockResolvedValueOnce(null);
    appsModel.aggregate.mockResolvedValueOnce([{ usedBytes: 12_000 }]);
    greetingsModel.aggregate.mockResolvedValueOnce([{ usedBytes: 345 }]);
    storageUsageModel.create.mockResolvedValueOnce({
      organization,
      usedBytes: 12_345,
      limitBytes: DEFAULT_ORGANIZATION_STORAGE_LIMIT_BYTES,
    });

    await expect(getUsageSummary(organization)).resolves.toEqual({
      organization,
      usedBytes: 12_345,
      limitBytes: DEFAULT_ORGANIZATION_STORAGE_LIMIT_BYTES,
      remainingBytes: DEFAULT_ORGANIZATION_STORAGE_LIMIT_BYTES - 12_345,
      percentUsed: (12_345 / DEFAULT_ORGANIZATION_STORAGE_LIMIT_BYTES) * 100,
      full: false,
    });
    expect(storageUsageModel.create).toHaveBeenCalledWith({
      organization,
      usedBytes: 12_345,
      limitBytes: DEFAULT_ORGANIZATION_STORAGE_LIMIT_BYTES,
    });
  });

  it('reserves upload bytes with one atomic limit check', async () => {
    storageUsageModel.findOne.mockResolvedValueOnce({ usedBytes: 100, limitBytes: 1_000 });
    storageUsageModel.findOneAndUpdate.mockResolvedValueOnce({ usedBytes: 350, limitBytes: 1_000 });

    await reserveStorage(organization, 250);

    expect(storageUsageModel.findOneAndUpdate).toHaveBeenCalledWith(
      {
        organization,
        $expr: { $lte: [{ $add: ['$usedBytes', 250] }, '$limitBytes'] },
      },
      { $inc: { usedBytes: 250 } },
      { new: true }
    );
  });

  it('reports a full quota when an upload no longer fits', async () => {
    storageUsageModel.findOne.mockResolvedValue({ usedBytes: 900, limitBytes: 1_000 });
    storageUsageModel.findOneAndUpdate.mockResolvedValueOnce(null);

    await expect(reserveStorage(organization, 101)).rejects.toMatchObject({
      code: 'organization_storage_quota_exceeded',
      status: 507,
      storage: {
        organization,
        usedBytes: 900,
        limitBytes: 1_000,
        remainingBytes: 100,
        percentUsed: 90,
        full: false,
      },
    } satisfies Partial<StorageQuotaExceededError>);
  });

  it('updates the organization limit and releases deleted media without going negative', async () => {
    storageUsageModel.findOne.mockResolvedValueOnce({ usedBytes: 600, limitBytes: 1_000 });
    storageUsageModel.findOneAndUpdate.mockResolvedValueOnce({ usedBytes: 600, limitBytes: 2_000 });

    await expect(updateLimit({ organization, limitBytes: 2_000 })).resolves.toMatchObject({
      limitBytes: 2_000,
      remainingBytes: 1_400,
    });
    await releaseStorage(organization, 700);

    expect(storageUsageModel.updateOne).toHaveBeenCalledWith(
      { organization },
      [{ $set: { usedBytes: { $max: [0, { $subtract: ['$usedBytes', 700] }] } } }]
    );
  });
});
