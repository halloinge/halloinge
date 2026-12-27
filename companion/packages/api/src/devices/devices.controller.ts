import type { RouteRequest as Request } from '../types/routeRequest.js';
import type { Response } from 'express';
import { catchAsync, devicesService as internetderdingeDevicesService, iotDevicesService } from '@internetderdinge/api';

export const ledLight = catchAsync(async (req: Request, res: Response) => {
  const device = res.locals.pairedTargetDevice || (await internetderdingeDevicesService.getByIdWithIoT(req.params.deviceId));
  const ping = await iotDevicesService.ledLightHint(device.deviceId, req.body);
  res.send({ device, ping });
});
