import type { RouteRequest as Request } from '../types/routeRequest.js';
import type { Response } from 'express';
import httpStatus from 'http-status';
import { ApiError, catchAsync } from '@internetderdinge/api';
import { pairedDeviceScope } from './deviceAccess.middleware.js';
import * as deviceAccessService from './deviceAccess.service.js';

const requireScope = (res: Response): deviceAccessService.PairedDeviceScope => {
  const scope = pairedDeviceScope(res);
  if (!scope) throw new ApiError(httpStatus.FORBIDDEN, 'The paired device has no assigned patient');
  return scope;
};

const optionalString = (value: unknown): string => (typeof value === 'string' ? value : '');

const assertRequestedScope = (value: unknown, expected: string, label: string): void => {
  const requested = optionalString(value);
  if (requested && requested !== expected) {
    throw new ApiError(httpStatus.FORBIDDEN, `The requested ${label} is outside the paired device scope`);
  }
};

export const listRelatedDevices = catchAsync(async (req: Request, res: Response) => {
  const scope = requireScope(res);
  assertRequestedScope(req.query.patient, scope.patient, 'patient');
  assertRequestedScope(req.query.organization, scope.organization, 'organization');
  res.send(await deviceAccessService.listRelatedDevices(scope));
});

export const listRelatedCalendars = catchAsync(async (req: Request, res: Response) => {
  const scope = requireScope(res);
  assertRequestedScope(req.query.patient, scope.patient, 'patient');
  assertRequestedScope(req.query.organization, scope.organization, 'organization');
  res.send(
    await deviceAccessService.listRelatedCalendars(scope, {
      limit: optionalString(req.query.limit),
      page: optionalString(req.query.page),
      sortBy: optionalString(req.query.sortBy),
    })
  );
});

export const updateRelatedCalendar = catchAsync(async (req: Request, res: Response) => {
  const scope = requireScope(res);
  assertRequestedScope(req.body.patient, scope.patient, 'patient');
  assertRequestedScope(req.body.organization, scope.organization, 'organization');
  const update = { ...req.body };
  delete update.patient;
  delete update.organization;
  const entry = await deviceAccessService.updateRelatedCalendar(scope, req.params.calendarId, update);
  if (!entry) throw new ApiError(httpStatus.NOT_FOUND, 'Calendar entry not found');
  res.send(entry);
});
