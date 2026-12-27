import type { RouteRequest as Request } from '../types/routeRequest.js';
import type { Response } from 'express';
import { catchAsync } from '@internetderdinge/api';
import * as anaboxService from './anabox.service.js';

export const getStatus = catchAsync(async (req: Request, res: Response) => {
  res.set('cache-control', 'private, no-store').send(await anaboxService.getAnaboxStatus(req.params.patientId));
});

export const connect = catchAsync(async (req: Request, res: Response) => {
  const result = await anaboxService.connectAnabox({
    patient: req.params.patientId,
    organization: req.body.organization,
    apiKey: req.body.apiKey,
    externalOrganizationId: req.body.externalOrganizationId,
    externalUserId: req.body.externalUserId,
  });
  res.set('cache-control', 'private, no-store').send(result);
});

export const medicationPlan = catchAsync(async (req: Request, res: Response) => {
  res.set('cache-control', 'private, no-store').send(await anaboxService.getMedicationPlan(req.params.patientId));
});

export const disconnect = catchAsync(async (req: Request, res: Response) => {
  await anaboxService.disconnectAnabox(req.params.patientId);
  res.status(204).end();
});
