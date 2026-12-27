import type { RouteRequest as Request } from '../types/routeRequest.js';
import * as appsService from '../apps/apps.service.js';
import { configuredAnalysisModels } from '../apps/analysisModelSettings.js';
import httpStatus from 'http-status';
import type { Response } from 'express';
import { catchAsync, devicesService } from '@internetderdinge/api';
import * as aiService from './ai.service.js';
import * as elevenlabsService from './elevenlabs.service.js';
import * as yoloService from './yolo/yolo.service.js';
import { AiBudgetExceededError } from '../aiUsage/aiUsage.service.js';
import { pick } from '@internetderdinge/api';
export const analyseVideo = catchAsync(async (req: Request, res: Response): Promise<void> => {
  let result;
  const device: any = await devicesService.getById(req.params.deviceId);
  const organization = String(device?.organization || '');
  if (!organization) {
    res.status(httpStatus.BAD_REQUEST).send({ error: 'Device organization is required for AI budget enforcement' });
    return;
  }
  if (req.body.detect === 'yolo') {
    result = await yoloService.analyseVideoYolo(req.body);
  } else {
    try {
      const settings: any = device.patient ? await appsService.getByPatient(String(device.patient)) : null;
      const modelChoice = settings && String(settings.organization) === organization
        ? configuredAnalysisModels(settings.analysisModels).companionVideo : 'default';
      result = await aiService.analyseVideo({ ...req.body, organization, modelChoice });
    } catch (error) {
      if (error instanceof AiBudgetExceededError) {
        res.status(error.status).send({ code: error.code, message: error.message, exceeded: error.exceeded });
        return;
      }
      throw error;
    }
  }
  if (!result) {
    res.status(httpStatus.BAD_GATEWAY).send({ error: 'AI response parsing failed' });
    return;
  }
  await aiService.logAiRequest({
    type: req.body.detect,
    deviceId: req.params.deviceId,
    meta: result,
    organization,
  });
  res.status(httpStatus.CREATED).send(result);
});

export const logAiRequest = catchAsync(async (req: Request, res: Response): Promise<void> => {
  const { type, meta, calendarEntries, patient, organization, event } = req.body;
  const deviceId = req.params.deviceId;
  if (!type || !deviceId) {
    res.status(httpStatus.BAD_REQUEST).send({ error: 'Type and deviceId are required' });
    return;
  }
  const result = await aiService.logAiRequest({
    type,
    deviceId,
    meta,
    calendarEntries,
    patient,
    organization,
    event,
  });
  res.status(httpStatus.CREATED).send(result);
});

export const generateAudio = catchAsync(async (req: Request, res: Response): Promise<void> => {
  await elevenlabsService.generateAudio(req, res);
  if (!res.headersSent) res.status(httpStatus.CREATED).end();
});

export const generateText = catchAsync(async (req: Request, res: Response): Promise<void> => {
  const result = await aiService.generateText(req.body);
  res.status(httpStatus.CREATED).send(result);
});

export const getAiByDeviceId = catchAsync(async (req: Request, res: Response): Promise<void> => {
  const filter = pick(req.query, ['device', 'role', 'organization', 'patient']);
  const options = { ...pick(req.query, ['sortBy', 'page']), limit: 1000 };

  const result = await aiService.getAiByDeviceId(filter, options);
  res.status(httpStatus.OK).send(result);
});
