import { configuredPhotoGallery } from '../apps/photoGallerySettings.js';
import type { RouteRequest as Request } from '../types/routeRequest.js';
import { configuredDeviceUiSettings } from '../apps/deviceUiSettings.js';
import { configuredAnalysisModels } from '../apps/analysisModelSettings.js';
import type { Response } from 'express';
import httpStatus from 'http-status';
import { logger, ApiError, catchAsync, devicesService } from '@internetderdinge/api';
import * as devicePairingService from './devicePairing.service.js';
import * as appsService from '../apps/apps.service.js';
import { configuredRadioStations } from '../apps/radioStations.js';
import { configuredMainMenuItems, configuredMainMenuIconStyle } from '../apps/mainMenuApps.js';
import { DEFAULT_REALTIME_VOICE } from '../apps/realtimeVoices.js';
import {
  DEFAULT_VOICE_ASSISTANT_PROMPT,
  DEFAULT_VOICE_ASSISTANT_REALTIME_MODEL,
  DEFAULT_VOICE_ASSISTANT_SHOW_BUTTON,
  DEFAULT_VOICE_ASSISTANT_SPEAKING_SPEED,
  DEFAULT_VOICE_ASSISTANT_TRANSCRIPTION_HINTS,
  DEFAULT_VOICE_ASSISTANT_TRANSCRIPTION_MODEL,
} from '../apps/voiceAssistantSettings.js';
import { configuredMovementCoachSettings } from '../apps/movementCoachSettings.js';
import * as dailyRoutineResponsesService from '../dailyRoutines/dailyRoutineResponses.service.js';
import {
  configuredActivationEntries,
  configuredBiographyEntries,
  configuredMovementEntries,
} from '../apps/wellbeingContent.js';
import { configuredHomeScreen } from '../apps/homeScreenSettings.js';
import { configuredOfficialWarnings } from '../apps/officialWarningSettings.js';
import { getOfficialWarnings } from './officialWarnings.service.js';
import { configuredPictureQuizEntries } from '../apps/pictureQuiz.js';
import { configuredControllerSettings } from '../apps/controllerSettings.js';
import { configuredNewsSourceIds, configuredNewsSources } from '../apps/newsSources.js';
import { getNews } from '../apps/newsFeed.service.js';

export const startPairing = catchAsync(async (req: Request, res: Response) => {
  const pairing = await devicePairingService.startPairing(req.body);
  res.status(httpStatus.CREATED).send(pairing);
});

export const claimPairing = catchAsync(async (req: Request, res: Response) => {
  const result = await devicePairingService.claimPairing({
    pairingId: req.params.pairingId,
    pairingSecret: req.body.pairingSecret,
    organization: req.body.organization,
    name: req.body.name,
    claimedBy: (req as any).auth.sub,
  });
  res.status(httpStatus.CREATED).send(result);
});

export const exchangePairing = catchAsync(async (req: Request, res: Response) => {
  const result = await devicePairingService.exchangePairing({
    pairingId: req.params.pairingId,
    pairingSecret: req.body.pairingSecret,
  });
  res.status(result.status === 'pending' ? httpStatus.ACCEPTED : httpStatus.OK).send(result);
});

export const reconnectPairing = catchAsync(async (req: Request, res: Response) => {
  const device: any = await devicesService.getById(req.params.deviceId);
  if (!device) throw new ApiError(httpStatus.NOT_FOUND, 'AvatarMediKi nicht gefunden.');
  const result = await devicePairingService.claimPairing({
    pairingId: req.body.pairingId,
    pairingSecret: req.body.pairingSecret,
    organization: String(device.organization),
    claimedBy: (req as any).auth.sub,
    reconnectDeviceId: req.params.deviceId,
  });
  res.status(httpStatus.CREATED).send(result);
});

