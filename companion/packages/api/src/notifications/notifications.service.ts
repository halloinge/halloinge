import { ApiError } from '@internetderdinge/api';
import httpStatus from 'http-status';
import type { Types } from 'mongoose';
import Notification from './notifications.model.js';

type NotificationId = string | Types.ObjectId;
const createNotification = (body: Record<string, unknown>) => Notification.create(body);
const queryNotificationsByUser = (filter: Record<string, unknown>, options: Record<string, unknown>) =>
  Notification.paginate(filter, options);
const getById = (id: NotificationId) => Notification.findById(id).exec();

const requireNotification = async (id: NotificationId) => {
  const entry = await getById(id);
  if (!entry) throw new ApiError(httpStatus.NOT_FOUND, 'Notification not found');
  return entry;
};

const updateById = async (id: NotificationId, body: Record<string, unknown>) => {
  const entry = await requireNotification(id);
  entry.set(body);
  return entry.save();
};

const deleteById = async (id: NotificationId) => {
  const entry = await requireNotification(id);
  await entry.deleteOne();
  return entry;
};

export default { createNotification, getById, queryNotificationsByUser, updateById, deleteById };
