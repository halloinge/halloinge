import { prepareEveryday } from './everyday.service.js';
import { audiobooks, settingsForCompanion } from './everyday.js';
import type { RouteRequest as Request } from '../types/routeRequest.js';
import { searchPlaylists as searchYouTubePlaylists } from '../devices/deviceYoutube.service.js';
import { searchSpotifyPlaylists, SpotifySearchError } from './spotifySearch.service.js';
import { configuredAnalysisModels } from './analysisModelSettings.js';
import { mailboxMetadata } from './familyMailboxMetadata.js';
import type { Response } from 'express';
import { logger, ApiError, catchAsync, usersService } from '@internetderdinge/api';
import httpStatus from 'http-status';
import * as appsService from './apps.service.js';
import { DEFAULT_YOUTUBE_PLAYLISTS } from '../devices/deviceYoutube.defaults.js';
import { configuredRadioStations } from './radioStations.js';
import { getRadioCatalog, resolveRadioStationIds } from './radioCatalog.service.js';
import { configuredMainMenuItems, configuredMainMenuIconStyle } from './mainMenuApps.js';
import { configuredRealtimeVoice } from './realtimeVoices.js';
import {
  configuredVoiceAssistantPrompt,
  configuredVoiceAssistantRealtimeModel,
  configuredVoiceAssistantShowButton,
  configuredVoiceAssistantSpeakingSpeed,
  configuredVoiceAssistantTranscriptionHints,
  configuredVoiceAssistantTranscriptionModel,
} from './voiceAssistantSettings.js';
import { configuredMovementCoachSettings } from './movementCoachSettings.js';
import { configuredClockSettings } from './clockSettings.js';
import { withProgramme } from './programme.js';
import { broadcastSettingsChanged } from '../routes/v1/companionSync.ws.js';
import * as dailyRoutineResponsesService from '../dailyRoutines/dailyRoutineResponses.service.js';
import { configuredActivationEntries, configuredBiographyEntries, configuredMovementEntries } from './wellbeingContent.js';
import { configuredHomeScreen } from './homeScreenSettings.js';
import { configuredOfficialWarnings } from './officialWarningSettings.js';
import { searchOfficialWarningRegions } from './officialWarningRegions.service.js';
import { configuredPictureQuizEntries } from './pictureQuiz.js';
import { configuredControllerSettings } from './controllerSettings.js';
import { StorageQuotaExceededError } from '../storageUsage/storageUsage.service.js';
import { configuredPhotoGallery } from './photoGallerySettings.js';
import { configuredDeviceUiSettings } from './deviceUiSettings.js';
import {
  NEWS_SOURCES,
  configuredCustomNewsSources,
  configuredNewsSourceIds,
  configuredNewsSources,
  publicNewsSource,
} from './newsSources.js';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 30 * 1024 * 1024;

const photoMetadata = (photo: any) => ({
  id: String(photo._id),
  caption: photo.caption || '',
  description: photo.description || '',
  contentType: photo.contentType,
  size: photo.size,
  ...mailboxMetadata(photo),
});

const homeScreenTextMetadata = (entry: any) => ({
  id: String(entry._id),
  text: entry.text,
  backgroundColor: entry.backgroundColor,
  textColor: entry.textColor,
  ...mailboxMetadata(entry),
});