export const getCurrentDevice = catchAsync(async (_req: Request, res: Response) => {
  const device = res.locals.device;
  const defaultRadioStations = configuredRadioStations(null);
  const settings = res.locals.deviceSettings || {
    mainMenu: { items: configuredMainMenuItems(null), iconStyle: configuredMainMenuIconStyle(null) },
    homeScreen: configuredHomeScreen(null),
    photoGallery: configuredPhotoGallery(null),
    controller: configuredControllerSettings(null),
    deviceUi: configuredDeviceUiSettings(null),
    analysisModels: configuredAnalysisModels(null),
    voiceAssistant: {
      showButton: DEFAULT_VOICE_ASSISTANT_SHOW_BUTTON,
      voice: DEFAULT_REALTIME_VOICE,
      realtimeModel: DEFAULT_VOICE_ASSISTANT_REALTIME_MODEL,
      transcriptionModel: DEFAULT_VOICE_ASSISTANT_TRANSCRIPTION_MODEL,
      transcriptionHints: DEFAULT_VOICE_ASSISTANT_TRANSCRIPTION_HINTS,
      prompt: DEFAULT_VOICE_ASSISTANT_PROMPT,
      speakingSpeed: DEFAULT_VOICE_ASSISTANT_SPEAKING_SPEED,
    },
    movementCoach: configuredMovementCoachSettings(null),
    dailyRoutines: { entries: [] },
    activation: { entries: configuredActivationEntries(null) },
    movement: { entries: configuredMovementEntries(null) },
    biography: { entries: configuredBiographyEntries(null) },
    pictureQuiz: { entries: configuredPictureQuizEntries(null) },
    providers: { entries: [] },
    calendar: { entries: [] },
    clock: { timeZone: null },
    weather: { location: null },
    officialWarnings: configuredOfficialWarnings(null),
    radio: {
      stationIds: defaultRadioStations.map(({ id }) => id),
      stations: defaultRadioStations,
    },
    news: {
      sourceIds: configuredNewsSourceIds(null),
      sources: configuredNewsSources(null),
    },
    spotify: { playlists: [] },
    youtube: { playlists: [] },
    call: { twilioConfigured: false, contacts: [] },
    photoHunt: null,
  };
  res.send({
    id: device.id,
    deviceId: device.deviceId,
    kind: device.kind,
    name: device.name || device.meta?.name,
    organization: device.organization,
    patient: device.patient || null,
    settings,
  });
});

export const getCurrentDeviceOfficialWarnings = catchAsync(async (_req: Request, res: Response) => {
  try {
    const settings = configuredOfficialWarnings(res.locals.deviceSettings?.officialWarnings);
    res.setHeader('cache-control', 'private, max-age=30');
    res.send(await getOfficialWarnings(settings));
  } catch {
    logger.error('Official warnings request failed');
    res.status(httpStatus.BAD_GATEWAY).send({ message: 'Amtliche Warnungen sind derzeit nicht erreichbar' });
  }
});

export const getCurrentDeviceNews = catchAsync(async (_req: Request, res: Response) => {
  const device = res.locals.device;
  let newsSettings: any = null;
  if (device.patient) {
    const entry: any = await appsService.getByPatient(String(device.patient));
    if (entry && String(entry.organization) === String(device.organization)) {
      newsSettings = entry.news;
    }
  }
  res.setHeader('cache-control', 'private, max-age=300');
  res.send(await getNews(newsSettings?.sourceIds, newsSettings?.customSources));
});

export const getDeviceLastSeen = catchAsync(async (req: Request, res: Response) => {
  const { deviceId } = req.params;
  const lastSeenAt = await devicePairingService.getDeviceLastSeenAt(deviceId);
  res.send({ lastSeenAt: lastSeenAt?.toISOString() || null });
});

