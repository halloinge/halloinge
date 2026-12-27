import { catchAsync, pick } from '@internetderdinge/api';
import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import * as messagesService from './messages.service.js';

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const OBJECT_ID_PATTERN = /\b[a-f0-9]{24}\b/gi;

const extractObjectIds = (value: string): mongoose.Types.ObjectId[] => {
  const matches = value.match(OBJECT_ID_PATTERN) ?? [];
  const unique = Array.from(new Set(matches.map((match) => match.toLowerCase())));
  return unique.filter((match) => mongoose.isValidObjectId(match)).map((match) => new mongoose.Types.ObjectId(match));
};

const buildAdminSearchFilter = (search: string): Record<string, unknown> | null => {
  const trimmed = search.trim();
  if (!trimmed) {
    return null;
  }

  const regex = { $regex: escapeRegex(trimmed), $options: 'i' };
  const objectIds = extractObjectIds(trimmed);
  const clauses: Record<string, unknown>[] = [
    { name: regex },
    { bullmqId: regex },
    { kind: regex },
    { status: regex },
    { user: regex },
    { organization: regex },
    { 'data.kind': regex },
    { 'data.status': regex },
    { 'data.deliveryStatus': regex },
    { 'data.deliveryResult.status': regex },
    { 'data.failureReason': regex },
    { 'data.deviceNotifications.user': regex },
    { 'result.status': regex },
    { 'result.disableAlarm': regex },
  ];

  objectIds.forEach((objectId) => {
    clauses.push(
      { _id: objectId },
      { 'data.originalId': objectId },
      { 'data.user': objectId },
      { 'data.organization': objectId },
      { 'data.original.organization': objectId },
      { 'data.original.entries.patient': objectId },
      { 'data.original.entries.originalId': objectId },
    );
  });

  return { $or: clauses };
};

export const getEntriesAdmin = catchAsync(async (req: Request, res: Response) => {
  const options = pick(req.query, ['sortBy', 'limit', 'page']);

  const queryParts: Record<string, unknown>[] = [];

  const organization = typeof req.query.organization === 'string' ? req.query.organization.trim() : '';
  if (organization) {
    queryParts.push({ 'data.organization': organization });
  }

  const auth0User = typeof req.query.auth0User === 'string' ? req.query.auth0User.trim() : '';
  if (auth0User) {
    queryParts.push({ 'data.deviceNotifications.user': auth0User });
  }

  const deliveryStatus = typeof req.query.deliveryStatus === 'string' ? req.query.deliveryStatus.trim() : '';
  if (deliveryStatus) {
    queryParts.push({ $or: [{ 'data.deliveryStatus': deliveryStatus }, { 'data.deliveryResult.status': deliveryStatus }] });
  }

  const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const searchFilter = buildAdminSearchFilter(search);
  if (searchFilter) {
    queryParts.push(searchFilter);
  }

  const query = queryParts.length ? { $and: queryParts } : {};

  const result = await messagesService.queryEntries(query, { ...options, timestamps: true });
  res.send(result);
});

export default {
  getEntriesAdmin,
};