export const settingsFor = (entry: any) => {
  const radioStations = configuredRadioStations(entry?.radio?.stations, entry?.radio?.stationIds);
  const customNewsSources = configuredCustomNewsSources(entry?.news?.customSources);
  return {
    mainMenu: {
      items: configuredMainMenuItems(entry?.mainMenu?.items),
      iconStyle: configuredMainMenuIconStyle(entry?.mainMenu?.iconStyle),
    },
    homeScreen: configuredHomeScreen(entry?.homeScreen),
    photoGallery: configuredPhotoGallery(entry?.photoGallery),
    intakeDetection: { withoutAnaboxTrigger: entry?.intakeDetection?.withoutAnaboxTrigger === true, triggerSource: entry?.intakeDetection?.triggerSource || 'anabox', puckAddress: entry?.intakeDetection?.puckAddress || null, dailyTimes: entry?.intakeDetection?.dailyTimes || [], timeZone: entry?.intakeDetection?.timeZone || 'Europe/Berlin', saveAllFrames: entry?.intakeDetection?.saveAllFrames === true, mediaPipeAllFrames: entry?.intakeDetection?.mediaPipeAllFrames === true, enableMediaPipe: entry?.intakeDetection?.enableMediaPipe === true, generatePreviews: entry?.intakeDetection?.generatePreviews === true, enabled: entry?.intakeDetection?.enabled === true, timeoutMinutes: entry?.intakeDetection?.timeoutMinutes || 60 },
    deviceUi: configuredDeviceUiSettings(entry?.deviceUi),
    homeScreenTexts: {
      entries: (entry?.homeScreenTexts || []).map(homeScreenTextMetadata),
    },
    controller: configuredControllerSettings(entry?.controller),
    analysisModels: configuredAnalysisModels(entry?.analysisModels),
    voiceAssistant: {
      showButton: configuredVoiceAssistantShowButton(entry?.voiceAssistant?.showButton),
      voice: configuredRealtimeVoice(entry?.voiceAssistant?.voice),
      realtimeModel: configuredVoiceAssistantRealtimeModel(entry?.voiceAssistant?.realtimeModel),
      transcriptionModel: configuredVoiceAssistantTranscriptionModel(entry?.voiceAssistant?.transcriptionModel),
      transcriptionHints: configuredVoiceAssistantTranscriptionHints(entry?.voiceAssistant?.transcriptionHints),
      prompt: configuredVoiceAssistantPrompt(entry?.voiceAssistant?.prompt),
      speakingSpeed: configuredVoiceAssistantSpeakingSpeed(entry?.voiceAssistant?.speakingSpeed),
    },
    movementCoach: configuredMovementCoachSettings(entry?.movementCoach),
    dailyRoutines: {
      entries: appsService.configuredDailyRoutines(entry?.dailyRoutines?.entries),
    },
    activation: {
      entries: configuredActivationEntries(entry?.activation?.entries),
    },
    movement: {
      entries: configuredMovementEntries(entry?.movement?.entries),
    },
    biography: {
      entries: configuredBiographyEntries(entry?.biography?.entries),
    },
    pictureQuiz: {
      entries: configuredPictureQuizEntries(entry?.pictureQuiz?.entries),
    },
    providers: {
      entries: appsService.configuredProviders(entry?.providers?.entries),
    },
    calendar: {
      entries: appsService.configuredCalendarEntries(entry?.calendar?.entries),
    },
    clock: configuredClockSettings(entry?.clock),
    weather: { location: entry?.weather?.location || null },
    officialWarnings: configuredOfficialWarnings(entry?.officialWarnings),
    radio: { stationIds: radioStations.map(({ id }) => id), stations: radioStations },
    news: {
      sourceIds: configuredNewsSourceIds(entry?.news?.sourceIds, customNewsSources),
      sources: configuredNewsSources(entry?.news?.sourceIds, customNewsSources),
      customSources: customNewsSources,
    },
    spotify: {
      playlists: (entry?.spotify?.playlists || []).map((playlist: any) => ({
        playlistId: playlist.playlistId,
        name: playlist.name,
      })),
    },
    youtube: {
      playlists: (entry?.youtube?.playlists || []).map((playlist: any) => ({
          ...(playlist.latestFirst === true ? { latestFirst: true } : {}),
        playlistId: playlist.playlistId,
        name: playlist.name,
      })),
    },
    call: {
      twilioPhoneNumber: entry?.call?.twilioPhoneNumber || null,
      allowUnknownIncoming: entry?.call?.allowUnknownIncoming === true,
      contacts: (entry?.call?.contacts || []).map((contact: any) => ({
        id: contact.kind === 'phone' ? String(contact.contactId) : String(contact.user),
        kind: contact.kind === 'phone' ? 'phone' : 'memo',
        name: contact.name || 'Unbekannter Kontakt',
        ...(contact.kind !== 'phone' && contact.acceptsNeeds === true ? { acceptsNeeds: true } : {}),
        ...(contact.kind !== 'phone' && contact.acceptsCallbacks === true ? { acceptsCallbacks: true } : {}),
        ...(typeof contact.image === 'string' && contact.image ? { image: contact.image } : {}),
        ...(contact.kind === 'phone' && contact.phoneNumber ? { phoneNumber: contact.phoneNumber } : {}),
        ...(contact.kind === 'phone' && contact.phoneType ? { phoneType: contact.phoneType } : {}),
      })),
    },
    photoHunt:
      entry?.photoHunt?.taskId && entry?.photoHunt?.selectedAt
        ? {
            taskId: entry.photoHunt.taskId,
            status: entry.photoHunt.status || 'ready',
            selectedAt: new Date(entry.photoHunt.selectedAt).toISOString(),
            completedAt: entry.photoHunt.completedAt ? new Date(entry.photoHunt.completedAt).toISOString() : null,
          }
        : null,
  };
};

