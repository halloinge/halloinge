import httpStatus from 'http-status';
import { subDays } from 'date-fns';
import Messages from './messages.model.js';
import { ApiError } from '@internetderdinge/api';
import mongoose from 'mongoose';

type ObjectId = string | mongoose.Types.ObjectId;

type BullmqMessageIdentity =
  | string
  | {
      bullmqId?: string;
      name?: string;
      data?: {
        originalId?: unknown;
        occurrenceAt?: unknown;
        organization?: unknown;
        kind?: unknown;
        deviceNotifications?: {
          user?: string;
        };
      };
    };

const buildBullmqMessageFilter = (identity: BullmqMessageIdentity): Record<string, any> => {
  if (typeof identity === 'string') {
    return { bullmqId: identity };
  }

  const filter: Record<string, any> = {};

  if (identity.bullmqId) {
    filter.bullmqId = identity.bullmqId;
  }

  if (identity.name) {
    filter.name = identity.name;
  }

  if (identity.data?.originalId) {
    filter['data.originalId'] = identity.data.originalId;
  }

  if (identity.data?.occurrenceAt) {
    filter['data.occurrenceAt'] = identity.data.occurrenceAt;
  }

  if (identity.data?.organization) {
    filter['data.organization'] = identity.data.organization;
  }

  if (identity.data?.kind) {
    filter['data.kind'] = identity.data.kind;
  }

  if (identity.data?.deviceNotifications?.user) {
    filter['data.deviceNotifications.user'] = identity.data.deviceNotifications.user;
  }

  return Object.keys(filter).length > 0 ? filter : {};
};

/**
 * Create a user
 * @param {Object} userBody
 * @returns {Promise<Notification>}
 */
export const createMessage = async (userBody: Record<string, any>): Promise<any> => {
  const user = await Messages.create(userBody);
  return user;
};

export const upsertBullmqMessage = async (messageBody: Record<string, any>): Promise<any> => {
  if (messageBody.bullmqId) {
    const filter = buildBullmqMessageFilter(messageBody);

    return Messages.findOneAndUpdate(
      filter,
      { $setOnInsert: messageBody },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    );
  }

  return createMessage(messageBody);
};

export const updateBullmqMessage = async (
  identity: BullmqMessageIdentity,
  updateBody: Record<string, any>,
): Promise<any> => {
  return Messages.findOneAndUpdate(buildBullmqMessageFilter(identity), updateBody, {
    new: true,
  });
};

export const findMessage = async (userBody: Record<string, any>): Promise<any> => {
  // BullMQ job ids (e.g. "2") are not Mongo ObjectIds and would throw a CastError.
  if (typeof userBody?._id === 'string' && !mongoose.isValidObjectId(userBody._id)) {
    return null;
  }

  const user = await Messages.findOne(userBody);
  return user;
};

export const queryEntries = async (filter: Record<string, any>, options: Record<string, any>): Promise<any> => {
  return Messages.paginate(filter, options);
};

/**
 * Get user by id
 * @param {ObjectId} id
 * @returns {Promise<Notification>}
 */
export const getById = async (id: ObjectId): Promise<any> => {
  return Messages.findById(id);
};

/**
 * Update user by id
 * @param {ObjectId} id
 * @param {string} status
 * @returns {Promise<Notification>}
 */
export const updateStatusById = async (id: ObjectId, status: string): Promise<any> => {
  const message = await getById(id);
  if (!message) {
    throw new ApiError(httpStatus.NOT_FOUND, 'Notification not found');
  }
  message.result.status = status;
  await message.save();
  return message;
};

/**
 * Delete user by id
 * @param {ObjectId} userId
 * @returns {Promise<Notification>}
 */
export const deleteById = async (userId: ObjectId): Promise<any> => {
  const user = await getById(userId);
  if (!user) {
    throw new ApiError(httpStatus.NOT_FOUND, 'Notification not found');
  }
  await user.deleteOne();
  return user;
};

/**
 * Delete old entries
 * @returns {Promise<any>}
 */
export const deleteOldEntries = async (): Promise<any> => {
  const cutoff = subDays(new Date(), 4);
  const messages = await Messages.deleteMany({
    // Only remove already-finished one-off jobs. Recurring jobs typically have a future nextRunAt.
    nextRunAt: null,
    $or: [{ lastFinishedAt: { $ne: null, $lt: cutoff } }, { lastRunAt: { $ne: null, $lt: cutoff } }],
  });

  if (!messages) {
    throw new ApiError(httpStatus.NOT_FOUND, 'Notification not found');
  }
  return messages;
};

/**
 * Delete all entries from an organization
 * @param {string} organization
 * @returns {Promise<any>}
 */
export const deleteAllEntriesFromOrganization = async (organization: string): Promise<any> => {
  const messages = await Messages.deleteMany({ 'data.organization': organization });

  if (!messages) {
    throw new ApiError(httpStatus.NOT_FOUND, 'Notification not found');
  }
  return messages;
};

/**
 * Cleanup failed entries
 * @returns {Promise<any>}
 */
export const cleanup = async (): Promise<any> => {
  const cutoff = subDays(new Date(), 2);
  const [oldEntries, failedEntries] = await Promise.all([
    Messages.deleteMany({
      nextRunAt: null,
      $or: [{ lastFinishedAt: { $ne: null, $lt: cutoff } }, { lastRunAt: { $ne: null, $lt: cutoff } }],
    }),
    Messages.deleteMany({ failCount: { $gte: 1 } }),
  ]);

  return { oldEntries, failedEntries };
};

export default {
  createMessage,
  upsertBullmqMessage,
  updateBullmqMessage,
  findMessage,
  queryEntries,
  deleteOldEntries,
  deleteAllEntriesFromOrganization,
  getById,
  cleanup,
  updateStatusById,
  deleteById,
};
