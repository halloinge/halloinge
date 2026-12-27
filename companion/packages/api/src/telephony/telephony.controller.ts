import type { RouteRequest as Request } from '../types/routeRequest.js';
import type { Response } from 'express';
import { ApiError, catchAsync } from '@internetderdinge/api';
import httpStatus from 'http-status';
import * as aiUsageService from '../aiUsage/aiUsage.service.js';
import * as telephonyService from './telephony.service.js';

const currentDevice = (res: Response) => {
  if (!res.locals.device) throw new ApiError(httpStatus.UNAUTHORIZED, 'Invalid device credential');
  return res.locals.device;
};

function sendBudgetError(res: Response, error: unknown): boolean {
  if (!(error instanceof aiUsageService.AiBudgetExceededError)) return false;
  res.status(error.status).send({ code: error.code, message: error.message, exceeded: error.exceeded });
  return true;
}

export const getDeviceToken = catchAsync(async (_req: Request, res: Response) => {
  res.set('cache-control', 'private, no-store').send(await telephonyService.getDeviceToken(currentDevice(res)));
});

export const createOutboundCall = catchAsync(async (req: Request, res: Response) => {
  try {
    const permit = await telephonyService.permitOutboundCall(currentDevice(res), req.body.contactId);
    res.status(httpStatus.CREATED).set('cache-control', 'private, no-store').send(permit);
  } catch (error) {
    if (!sendBudgetError(res, error)) throw error;
  }
});

export const releaseOutboundCall = catchAsync(async (req: Request, res: Response) => {
  res.send(await telephonyService.releaseOutboundCall(currentDevice(res), req.params.callId));
});

const sendTwiml = (res: Response, xml: string) => {
  res.status(httpStatus.OK).type('text/xml').set('cache-control', 'no-store').send(xml);
};

export const outgoingWebhook = catchAsync(async (req: Request, res: Response) => {
  sendTwiml(res, await telephonyService.outgoingTwiml(req.body));
});

export const incomingWebhook = catchAsync(async (req: Request, res: Response) => {
  sendTwiml(res, await telephonyService.incomingTwiml(req.body));
});

export const statusWebhook = catchAsync(async (req: Request, res: Response) => {
  const result = await telephonyService.completeCall(String(req.query.callId || ''), req.body);
  if (result && 'actualCost' in result && !result.actualCost) {
    telephonyService.scheduleCostReconciliation();
  }
  res.status(httpStatus.NO_CONTENT).end();
});
