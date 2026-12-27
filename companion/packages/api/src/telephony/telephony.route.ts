import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { deviceApiKeyAuth } from '../devices/deviceAuth.middleware.js';
import * as controller from './telephony.controller.js';
import { validateTwilioWebhook } from './telephony.service.js';

const router = Router();

const deviceCallLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
});

const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 600,
  standardHeaders: true,
  legacyHeaders: false,
});

const requireTwilioSignature = async (req: Request, res: Response, next: NextFunction) => {
  if (!await validateTwilioWebhook(req)) {
    res.status(403).send({ message: 'Invalid Twilio signature' });
    return;
  }
  next();
};

const requireUuidParam = (name: string) => (req: Request, res: Response, next: NextFunction) => {
  const value = name === 'callId' ? req.params.callId : req.body?.[name];
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  ) {
    res.status(400).send({ message: `Invalid ${name}` });
    return;
  }
  next();
};

router.get('/device/token', deviceCallLimiter, deviceApiKeyAuth, controller.getDeviceToken);
router.post(
  '/device/calls',
  deviceCallLimiter,
  deviceApiKeyAuth,
  requireUuidParam('contactId'),
  controller.createOutboundCall
);
router.delete(
  '/device/calls/:callId',
  deviceCallLimiter,
  deviceApiKeyAuth,
  requireUuidParam('callId'),
  controller.releaseOutboundCall
);

router.post('/twilio/outgoing', webhookLimiter, requireTwilioSignature, controller.outgoingWebhook);
router.post('/twilio/incoming', webhookLimiter, requireTwilioSignature, controller.incomingWebhook);
router.post('/twilio/status', webhookLimiter, requireTwilioSignature, controller.statusWebhook);

export default router;
