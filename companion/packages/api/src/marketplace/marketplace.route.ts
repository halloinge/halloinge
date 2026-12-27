import { ApiError, auth, logger } from '@internetderdinge/api';
import { Router } from 'express';
import { canManageImages, companionActor, deviceActor, imageOperator } from './access.js';
import {
  configure, execute, install, invoke, listInstallations, previewGithub, reviewedImage, revocationImage, uninstall,
} from './installations.js';
import { catalog } from './packages.js';
import { changeImageApproval, listApprovedImages } from './runner.js';

const router = Router();
router.use((_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});

router.get('/device', async (req, res) => {
  res.json({ installations: await listInstallations(await deviceActor(req)) });
});
router.post('/device/:appId/actions', async (req, res) => {
  await execute(await deviceActor(req), req.params.appId, req.body);
  res.json({});
});

router.post('/device/:appId/invoke', async (req, res) => {
  res.json(await invoke(await deviceActor(req), req.params.appId, req.body, () => deviceActor(req)));
});

router.use('/patients', auth('getUsers'));
router.post('/patients/:patientId/github/preview', async (req, res) => {
  res.json(await previewGithub(await companionActor(req, req.params.patientId), req.body));
});
router.get('/patients/:patientId/runner/images', async (req, res) => {
  await imageOperator(req, req.params.patientId);
  res.json(await listApprovedImages());
});
router.post<{ patientId: string }>('/patients/:patientId/runner/approve',
  async (req, res, next) => {
    const actor = await imageOperator(req, req.params.patientId);
    res.locals.approval = { actor, image: await reviewedImage(actor, req.body) };
    next();
  },
  // Refresh the session and directory roles after the external GitHub request.
  auth('getUsers'),
  async (req, res) => {
    const { actor, image } = res.locals.approval;
    const current = await imageOperator(req, req.params.patientId);
    if (current.id !== actor.id || current.organization !== actor.organization) {
      throw new ApiError(403, 'Die Berechtigung hat sich geändert.');
    }
    const result = await changeImageApproval('approve', image);
    logger.info('Runner image approved', { operator: current.id, image });
    res.json(result);
  },
);
router.post('/patients/:patientId/runner/revoke', async (req, res) => {
  const actor = await imageOperator(req, req.params.patientId);
  const image = revocationImage(req.body);
  const result = await changeImageApproval('revoke', image);
  logger.info('Runner image revoked', { operator: actor.id, image });
  res.json(result);
});
router.post('/patients/:patientId/:appId/invoke', async (req, res) => {
  res.json(await invoke(await companionActor(req, req.params.patientId), req.params.appId, req.body,
    () => companionActor(req, req.params.patientId)));
});
router.get('/patients/:patientId', async (req, res) => {
  const actor = await companionActor(req, req.params.patientId);
  res.json({
    canManage: actor.canManage, canManageImages: canManageImages(req, actor),
    catalog, installations: await listInstallations(actor),
  });
});
router.put('/patients/:patientId/:appId', async (req, res) => {
  await install(await companionActor(req, req.params.patientId), req.params.appId, req.body,
    () => companionActor(req, req.params.patientId));
  res.json({});
});
router.patch('/patients/:patientId/:appId', async (req, res) => {
  await configure(await companionActor(req, req.params.patientId), req.params.appId, req.body,
    () => companionActor(req, req.params.patientId));
  res.json({});
});
router.delete('/patients/:patientId/:appId', async (req, res) => {
  await uninstall(await companionActor(req, req.params.patientId), req.params.appId);
  res.json({});
});
router.post('/patients/:patientId/:appId/actions', async (req, res) => {
  await execute(await companionActor(req, req.params.patientId), req.params.appId, req.body);
  res.json({});
});

export default router;
