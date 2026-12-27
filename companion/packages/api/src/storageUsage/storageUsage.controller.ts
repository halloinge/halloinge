import type { RouteRequest as Request } from '../types/routeRequest.js';
import type { Response } from 'express';
import { catchAsync } from '@internetderdinge/api';
import * as storageUsageService from './storageUsage.service.js';

export const getOrganizationStorageUsage = catchAsync(async (req: Request, res: Response) => {
  res.send(await storageUsageService.getUsageSummary(req.params.organizationId));
});

export const updateOrganizationStorageLimit = catchAsync(async (req: Request, res: Response) => {
  res.send(
    await storageUsageService.updateLimit({
      organization: req.params.organizationId,
      limitBytes: req.body.limitMegabytes * 1024 * 1024,
    })
  );
});
