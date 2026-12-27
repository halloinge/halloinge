import type { NextFunction, Request, Response } from 'express';
import httpStatus from 'http-status';
import { ApiError } from '@internetderdinge/api';
import { DEVICE_KEY_PREFIX } from './devicePairing.crypto.js';
import { getDeviceByApiKey } from './devicePairing.service.js';

export const deviceApiKeyAuth = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const header = req.headers['x-device-key'];
    const deviceApiKey = Array.isArray(header) ? header[0] : header;
    const expectedLength = DEVICE_KEY_PREFIX.length + 64;

    if (
      !deviceApiKey ||
      deviceApiKey.length !== expectedLength ||
      !deviceApiKey.startsWith(DEVICE_KEY_PREFIX) ||
      !/^[a-f0-9]+$/.test(deviceApiKey.slice(DEVICE_KEY_PREFIX.length))
    ) {
      throw new ApiError(httpStatus.UNAUTHORIZED, 'Invalid device credential');
    }

    const authenticated = await getDeviceByApiKey(deviceApiKey);
    res.locals.device = authenticated.device;
    res.locals.deviceCredential = authenticated.credential;
    res.locals.deviceSettings = authenticated.deviceSettings;
    next();
  } catch (error) {
    next(error);
  }
};
