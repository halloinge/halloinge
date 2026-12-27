import type { RouteRequest as Request } from '../types/routeRequest.js';
import { ApiError, catchAsync } from '@internetderdinge/api';
import httpStatus from 'http-status';
//import admin from 'firebase-admin';

import type { Response } from 'express';
import { pick } from '@internetderdinge/api';
import notificationsService from './notifications.service.js';

export const createEntry = catchAsync(async (req: Request, res: Response) => {
  const user = await notificationsService.createNotification(req.body);
  res.status(httpStatus.CREATED).send(user);
});

export const getEntries = catchAsync(async (req: Request, res: Response) => {
  const filter = pick(req.query, ['name', 'role']);
  const options = pick(req.query, ['sortBy', 'limit', 'page']);
  const result = await notificationsService.queryNotificationsByUser(filter, options);
  res.send(result);
});

export const queryNotificationsByUser = catchAsync(async (req: Request, res: Response) => {
  const filter = pick(req.query, ['name', 'role', 'organization']);
  const options = pick(req.query, ['sortBy', 'limit', 'page']);
  const result = await notificationsService.queryNotificationsByUser(filter, options);
  res.send(result);
});

export const getEntry = catchAsync(async (req: Request, res: Response) => {
  const notification = await notificationsService.getById(req.params.notificationId);
  if (!notification) {
    throw new ApiError(httpStatus.NOT_FOUND, 'Notification not found');
  }
  res.send(notification);
});

export const updateEntry = catchAsync(async (req: Request, res: Response) => {
  const user = await notificationsService.updateById(req.params.notificationId, req.body);
  res.send(user);
});

export const deleteEntry = catchAsync(async (req: Request, res: Response) => {
  const entry = await notificationsService.deleteById(req.params.notificationId);
  res.send(entry);
});


export default {
  createEntry,
  getEntries,
  queryNotificationsByUser,
  getEntry,
  updateEntry,
  deleteEntry,
};
