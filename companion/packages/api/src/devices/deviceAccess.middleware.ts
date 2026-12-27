import type { RouteRequest as Request } from '../types/routeRequest.js';
import type { NextFunction, Response } from 'express';
import httpStatus from 'http-status';
import { ApiError } from '@internetderdinge/api';
import { deviceApiKeyAuth } from './deviceAuth.middleware.js';
import * as deviceAccessService from './deviceAccess.service.js';

export const pairedDeviceScope = (res: Response): deviceAccessService.PairedDeviceScope | null => {
  const device = res.locals.device;
  const patient = String(device?.patient || '');
  const organization = String(device?.organization || '');
  return patient && organization ? { patient, organization } : null;
};

export const deviceApiKeyAuthOrSkip = (req: Request, res: Response, next: NextFunction): void => {
  if (!req.get('x-device-key')) {
    next('route');
    return;
  }
  void deviceApiKeyAuth(req, res, next);
};

export const validateRelatedDevice = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const scope = pairedDeviceScope(res);
    if (!scope) {
      throw new ApiError(httpStatus.FORBIDDEN, 'The paired device has no assigned patient');
    }
    const target = await deviceAccessService.getRelatedDevice(scope, req.params.deviceId);
    if (!target) {
      throw new ApiError(httpStatus.NOT_FOUND, 'Device not found');
    }
    res.locals.pairedTargetDevice = target;
    next();
  } catch (error) {
    next(error);
  }
};