export const deviceSettingsFor = (entry: any) => {
  const settings = settingsFor(entry);
  const books = audiobooks.safeParse(entry?.everyday?.books);
  const callContacts = settings.call.contacts.map(
    ({ phoneNumber: _phoneNumber, phoneType: _phoneType, ...contact }: any) => contact
  );
  const contactIds = new Set(callContacts.map(({ id }: any) => id));
  const providerContacts = settings.providers.entries.flatMap((provider: any) => {
    if (contactIds.has(provider.id)) return [];
    contactIds.add(provider.id);
    return [{ id: provider.id, kind: 'phone' as const, name: provider.name }];
  });
  return {
    ...settings,
    ...(books.success && books.data.length ? { books: books.data } : {}),
    calendar: { entries: appsService.mergedCalendarEntries(entry) },
    providers: {
      entries: settings.providers.entries.map(
        ({ phoneNumber: _phoneNumber, phoneType: _phoneType, ...provider }: any) => provider
      ),
    },
    news: {
      sourceIds: settings.news.sourceIds,
      sources: settings.news.sources,
    },
    call: {
      twilioConfigured: Boolean(settings.call.twilioPhoneNumber),
      contacts: [...callContacts, ...providerContacts],
    },
  };
};

const responseFor = (patientId: string, entry: any) => ({
  id: patientId,
  patient: patientId,
  ...settingsFor(entry),
  everyday: settingsForCompanion(entry?.everyday),
});

function displayName(user: any): string {
  const name = `${user?.meta?.firstName || ''} ${user?.meta?.lastName || ''}`.trim();
  return name || user?.name || user?.email || 'Unbekannter Kontakt';
}

async function resolveCallContacts(
  contacts: Array<
    | { kind?: 'memo'; userId: string; name?: string; image?: string; acceptsCallbacks?: boolean; acceptsNeeds?: boolean }
    | { kind: 'phone'; id: string; phoneNumber: string; phoneType: 'landline' | 'mobile'; name: string; image?: string }
  >,
  organization: string
) {
  return Promise.all(
    contacts.map(async (contact) => {
      if (contact.kind === 'phone') {
        return {
          kind: 'phone' as const,
          contactId: contact.id,
          phoneNumber: contact.phoneNumber,
          phoneType: contact.phoneType,
          name: contact.name.trim(),
          ...(contact.image ? { image: contact.image } : {}),
        };
      }
      const user: any = await usersService.getById(contact.userId);
      if (!user || String(user.organization) !== String(organization)) {
        throw new ApiError(httpStatus.FORBIDDEN, 'A call contact is not part of this organization');
      }
      return {
        kind: 'memo' as const,
        user: contact.userId,
        ...(contact.acceptsNeeds === true ? { acceptsNeeds: true } : {}),
        ...(contact.acceptsCallbacks === true ? { acceptsCallbacks: true } : {}),
        name: contact.name?.trim() || displayName(user),
        ...(contact.image ? { image: contact.image } : {}),
      };
    })
  );
}

