import type { RouteRequest as Request } from '../types/routeRequest.js';
import type { Response } from 'express';
import httpStatus from 'http-status';
import { ApiError, catchAsync } from '@internetderdinge/api';
import * as aiUsageService from './aiUsage.service.js';

const deviceOrganization = (res: Response): string => {
  const organization = String(res.locals.device?.organization || '');
  if (!organization) throw new ApiError(httpStatus.FORBIDDEN, 'The paired device has no organization');
  return organization;
};

const sendBudgetError = (res: Response, error: unknown): boolean => {
  if (!(error instanceof aiUsageService.AiBudgetExceededError)) return false;
  res.status(error.status).send({
    code: error.code,
    message: error.message,
    exceeded: error.exceeded,
  });
  return true;
};

export const getOrganizationUsage = catchAsync(async (req: Request, res: Response) => {
  res.send(await aiUsageService.getUsageSummary(req.params.organizationId));
});

export const updateOrganizationBudget = catchAsync(async (req: Request, res: Response) => {
  await aiUsageService.updateBudget({
    organization: req.params.organizationId,
    dailyLimitEur: req.body.dailyLimitEur,
    monthlyLimitEur: req.body.monthlyLimitEur,
    timeZone: req.body.timeZone,
    maxCallMinutes: req.body.maxCallMinutes,
  });
  res.send(await aiUsageService.getUsageSummary(req.params.organizationId));
});

export const createDeviceReservation = catchAsync(async (req: Request, res: Response) => {
  try {
    const reservation = await aiUsageService.createReservation({
      organization: deviceOrganization(res),
      provider: req.body.provider,
      model: req.body.model,
      feature: req.body.feature,
      source: 'deviceapp',
      estimatedCostEur: req.body.estimatedCostEur,
      reservationTtlMs: req.body.reservationTtlSeconds ? req.body.reservationTtlSeconds * 1_000 : undefined,
    });
    res.status(httpStatus.CREATED).send(reservation);
  } catch (error) {
    if (!sendBudgetError(res, error)) throw error;
  }
});

export const settleDeviceReservation = catchAsync(async (req: Request, res: Response) => {
  res.send(
    await aiUsageService.settleReservation({
      organization: deviceOrganization(res),
      reservationId: req.params.reservationId,
      usage: req.body.usage,
      occurredAt: req.body.occurredAt ? new Date(req.body.occurredAt) : undefined,
    }),
  );
});

export const releaseDeviceReservation = catchAsync(async (req: Request, res: Response) => {
  res.send(
    await aiUsageService.releaseReservation({
      organization: deviceOrganization(res),
      reservationId: req.params.reservationId,
    }),
  );
});
