import type { RouteRequest as Request } from '../types/routeRequest.js';
import { catchAsync, ApiError } from '@internetderdinge/api';
import httpStatus from 'http-status';
import type { Response } from 'express';
import { pick } from '@internetderdinge/api';
import * as messagesService from './messages.service.js';
import { config } from '@internetderdinge/api';

export const getEntries = catchAsync(async (req: Request, res: Response) => {
  if (!req.auth?.sub) throw new ApiError(httpStatus.UNAUTHORIZED, 'Authentication required');
  const options = pick(req.query, ['sortBy', 'limit', 'page']);

  const query: Record<string, unknown> = {
    'data.organization': req.query.organization,
    'data.deviceNotifications.user': req.auth.sub,
  };

  if (config.env === 'production') {
    query.lastRunAt = { $exists: true };
  }

  const result = await messagesService.queryEntries(query, { ...options, timestamps: true });
  res.send(result);
});

export const getEntry = catchAsync(async (req: Request, res: Response) => {
  const message = req.currentMessage; // await messagesService.getById(req.params.messageId);
  if (!message) {
    throw new ApiError(httpStatus.NOT_FOUND, 'Notification not found');
  }
  res.send(message);
});

export const status = catchAsync(async (req: Request, res: Response) => {
  const user = await messagesService.updateStatusById(req.params.messageId, 'read');
  res.send(user);
});

export const deleteEntry = catchAsync(async (req: Request, res: Response) => {
  const entry = await messagesService.deleteById(req.params.messageId);
  res.send(entry);
});

export default {
  getEntries,
  getEntry,
  status,
  deleteEntry,
};
