import type { RouteRequest as Request } from '../types/routeRequest.js';
import type { Response } from 'express';
import httpStatus from 'http-status';
import { catchAsync } from '@internetderdinge/api';
import * as appsService from './apps.service.js';
import { deviceSettingsFor } from './apps.controller.js';
import * as publicCalendarService from './publicCalendar.service.js';
import { broadcastSettingsChanged } from '../routes/v1/companionSync.ws.js';

const broadcastForPatient = async (patientId: string) => {
  const entry: any = await appsService.getByPatient(patientId);
  if (!entry) return;
  broadcastSettingsChanged({
    patientId,
    organization: String(entry.organization),
    desiredState: deviceSettingsFor(entry),
  });
};

export const getStatus = catchAsync(async (req: Request, res: Response) => {
  res.set('cache-control', 'private, no-store');
  res.send(await publicCalendarService.getPublicFeedStatus(req.params.patientId));
});

export const connect = catchAsync(async (req: Request, res: Response) => {
  res.set('cache-control', 'private, no-store');
  const status = await publicCalendarService.connectPublicFeed({
    patient: req.params.patientId,
    organization: req.body.organization,
    url: req.body.url,
    filterKey: req.body.filterKey,
    timezone: res.locals.appsPatient?.timezone || null,
    expectedRevision: req.body.expectedRevision,
  });
  await broadcastForPatient(req.params.patientId);
  res.send(status);
});

export const refresh = catchAsync(async (req: Request, res: Response) => {
  res.set('cache-control', 'private, no-store');
  const status = await publicCalendarService.refreshPublicFeed(req.params.patientId);
  await broadcastForPatient(req.params.patientId);
  res.send(status);
});

export const disconnect = catchAsync(async (req: Request, res: Response) => {
  res.set('cache-control', 'private, no-store');
  const patient: any = res.locals.appsPatient;
  await publicCalendarService.disconnectPublicFeed(req.params.patientId, req.body.expectedRevision);
  broadcastSettingsChanged({
    patientId: req.params.patientId,
    organization: String(patient.organization),
    desiredState: deviceSettingsFor(await appsService.getByPatient(req.params.patientId)),
  });
  res.status(httpStatus.NO_CONTENT).end();
});
