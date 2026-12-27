import type { RouteRequest as Request } from '../types/routeRequest.js';
import { Router, type Response } from 'express';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { auth, validateDevice, catchAsync, ApiError } from '@internetderdinge/api';
import { rateLimit } from 'express-rate-limit';
import Remote from './remote.model.js';
import { activeRemote, digest, encryptGrant, provisionRemote, remoteConfig } from './remote.service.js';

const router = Router();
router.use((req, res, next) => {
  // Custom device credentials must not reach error telemetry request headers.
  res.locals.haTunnelKey = req.get('x-ha-tunnel-key');
  delete req.headers['x-ha-tunnel-key'];
  res.set('Cache-Control', 'no-store');
  next();
});
const limiter = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false });

// FRP's private plugin service calls this with an installation-specific key.
router.post(
  '/tunnel/authorize',
  catchAsync(async (req: Request, res: Response) => {
    const id = req.body?.deviceId;
    const token = res.locals.haTunnelKey || '';
    delete res.locals.haTunnelKey;
    if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw new ApiError(401, 'Invalid tunnel credential');
    const remote = await activeRemote(id);
    if (!timingSafeEqual(Buffer.from(digest(token)), Buffer.from(remote.tokenHash)))
      throw new ApiError(401, 'Invalid tunnel credential');
    await Remote.updateOne({ _id: remote._id, tokenHash: remote.tokenHash }, { $set: { lastSeenAt: new Date() } });
    res.json({ domain: `${id}.${remoteConfig().domain}` });
  })
);

router.get(
  '/:deviceId/status',
  auth('getUsers'),
  validateDevice,
  catchAsync(async (req: Request, res: Response) => {
    let configured = true;
    try {
      remoteConfig();
    } catch {
      configured = false;
    }
    let enabled = false;
    let tunnelConnected = false;
    try {
      const remote = await activeRemote(req.params.deviceId);
      enabled = true;
      tunnelConnected = Boolean(remote.lastSeenAt && Date.now() - new Date(remote.lastSeenAt).getTime() < 90_000);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
    }
    res.json({ configured, enabled, tunnelConnected });
  })
);
router.post(
  '/:deviceId/provision',
  limiter,
  auth('manageUsers'),
  validateDevice,
  catchAsync(async (req: Request, res: Response) => {
    res.json(await provisionRemote(req.params.deviceId));
  })
);
router.delete(
  '/:deviceId',
  auth('manageUsers'),
  validateDevice,
  catchAsync(async (req: Request, res: Response) => {
    await Remote.updateOne({ device: req.params.deviceId }, { $set: { enabled: false } });
    res.status(204).end();
  })
);
// Re-run caretaker authentication and organization membership for every gateway request.
router.get(
  '/:deviceId/authorize',
  auth('getUsers'),
  validateDevice,
  catchAsync(async (req: Request, res: Response) => {
    const remote = await activeRemote(req.params.deviceId);
    res.json({ revision: remote.tokenHash });
  })
);
router.post(
  '/:deviceId/launch',
  limiter,
  auth('getUsers'),
  validateDevice,
  catchAsync(async (req: Request, res: Response) => {
    const authorization = req.get('authorization') || '';
    if (!/^Bearer \S+$/i.test(authorization) || authorization.length > 16384)
      throw new ApiError(401, 'Bitte erneut in der Companion App anmelden.');
    const remote = await activeRemote(req.params.deviceId);
    const { domain } = remoteConfig();
    const host = `${req.params.deviceId}.${domain}`;
    const ticket = encryptGrant({
      host,
      deviceId: req.params.deviceId,
      authorization,
      revision: remote.tokenHash,
      exp: Date.now() + 60_000,
      jti: randomBytes(24).toString('hex'),
    });
    res.json({ url: `https://${host}/_omat/launch`, ticket });
  })
);
export default router;