export const updateCurrentDevicePhotoHunt = catchAsync(async (req: Request, res: Response) => {
  const device = res.locals.device;
  if (!device.patient) {
    res.status(httpStatus.NOT_FOUND).send({ message: 'No patient is assigned to this device' });
    return;
  }
  const entry: any = await appsService.updatePhotoHuntStatus(
    String(device.patient),
    String(device.organization),
    req.body.taskId,
    req.body.status
  );
  if (!entry) {
    res.status(httpStatus.NOT_FOUND).send({ message: 'Photo hunt not found' });
    return;
  }
  res.send({ updated: true });
});

export const recordCurrentDeviceDailyRoutineResponse = catchAsync(async (req: Request, res: Response) => {
  const device = res.locals.device;
  if (!device.patient) {
    res.status(httpStatus.NOT_FOUND).send({ message: 'No patient is assigned to this device' });
    return;
  }

  const entry: any = await appsService.getByPatient(String(device.patient));
  if (!entry || String(entry.organization) !== String(device.organization)) {
    res.status(httpStatus.NOT_FOUND).send({ message: 'Daily routine settings not found' });
    return;
  }

  const configuredRoutine = appsService
    .configuredDailyRoutines(entry.dailyRoutines?.entries)
    .find(({ id }) => id === req.body.routineId);
  const configuredOption = configuredRoutine?.responseOptions.find(({ id }) => id === req.body.response.id);
  const respondedAt = new Date(req.body.respondedAt);
  const latestAllowedResponse = Date.now() + 10 * 60 * 1000;
  const earliestAllowedResponse = Date.now() - 31 * 24 * 60 * 60 * 1000;
  if (respondedAt.getTime() < earliestAllowedResponse || respondedAt.getTime() > latestAllowedResponse) {
    res.status(httpStatus.BAD_REQUEST).send({ message: 'Routine response timestamp is outside the accepted window' });
    return;
  }

  await dailyRoutineResponsesService.record({
    patient: String(device.patient),
    organization: String(device.organization),
    device: String(device.id),
    routineId: req.body.routineId,
    kind: configuredRoutine?.kind || req.body.kind,
    title: configuredRoutine?.title || req.body.title,
    prompt: configuredRoutine?.prompt || req.body.prompt,
    occurrenceDate: req.body.occurrenceDate,
    scheduledTime: configuredRoutine?.time || req.body.scheduledTime,
    timeZone: req.body.timeZone,
    response: {
      id: configuredOption?.id || req.body.response.id,
      label: configuredOption?.label || req.body.response.label,
    },
    respondedAt: req.body.respondedAt,
  });
  res.send({ recorded: true });
});

export const revokeDeviceCredential = catchAsync(async (req: Request, res: Response) => {
  const result = await devicePairingService.revokeDeviceCredential(req.params.deviceId);
  res.send(result);
});

const devicePhotoMetadata = (photo: any) => ({
  id: String(photo._id),
  caption: photo.caption || '',
  description: photo.description || '',
  contentType: photo.contentType,
  size: photo.size,
});

export const listCurrentDevicePhotos = catchAsync(async (_req: Request, res: Response) => {
  const device = res.locals.device;
  if (!device.patient) {
    res.send({ results: [] });
    return;
  }
  const entry: any = await appsService.getByPatient(String(device.patient));
  if (!entry || String(entry.organization) !== String(device.organization)) {
    res.send({ results: [] });
    return;
  }
  res.send({ results: (entry.photos || []).map(devicePhotoMetadata) });
});

export const getCurrentDevicePhoto = catchAsync(async (req: Request, res: Response) => {
  const device = res.locals.device;
  if (!device.patient) {
    res.status(httpStatus.NOT_FOUND).send({ message: 'Photo not found' });
    return;
  }
  const result: any = await appsService.getPhoto(String(device.patient), req.params.photoId);
  const photo = result?.photo;
  if (!photo || String(result.organization) !== String(device.organization)) {
    res.status(httpStatus.NOT_FOUND).send({ message: 'Photo not found' });
    return;
  }
  res.type(photo.contentType).set('cache-control', 'private, no-store').send(photo.data);
});