export const getApps = catchAsync(async (req: Request, res: Response) => {
  const entry = await appsService.getByPatient(req.params.patientId);
  res.send(responseFor(req.params.patientId, entry));
});

export const getCalendar = catchAsync(async (req: Request, res: Response) => {
  const entry = await appsService.getByPatient(req.params.patientId);
  const entries = await withProgramme(appsService.mergedCalendarEntries(entry), String(res.locals?.appsPatient?.organization),
    req.params.patientId, (entry?.call?.contacts || []).filter(contact => contact.kind !== 'phone').map(contact => String(contact.user)));
  const member = res.locals?.appsMember;
  const guestId = String(member?.id || member?._id || '');
  const permitted = guestId && entry?.call?.contacts?.some(contact =>
    contact.kind !== 'phone' && String(contact.user) === guestId);
  const invitationIds = permitted ? entries.filter(item => !item.meetingCancelled && item.meetingGuests?.includes(guestId)).map(item => item.id) : [];
  res.send({ entries, ...(invitationIds.length ? { invitationIds } : {}) });
});

export const getRadioStations = catchAsync(async (req: Request, res: Response) => {
  const entry: any = await appsService.getByPatient(req.params.patientId);
  const catalog = await getRadioCatalog({
    location: entry?.weather?.location || 'Leipzig',
    query: req.query.q,
    tag: req.query.tag,
    limit: Number(req.query.limit) || 36,
  });
  res.send({
    ...catalog,
    selected: configuredRadioStations(entry?.radio?.stations, entry?.radio?.stationIds),
  });
});

export const getNewsSources = catchAsync(async (req: Request, res: Response) => {
  const entry: any = await appsService.getByPatient(req.params.patientId);
  const customSources = configuredCustomNewsSources(entry?.news?.customSources);
  res.send({
    sources: NEWS_SOURCES.map(publicNewsSource),
    selected: configuredNewsSources(entry?.news?.sourceIds, customSources),
    customSources,
  });
});

export const getOfficialWarningRegions = catchAsync(async (req: Request, res: Response) => {
  try {
    res.send({ results: await searchOfficialWarningRegions(req.query.q) });
  } catch {
    logger.error('Official warning region search failed');
    throw new ApiError(httpStatus.BAD_GATEWAY, 'Die Ortssuche für amtliche Warnungen ist derzeit nicht erreichbar');
  }
});

export const updateApps = catchAsync(async (req: Request, res: Response) => {
  const call = req.body.call
    ? {
        contacts: await resolveCallContacts(req.body.call.contacts, req.body.organization),
        twilioPhoneNumber: req.body.call.twilioPhoneNumber,
        allowUnknownIncoming: req.body.call.allowUnknownIncoming,
      }
    : undefined;
  let radio;
  if (req.body.radio) {
    const stations = await resolveRadioStationIds(req.body.radio.stationIds);
    if (stations.length !== req.body.radio.stationIds.length) {
      throw new ApiError(httpStatus.BAD_REQUEST, 'At least one selected radio station is no longer available');
    }
    radio = { stationIds: stations.map(({ id }) => id), stations };
  }
  const entry = await appsService.upsertByPatient({
    patient: req.params.patientId,
    organization: req.body.organization,
    everyday: await prepareEveryday(req.body.everyday, req.params.patientId),
    mainMenu: req.body.mainMenu,
    homeScreen: req.body.homeScreen,
    photoGallery: req.body.photoGallery,
    intakeDetection: req.body.intakeDetection,
    deviceUi: req.body.deviceUi,
    controller: req.body.controller,
    analysisModels: req.body.analysisModels,
    voiceAssistant: req.body.voiceAssistant,
    movementCoach: req.body.movementCoach,
    dailyRoutines: req.body.dailyRoutines,
    activation: req.body.activation,
    movement: req.body.movement,
    biography: req.body.biography,
    pictureQuiz: req.body.pictureQuiz,
    providers: req.body.providers,
    calendar: req.body.calendar,
    clock: req.body.clock,
    weather: req.body.weather,
    officialWarnings: req.body.officialWarnings,
    call,
    radio,
    news: req.body.news
      ? (() => {
          const customSources = configuredCustomNewsSources(req.body.news.customSources);
          return {
            sourceIds: configuredNewsSourceIds(req.body.news.sourceIds, customSources),
            customSources,
          };
        })()
      : undefined,
    spotify: req.body.spotify,
    youtube: req.body.youtube,
    photoHunt: req.body.photoHunt,
  });
  if (!entry) throw new ApiError(httpStatus.CONFLICT, 'Eine Albumdatei ist nicht mehr verfügbar.');
  broadcastSettingsChanged({
    patientId: req.params.patientId,
    organization: String(entry.organization),
    desiredState: deviceSettingsFor(entry),
  });
  res.send(responseFor(req.params.patientId, entry));
});

