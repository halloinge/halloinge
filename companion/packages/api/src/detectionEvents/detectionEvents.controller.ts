import type { RouteRequest as Request } from '../types/routeRequest.js';
import type { Response } from 'express';
import httpStatus from 'http-status';
import { catchAsync } from '@internetderdinge/api';
import * as detectionEventsService from './detectionEvents.service.js';

export const listDetectionEvents = catchAsync(async (req: Request, res: Response) => {
  const results = await detectionEventsService.listForPatient({
    patientId: req.params.patientId,
    type: typeof req.query.type === 'string' ? req.query.type : undefined,
    limit: typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined,
  });
  res.send({ results });
});

export const getEvidenceFrame = catchAsync(async (req: Request, res: Response) => {
  const frame = await detectionEventsService.getEvidenceFrame({
    patientId: req.params.patientId,
    eventId: req.params.eventId,
    frameId: req.params.frameId,
  });
  if (!frame) {
    res.status(httpStatus.NOT_FOUND).send({ message: 'Evidence frame not found' });
    return;
  }
  res
    .type(frame.contentType)
    .set({
      'cache-control': 'private, no-store',
      'content-length': String(frame.size),
      'x-content-type-options': 'nosniff',
    })
    .send(frame.data);
});

export const updateFeedback = catchAsync(async (req: Request, res: Response) => {
  const result = await detectionEventsService.setFeedback({
    patientId: req.params.patientId,
    eventId: req.params.eventId,
    rating: req.body.rating,
    note: req.body.note,
    updatedBy: (res.req as any).auth?.sub,
  });
  if (!result) {
    res.status(httpStatus.NOT_FOUND).send({ message: 'Detection event not found' });
    return;
  }
  res.send(result);
});
