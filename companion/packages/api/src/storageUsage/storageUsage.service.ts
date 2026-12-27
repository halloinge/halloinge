import VideoGreeting from '../apps/videoGreeting.model.js';
import DocumentScan from '../documentScans/documentScans.model.js';
import mongoose from 'mongoose';
import httpStatus from 'http-status';
import Apps from '../apps/apps.model.js';
import OrganizationStorageUsage, {
  DEFAULT_ORGANIZATION_STORAGE_LIMIT_BYTES,
  type OrganizationStorageUsageDocument,
} from './storageUsage.model.js';

type StorageUsageSummary = {
  organization: string;
  usedBytes: number;
  limitBytes: number;
  remainingBytes: number;
  percentUsed: number;
  full: boolean;
};

export class StorageQuotaExceededError extends Error {
  readonly code = 'organization_storage_quota_exceeded';
  readonly status = httpStatus.INSUFFICIENT_STORAGE;
  readonly storage: StorageUsageSummary;

  constructor(storage: StorageUsageSummary) {
    super('The organization storage limit has been reached');
    this.name = 'StorageQuotaExceededError';
    this.storage = storage;
  }
}

const currentStoredMediaBytes = async (organization: string): Promise<number> => {
  const [result] = await Apps.aggregate([
    { $match: { organization: new mongoose.Types.ObjectId(organization) } },
    { $unwind: '$photos' },
    { $group: { _id: null, usedBytes: { $sum: { $ifNull: ['$photos.size', 0] } } } },
  ]);
  const [scans] = await DocumentScan.aggregate([
    { $match: { organization: new mongoose.Types.ObjectId(organization) } },
    { $group: { _id: null, usedBytes: { $sum: '$size' } } },
  ]);
  const [greetings] = await VideoGreeting.aggregate([
    { $match: { organization: new mongoose.Types.ObjectId(organization) } },
    { $group: { _id: null, usedBytes: { $sum: '$size' } } },
  ]);
  return [result, scans, greetings].reduce((total, entry) => total + Math.max(0, Number(entry?.usedBytes) || 0), 0);
};

const ensureUsageDocument = async (organization: string): Promise<OrganizationStorageUsageDocument> => {
  const existing = await OrganizationStorageUsage.findOne({ organization });
  if (existing) return existing;

  const usedBytes = await currentStoredMediaBytes(organization);
  try {
    return await OrganizationStorageUsage.create({
      organization,
      usedBytes,
      limitBytes: DEFAULT_ORGANIZATION_STORAGE_LIMIT_BYTES,
    });
  } catch (error: any) {
    if (error?.code !== 11000) throw error;
    const concurrentlyCreated = await OrganizationStorageUsage.findOne({ organization });
    if (!concurrentlyCreated) throw error;
    return concurrentlyCreated;
  }
};

const summaryFor = (organization: string, usage: Pick<OrganizationStorageUsageDocument, 'usedBytes' | 'limitBytes'>): StorageUsageSummary => {
  const usedBytes = Math.max(0, Number(usage.usedBytes) || 0);
  const limitBytes = Math.max(1, Number(usage.limitBytes) || DEFAULT_ORGANIZATION_STORAGE_LIMIT_BYTES);
  const remainingBytes = Math.max(0, limitBytes - usedBytes);
  return {
    organization,
    usedBytes,
    limitBytes,
    remainingBytes,
    percentUsed: Math.min(100, Math.max(0, (usedBytes / limitBytes) * 100)),
    full: usedBytes >= limitBytes,
  };
};

export const getUsageSummary = async (organization: string): Promise<StorageUsageSummary> =>
  summaryFor(organization, await ensureUsageDocument(organization));

export const updateLimit = async ({
  organization,
  limitBytes,
}: {
  organization: string;
  limitBytes: number;
}): Promise<StorageUsageSummary> => {
  await ensureUsageDocument(organization);
  const usage = await OrganizationStorageUsage.findOneAndUpdate(
    { organization },
    { $set: { limitBytes } },
    { new: true, runValidators: true }
  );
  if (!usage) throw new Error('Organization storage usage could not be updated');
  return summaryFor(organization, usage);
};

export const reserveStorage = async (organization: string, bytes: number): Promise<void> => {
  if (!Number.isSafeInteger(bytes) || bytes <= 0) throw new Error('Storage reservation must be a positive byte count');
  await ensureUsageDocument(organization);
  const usage = await OrganizationStorageUsage.findOneAndUpdate(
    {
      organization,
      $expr: { $lte: [{ $add: ['$usedBytes', bytes] }, '$limitBytes'] },
    },
    { $inc: { usedBytes: bytes } },
    { new: true }
  );
  if (usage) return;
  throw new StorageQuotaExceededError(await getUsageSummary(organization));
};

export const releaseStorage = async (organization: string, bytes: number): Promise<void> => {
  if (!Number.isSafeInteger(bytes) || bytes <= 0) return;
  await OrganizationStorageUsage.updateOne(
    { organization },
    [{ $set: { usedBytes: { $max: [0, { $subtract: ['$usedBytes', bytes] }] } } }]
  );
};