export const listDailyRoutineResponses = catchAsync(async (req: Request, res: Response) => {
  const results = await dailyRoutineResponsesService.listForPatient({
    patient: req.params.patientId,
    limit: Number(req.query.limit) || 100,
  });
  res.send({ results });
});

export const listPhotos = catchAsync(async (req: Request, res: Response) => {
  const entry: any = await appsService.getByPatient(req.params.patientId);
  res.send({ results: (entry?.photos || []).map(photoMetadata) });
});

const photoPresentationResponse = (entry: any) => ({
  photoPresentation: configuredHomeScreen(entry?.homeScreen).photoPresentation,
});

export const getHomeScreenPhotoPresentation = catchAsync(async (req: Request, res: Response) => {
  const entry: any = await appsService.getByPatient(req.params.patientId);
  res.send(photoPresentationResponse(entry));
});

export const setHomeScreenPhotoPresentation = catchAsync(async (req: Request, res: Response) => {
  const entry: any = await appsService.setHomeScreenPhotoPresentation({
    patient: req.params.patientId,
    photoIds: req.body.photoIds ?? [],
    textIds: req.body.textIds ?? [],
    durationHours: req.body.durationHours,
  });
  if (!entry) {
    res.status(httpStatus.CONFLICT).send({ message: 'Selected content is out of date' });
    return;
  }
  broadcastSettingsChanged({
    patientId: req.params.patientId,
    organization: String(entry.organization),
    desiredState: deviceSettingsFor(entry),
  });
  res.send(photoPresentationResponse(entry));
});

export const clearHomeScreenPhotoPresentation = catchAsync(async (req: Request, res: Response) => {
  const entry: any = await appsService.clearHomeScreenPhotoPresentation(req.params.patientId);
  if (entry) {
    broadcastSettingsChanged({
      patientId: req.params.patientId,
      organization: String(entry.organization),
      desiredState: deviceSettingsFor(entry),
    });
  }
  res.send({ photoPresentation: null });
});

export const uploadPhoto = catchAsync(async (req: Request, res: Response) => {
  const data = Buffer.from(req.body.data, 'base64');
  const maximumBytes = req.body.contentType.startsWith('video/') ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (!data.length || data.length > maximumBytes) {
    res.status(413).send({
      message: req.body.contentType.startsWith('video/')
        ? 'Video must be no larger than 30 MB'
        : 'Photo or voice message must be no larger than 10 MB',
    });
    return;
  }
  try {
    const photo = await appsService.addPhoto({
      ...(req.body.uploadId && { uploadId: req.body.uploadId }),
      patient: req.params.patientId,
      organization: req.body.organization,
      caption: req.body.caption || '',
      description: req.body.description || '',
      contentType: req.body.contentType,
      data,
    });
    broadcastSettingsChanged({ patientId: req.params.patientId, organization: req.body.organization, desiredState: { photosRevision: Date.now() } });
    res.status(201).send(photoMetadata(photo));
  } catch (error) {
    if (!(error instanceof StorageQuotaExceededError)) throw error;
    res.status(error.status).send({
      code: error.code,
      message: 'Das Speicherlimit der Organisation ist erreicht.',
      storage: error.storage,
    });
  }
});

export const listHomeScreenTexts = catchAsync(async (req: Request, res: Response) => {
  const entry: any = await appsService.getByPatient(req.params.patientId);
  res.send({ results: (entry?.homeScreenTexts || []).map(homeScreenTextMetadata) });
});

export const createHomeScreenText = catchAsync(async (req: Request, res: Response) => {
  const entry = await appsService.addHomeScreenText({
    patient: req.params.patientId,
    organization: req.body.organization,
    text: req.body.text,
    backgroundColor: req.body.backgroundColor,
    textColor: req.body.textColor,
  });
  broadcastSettingsChanged({ patientId: req.params.patientId, organization: req.body.organization, desiredState: { photosRevision: Date.now() } });
  res.status(httpStatus.CREATED).send(homeScreenTextMetadata(entry));
});

export const removeHomeScreenText = catchAsync(async (req: Request, res: Response) => {
  const entry: any = await appsService.deleteHomeScreenText(req.params.patientId, req.params.textId);
  if (!entry) {
    res.status(httpStatus.NOT_FOUND).send({ message: 'Text not found' });
    return;
  }
  broadcastSettingsChanged({
    patientId: req.params.patientId,
    organization: String(entry.organization),
    desiredState: deviceSettingsFor(entry),
  });
  res.status(httpStatus.NO_CONTENT).end();
});

export const reorderPhotos = catchAsync(async (req: Request, res: Response) => {
  const entry: any = await appsService.reorderPhotos(req.params.patientId, req.body.photoIds);
  if (!entry) {
    res.status(409).send({ message: 'Photo order is out of date' });
    return;
  }
  res.send({ results: entry.photos.map(photoMetadata) });
});

export const getPhotoContent = catchAsync(async (req: Request, res: Response) => {
  const result: any = await appsService.getPhoto(req.params.patientId, req.params.photoId);
  const photo = result?.photo;
  if (!photo) {
    res.status(404).send({ message: 'Photo not found' });
    return;
  }
  res.type(photo.contentType).set('cache-control', 'private, no-store').send(photo.data);
});

export const updatePhotoDescription = catchAsync(async (req: Request, res: Response) => {
  const entry: any = await appsService.updatePhotoDescription(
    req.params.patientId, req.params.photoId, req.body.description
  );
  if (!entry) {
    res.status(httpStatus.NOT_FOUND).send({ message: 'Photo not found' });
    return;
  }
  const photo = entry.photos.find((item: any) => String(item._id) === req.params.photoId);
  broadcastSettingsChanged({
    patientId: req.params.patientId,
    organization: String(entry.organization),
    desiredState: { ...deviceSettingsFor(entry), photosRevision: Date.now() },
  });
  res.send(photoMetadata(photo));
});

export const removePhoto = catchAsync(async (req: Request, res: Response) => {
  const entry: any = await appsService.deletePhoto(req.params.patientId, req.params.photoId);
  if (!entry) {
    res.status(404).send({ message: 'Photo not found' });
    return;
  }
  broadcastSettingsChanged({
    patientId: req.params.patientId,
    organization: String(entry.organization),
    desiredState: deviceSettingsFor(entry),
  });
  res.status(204).end();
});

export const getYouTubeRecommendations = (_req: Request, res: Response) => {
  res.send({ playlists: DEFAULT_YOUTUBE_PLAYLISTS });
};

export const getSpotifyPlaylists = catchAsync(async (req: Request, res: Response) => {
  try {
    res.send(await searchSpotifyPlaylists(String(req.query.q), Number(req.query.offset || 0)));
  } catch (error) {
    if (error instanceof SpotifySearchError) throw new ApiError(error.status, error.message);
    throw new ApiError(httpStatus.BAD_GATEWAY, 'Die Playlist-Suche ist derzeit nicht erreichbar. Bitte versuchen Sie es später erneut.');
  }
});

export const getYouTubePlaylists = catchAsync(async (req: Request, res: Response) => {
  res.send(await searchYouTubePlaylists(req.query.q, req.query.pageToken));
});
