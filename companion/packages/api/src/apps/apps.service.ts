import type { StoredSettings } from './everyday.js';
import type { ClockDisplaySettings } from './clockSettings.js';
import { analysisModelSettingsSchema, type AnalysisModelSettings } from './analysisModelSettings.js';
import mongoose from 'mongoose';
import { usersService } from '@internetderdinge/api';
import Apps from './apps.model.js';
import { deletePhotoMedia, readPhotoMedia, storePhotoMedia } from './photoMediaStorage.js';
import type { ConfiguredRadioStation } from './radioStations.js';
import type { OfficialWarningSettings } from './officialWarningSettings.js';
import { CALENDAR_ENTRY_ID_PATTERN, MAX_CALENDAR_ENTRIES, MAX_CALENDAR_REMINDER_MINUTES } from './calendarSettings.js';
import { configuredDailyRoutines, type DailyRoutineSettings } from './dailyRoutines.js';
import {
  configuredActivationEntries,
  configuredBiographyEntries,
  configuredMovementEntries,
  type ActivationEntry,
  type BiographyEntry,
  type MovementEntry,
} from './wellbeingContent.js';
import { configuredHomeScreen, type HomeScreenSettings } from './homeScreenSettings.js';
import { configuredPictureQuizEntries, type PictureQuizEntry } from './pictureQuiz.js';
import { configuredProviders, type ProviderSettings } from './providers.js';
import { configuredControllerSettings, type ControllerSettings } from './controllerSettings.js';
import { releaseStorage, reserveStorage } from '../storageUsage/storageUsage.service.js';
import { configuredPhotoGallery, type PhotoGallerySettings } from './photoGallerySettings.js';
import { configuredDeviceUiSettings, type DeviceUiSettings } from './deviceUiSettings.js';
import {
  configuredVoiceAssistantRealtimeModel,
  configuredVoiceAssistantShowButton,
  configuredVoiceAssistantTranscriptionHints,
  configuredVoiceAssistantTranscriptionModel,
  type VoiceAssistantRealtimeModel,
  type VoiceAssistantTranscriptionModel,
} from './voiceAssistantSettings.js';
import { configuredMovementCoachSettings, type MovementCoachSettings } from './movementCoachSettings.js';

export { configuredDailyRoutines };
export { configuredProviders };
export type { DailyRoutineSettings, ProviderSettings };

export interface CalendarEntrySettings {
  id: string;
  title: string;
  startAt: string;
  meetingGuests?: string[];
  meetingCancelled?: boolean;
  visitContactId?: string;
  visitRescheduled?: boolean;
  endAt?: string;
  location?: string;
  notes?: string;
  color?: string;
  reminderMinutesBefore: number | null;
  allDay?: boolean;
}

const calendarText = (value: unknown, maximum: number): string | null => {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized ? normalized.slice(0, maximum) : null;
};

const calendarDate = (value: unknown): string | null => {
  const date =
    value instanceof Date ? value : typeof value === 'string' || typeof value === 'number' ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
};

export const configuredCalendarEntries = (value: unknown): CalendarEntrySettings[] => {
  if (!Array.isArray(value)) return [];

  const entries: CalendarEntrySettings[] = [];
  const seen = new Set<string>();
  for (const candidate of value) {
    if (entries.length >= MAX_CALENDAR_ENTRIES) break;
    if (!candidate || typeof candidate !== 'object') continue;
    const entry = candidate as Record<string, unknown>;
    const id = calendarText(entry.id, 36)?.toLowerCase() || null;
    const title = calendarText(entry.title, 160);
    const startAt = calendarDate(entry.startAt);
    if (!id || !CALENDAR_ENTRY_ID_PATTERN.test(id) || seen.has(id) || !title || !startAt) continue;

    const endAt = calendarDate(entry.endAt);
    const visitContactId = typeof entry.visitContactId === 'string' &&
      (/^[a-f\d]{24}$/i.test(entry.visitContactId) || CALENDAR_ENTRY_ID_PATTERN.test(entry.visitContactId))
      ? entry.visitContactId : null;
    const location = calendarText(entry.location, 240);
    const notes = calendarText(entry.notes, 1000);
    const color = calendarText(entry.color, 7);
    const reminder = entry.reminderMinutesBefore;
    const reminderMinutesBefore =
      typeof reminder === 'number' &&
      Number.isInteger(reminder) &&
      reminder >= 0 &&
      reminder <= MAX_CALENDAR_REMINDER_MINUTES
        ? reminder
        : null;

    seen.add(id);
    entries.push({
      id,
      title,
      startAt,
      ...(Array.isArray(entry.meetingGuests) && entry.meetingGuests.length
        ? { meetingGuests: entry.meetingGuests.slice(0, 7).map(String) } : {}),
      ...(visitContactId ? { visitContactId } : {}),
      ...(visitContactId && entry.visitRescheduled === true ? { visitRescheduled: true } : {}),
      ...(endAt && new Date(endAt).getTime() >= new Date(startAt).getTime() ? { endAt } : {}),
      ...(location ? { location } : {}),
      ...(notes ? { notes } : {}),
      ...(color && /^#[0-9a-f]{6}$/i.test(color) ? { color } : {}),
      reminderMinutesBefore,
      ...(entry.allDay === true ? { allDay: true } : {}),
    });
  }
  return entries;
};

export const mergedCalendarEntries = (entry: any): CalendarEntrySettings[] => {
  const manual = configuredCalendarEntries(entry?.calendar?.entries);
  const external =
    entry?.calendar?.publicFeed?.revision && entry?.calendar?.publicFeed?.host
      ? configuredCalendarEntries(entry.calendar.publicFeed.entries)
      : [];
  const seen = new Set(manual.map(({ id }) => id));
  const selected = [
    ...manual,
    ...external.filter(({ id }) => !seen.has(id)).slice(0, Math.max(0, MAX_CALENDAR_ENTRIES - manual.length)),
  ];
  return selected.sort((left, right) => left.startAt.localeCompare(right.startAt)).slice(0, MAX_CALENDAR_ENTRIES);
};

export const getByPatient = async (patient: string) => {
  const entry = await Apps.findOne({ patient }).select('-photos.data');
  // Preserve existing selections, including an explicitly saved empty list.
  if (entry?.call?.contactsConfigured || entry?.call?.contacts?.length) return entry;
  const patientUser: any = await usersService.getById(patient);
  const organization = patientUser?.organization;
  if (!organization || (entry && String(entry.organization) !== String(organization))) return entry;
  const users = await usersService.getUsersByOrganization(organization);
  const contacts = users.flatMap((user: any) => {
    const id = String(user._id || user.id || '');
    if (!id || id === patient || user.category === 'patient') return [];
    const name = `${user.meta?.firstName || ''} ${user.meta?.lastName || ''}`.trim()
      || user.name || user.email || 'Unbekannter Kontakt';
    return [{ kind: 'memo', user: id, name }];
  });
  if (!entry) {
    await Apps.findOneAndUpdate(
      { patient },
      { $setOnInsert: { patient, organization } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }
  // Initialize once, without overwriting a selection saved concurrently.
  const initialized = await Apps.findOneAndUpdate(
    { patient, organization, 'call.contactsConfigured': { $ne: true }, 'call.contacts.0': { $exists: false } },
    { $set: { 'call.contacts': contacts, 'call.contactsConfigured': true } },
    { new: true }
  ).select('-photos.data');
  return initialized || Apps.findOne({ patient }).select('-photos.data');
};

export const upsertByPatient = async ({
  patient,
  organization,
  everyday,
  mainMenu,
  homeScreen,
  photoGallery,
  intakeDetection,
  deviceUi,
  controller,
  analysisModels,
  voiceAssistant,
  movementCoach,
  dailyRoutines,
  activation,
  movement,
  biography,
  pictureQuiz,
  providers,
  calendar,
  clock,
  weather,
  officialWarnings,
  call,
  radio,
  news,
  spotify,
  youtube,
  photoHunt,
}: {
  patient: string;
  organization: string;
  everyday?: StoredSettings;
  mainMenu?: { items: Array<{ appId: string; enabled: boolean }>; iconStyle?: 'standard' | 'familiar' };
  homeScreen?: HomeScreenSettings;
  photoGallery?: PhotoGallerySettings;
  intakeDetection?: { withoutAnaboxTrigger?: boolean; triggerSource?: 'anabox' | 'puck'; puckAddress?: string | null; dailyTimes?: string[]; timeZone?: string; enabled: boolean; timeoutMinutes: number; saveAllFrames?: boolean; generatePreviews?: boolean; enableMediaPipe?: boolean; mediaPipeAllFrames?: boolean };
  deviceUi?: DeviceUiSettings;
  controller?: ControllerSettings;
  analysisModels?: AnalysisModelSettings;
  voiceAssistant?: {
    voice: string;
    prompt: string;
    speakingSpeed: number;
    showButton: boolean;
    realtimeModel: VoiceAssistantRealtimeModel;
    transcriptionModel: VoiceAssistantTranscriptionModel;
    transcriptionHints: string;
  };
  movementCoach?: MovementCoachSettings;
  dailyRoutines?: { entries: DailyRoutineSettings[] };
  activation?: { entries: ActivationEntry[] };
  movement?: { entries: MovementEntry[] };
  biography?: { entries: BiographyEntry[] };
  pictureQuiz?: { entries: PictureQuizEntry[] };
  providers?: { entries: ProviderSettings[] };
  calendar?: { entries: CalendarEntrySettings[] };
  clock?: ClockDisplaySettings & { timeZone: string };
  weather?: { location: string };
  officialWarnings?: OfficialWarningSettings;
  call?: {
    twilioPhoneNumber?: string | null;
    allowUnknownIncoming: boolean;
    contacts: Array<
      | { kind: 'memo'; user: string; name: string; image?: string; acceptsCallbacks?: boolean; acceptsNeeds?: boolean }
      | {
          kind: 'phone';
          contactId: string;
          phoneNumber: string;
          phoneType: 'landline' | 'mobile';
          name: string;
          image?: string;
        }
    >;
  };
  radio?: { stationIds: string[]; stations: ConfiguredRadioStation[] };
  news?: {
    sourceIds: string[];
    customSources: Array<{ id: string; name: string; feedUrl: string; color: string }>;
  };
  spotify?: { playlists: Array<{ playlistId: string; name: string }> };
  youtube?: { playlists: Array<{ playlistId: string; name: string }> };
  photoHunt?: {
    taskId:
      | 'red'
      | 'soft'
      | 'holiday'
      | 'sound'
      | 'blue'
      | 'round'
      | 'scent'
      | 'wood'
      | 'pattern'
      | 'smile'
      | 'favorite'
      | 'keepsake';
    status: 'ready';
  };
}) => {
  const set: Record<string, unknown> = { organization };
  if (everyday) {
    for (const key of ['stop', 'channels', 'facility', 'guides', 'recipes', 'books', 'tv'] as const) {
      if (everyday[key] !== undefined) set['everyday.' + key] = everyday[key];
    }
  }
  if (mainMenu) {
    set['mainMenu.items'] = mainMenu.items;
    // Older companion clients only send items; retain the chosen style in that case.
    if (mainMenu.iconStyle !== undefined) set['mainMenu.iconStyle'] = mainMenu.iconStyle;
  }
  if (homeScreen) {
    const configured = configuredHomeScreen(homeScreen);
    set['homeScreen.showWeather'] = configured.showWeather;
    set['homeScreen.showNextCalendarEntry'] = configured.showNextCalendarEntry;
    set['homeScreen.announcement'] = configured.announcement;
    if (homeScreen.albumItem !== undefined) set['homeScreen.albumItem'] = configured.albumItem;
  }
  if (photoGallery) set.photoGallery = configuredPhotoGallery(photoGallery);
  if (intakeDetection) set.intakeDetection = intakeDetection;
  if (deviceUi) set.deviceUi = configuredDeviceUiSettings(deviceUi);
  if (controller) {
    const configured = configuredControllerSettings(controller);
    set['controller.enabled'] = configured.enabled;
    set['controller.bindings'] = configured.bindings;
    if (controller.cards !== undefined) set['controller.cards'] = configured.cards ?? [];
    if (controller.photoButtons !== undefined) set['controller.photoButtons'] = configured.photoButtons ?? [];
  }
  if (analysisModels) set.analysisModels = analysisModelSettingsSchema.parse(analysisModels);
  if (voiceAssistant) {
    set['voiceAssistant.showButton'] = configuredVoiceAssistantShowButton(voiceAssistant.showButton);
    set['voiceAssistant.voice'] = voiceAssistant.voice;
    set['voiceAssistant.realtimeModel'] = configuredVoiceAssistantRealtimeModel(voiceAssistant.realtimeModel);
    set['voiceAssistant.transcriptionModel'] = configuredVoiceAssistantTranscriptionModel(
      voiceAssistant.transcriptionModel
    );
    set['voiceAssistant.transcriptionHints'] = configuredVoiceAssistantTranscriptionHints(
      voiceAssistant.transcriptionHints
    );
    set['voiceAssistant.prompt'] = voiceAssistant.prompt;
    set['voiceAssistant.speakingSpeed'] = voiceAssistant.speakingSpeed;
  }
  if (movementCoach) {
    const configured = configuredMovementCoachSettings(movementCoach);
    set['movementCoach.backgroundBeatEnabled'] = configured.backgroundBeatEnabled;
    set['movementCoach.successSoundEnabled'] = configured.successSoundEnabled;
    set['movementCoach.speechEnabled'] = configured.speechEnabled;
    set['movementCoach.speechModel'] = configured.speechModel;
    set['movementCoach.speechVoice'] = configured.speechVoice;
    set['movementCoach.speakingSpeed'] = configured.speakingSpeed;
  }
  if (dailyRoutines) set['dailyRoutines.entries'] = configuredDailyRoutines(dailyRoutines.entries);
  if (activation) set['activation.entries'] = configuredActivationEntries(activation.entries);
  if (movement) set['movement.entries'] = configuredMovementEntries(movement.entries);
  if (biography) set['biography.entries'] = configuredBiographyEntries(biography.entries);
  if (pictureQuiz) set['pictureQuiz.entries'] = configuredPictureQuizEntries(pictureQuiz.entries);
  if (providers) set['providers.entries'] = configuredProviders(providers.entries);
  if (calendar) {
    // Keep only a reference. Contact photos always come from the current patient's directory.
    const saved = calendar.entries.some(entry => entry.visitContactId)
      ? await Apps.findOne({ patient, organization }).select('calendar.entries')
      : null;
    const previous = new Map(configuredCalendarEntries(saved?.calendar?.entries).map(entry => [entry.id, entry]));
    set['calendar.entries'] = calendar.entries.map(({ visitRescheduled: _ignored, ...entry }) => {
      const prior = previous.get(entry.id);
      if (!entry.visitContactId || prior?.visitContactId !== entry.visitContactId) return entry;
      const moved = prior.visitRescheduled || Date.parse(prior.startAt) !== Date.parse(entry.startAt);
      return moved ? { ...entry, visitRescheduled: true } : entry;
    });
  }
  if (clock) {
    set['clock.timeZone'] = clock.timeZone.trim();
    for (const key of ['displayMode', 'textSize', 'showSeconds', 'showDate', 'showWeekday', 'dateFormat'] as const) {
      if (clock[key] !== undefined) set[`clock.${key}`] = clock[key];
    }
  }
  if (weather) set['weather.location'] = weather.location.trim();
  if (officialWarnings) {
    set.officialWarnings = {
      enabled: officialWarnings.enabled,
      districtKey: officialWarnings.districtKey,
      locationName: officialWarnings.locationName,
      minimumSeverity: officialWarnings.minimumSeverity,
    };
  }
  if (call) {
    set['call.contacts'] = call.contacts;
    set['call.contactsConfigured'] = true;
    set['call.allowUnknownIncoming'] = call.allowUnknownIncoming;
    if (call.twilioPhoneNumber !== undefined) {
      set['call.twilioPhoneNumber'] = call.twilioPhoneNumber || null;
    }
  }
  if (radio) {
    set['radio.stationIds'] = radio.stationIds;
    set['radio.stations'] = radio.stations;
  }
  if (news) {
    set['news.sourceIds'] = news.sourceIds;
    set['news.customSources'] = news.customSources;
  }
  if (spotify) set['spotify.playlists'] = spotify.playlists;
  if (youtube) set['youtube.playlists'] = youtube.playlists;
  if (photoHunt) {
    set.photoHunt = {
      taskId: photoHunt.taskId,
      status: 'ready',
      selectedAt: new Date(),
      completedAt: null,
    };
  }

  // Bind album membership to the same write as the settings change. A deleted
  // photo, a video or an ID from another profile must not enter this gallery.
  const ids = [...new Set(photoGallery?.albums?.flatMap(album => album.photoIds) ?? [])];
  return Apps.findOneAndUpdate(
    { patient, ...(ids.length && { organization, photos: { $all: ids.map(id => ({
      $elemMatch: { _id: new mongoose.Types.ObjectId(id), contentType: /^image\// },
    })) } }) },
    { $set: set },
    {
      new: true,
      upsert: !ids.length,
      setDefaultsOnInsert: true,
      runValidators: true,
    }
  );
};

export const updatePhotoHuntStatus = async (
  patient: string,
  organization: string,
  taskId:
    | 'red'
    | 'soft'
    | 'holiday'
    | 'sound'
    | 'blue'
    | 'round'
    | 'scent'
    | 'wood'
    | 'pattern'
    | 'smile'
    | 'favorite'
    | 'keepsake',
  status: 'active' | 'completed'
) =>
  Apps.findOneAndUpdate(
    { patient, organization, 'photoHunt.taskId': taskId },
    {
      $set: {
        'photoHunt.status': status,
        ...(status === 'completed' ? { 'photoHunt.completedAt': new Date() } : {}),
      },
    },
    { new: true }
  );

export const addPhoto = async ({
  uploadId,
  patient,
  organization,
  caption,
  description = '',
  contentType,
  data,
}: {
  patient: string;
  organization: string;
  uploadId?: string;
  caption: string;
  description?: string;
  contentType: string;
  data: Buffer;
}) => {
  // A lost response must not duplicate a file or reserve its size twice.
  const priorUpload = async () => {
    if (!uploadId) return;
    const existing = await Apps.findOne({ patient, organization, 'photos.uploadId': uploadId })
      .select('photos.$').lean();
    return existing?.photos?.[0];
  };
  const existing = await priorUpload();
  if (existing) return existing;
  const storageId = new mongoose.Types.ObjectId();
  await reserveStorage(organization, data.length);
  try {
    await storePhotoMedia({
      id: storageId,
      data,
      filename: caption,
      contentType,
      patient,
      organization,
    });
    const entry: any = await Apps.findOneAndUpdate(
      { patient, organization, ...(uploadId && { 'photos.uploadId': { $ne: uploadId } }) },
      {
        $setOnInsert: { organization },
        $push: {
          photos: {
            ...(uploadId && { uploadId }),
            _id: storageId,
            createdAt: new Date(),
            caption,
            description,
            contentType,
            storageId,
            size: data.length,
          },
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    return entry.photos.find((photo: any) => String(photo._id) === String(storageId));
  } catch (error) {
    await deletePhotoMedia(storageId).catch(() => undefined);
    await releaseStorage(organization, data.length).catch(() => undefined);
    if (uploadId && (error as { code?: number }).code === 11000) {
      const concurrent = await priorUpload();
      if (concurrent) return concurrent;
    }
    throw error;
  }
};

export const getPhoto = async (patient: string, photoId: string) => {
  const entry: any = await Apps.findOne({ patient }).select('organization photos');
  const photo = entry?.photos?.find((candidate: any) => String(candidate._id) === photoId);
  if (!photo) return null;

  const embeddedData = photo.data?.length ? Buffer.from(photo.data) : null;
  const data =
    embeddedData || (photo.storageId ? await readPhotoMedia(new mongoose.Types.ObjectId(String(photo.storageId))) : null);
  if (!data) return null;
  const metadata = typeof photo.toObject === 'function' ? photo.toObject() : photo;
  return { organization: entry.organization, photo: { ...metadata, data } };
};

export const reorderPhotos = async (patient: string, photoIds: string[]) => {
  const entry: any = await Apps.findOne({ patient }).select('photos +photos.voiceReply');
  if (!entry) return null;

  const photos = entry.photos || [];
  const photosById = new Map(photos.map((photo: any) => [String(photo._id), photo]));
  if (
    photos.length !== photoIds.length ||
    new Set(photoIds).size !== photoIds.length ||
    photoIds.some((id) => !photosById.has(id))
  ) {
    return null;
  }

  entry.photos = photoIds.map((id) => photosById.get(id));
  await entry.save();
  return entry;
};

export const updatePhotoDescription = async (patient: string, photoId: string, description: string) =>
  Apps.findOneAndUpdate(
    { patient, 'photos._id': photoId },
    { $set: { 'photos.$.description': description } },
    { new: true, runValidators: true }
  ).select('-photos.data');

export const setHomeScreenPhotoPresentation = async ({
  patient,
  photoIds,
  textIds = [],
  durationHours,
}: {
  patient: string;
  photoIds: string[];
  textIds?: string[];
  durationHours: 1 | 2 | 3 | 4 | 24 | 48;
}) => {
  const current: any = await Apps.findOne({ patient }).select('organization photos._id photos.contentType homeScreenTexts._id');
  const availablePhotoIds = new Set((current?.photos || []).filter((photo: any) => !photo.contentType?.startsWith('audio/')).map((photo: any) => String(photo._id)));
  const availableTextIds = new Set((current?.homeScreenTexts || []).map((text: any) => String(text._id)));
  if (
    !current ||
    photoIds.some((photoId) => !availablePhotoIds.has(photoId)) ||
    textIds.some((textId) => !availableTextIds.has(textId))
  ) {
    return null;
  }

  const startedAt = new Date();
  const expiresAt = new Date(startedAt.getTime() + durationHours * 60 * 60 * 1000);
  return Apps.findOneAndUpdate(
    { patient },
    {
      $set: {
        'homeScreen.photoPresentation': {
          photoIds,
          textIds,
          startedAt,
          expiresAt,
        },
      },
    },
    { new: true }
  );
};

export const clearHomeScreenPhotoPresentation = async (patient: string) =>
  Apps.findOneAndUpdate({ patient }, { $set: { 'homeScreen.photoPresentation': null } }, { new: true });

export const addHomeScreenText = async ({
  patient,
  organization,
  text,
  backgroundColor,
  textColor,
}: {
  patient: string;
  organization: string;
  text: string;
  backgroundColor: string;
  textColor: string;
}) => {
  const entry: any = await Apps.findOneAndUpdate(
    { patient },
    {
      $setOnInsert: { organization },
      $push: {
        homeScreenTexts: {
          createdAt: new Date(),
          text,
          backgroundColor,
          textColor,
        },
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  return entry.homeScreenTexts[entry.homeScreenTexts.length - 1];
};

export const deleteHomeScreenText = async (patient: string, textId: string) =>
  Apps.findOneAndUpdate(
    { patient, 'homeScreenTexts._id': textId },
    {
      $pull: {
        homeScreenTexts: { _id: textId },
        'homeScreen.photoPresentation.textIds': textId,
      },
    },
    { new: true }
  );

export const deletePhoto = async (patient: string, photoId: string) => {
  const current: any = await Apps.findOne({ patient, 'photos._id': photoId }).select(
    'organization photos._id photos.storageId photos.size photoGallery.albums'
  );
  const photo = current?.photos?.find((candidate: any) => String(candidate._id) === photoId);
  const storageId = photo?.storageId;
  if (!current) return null;
  const entry = await Apps.findOneAndUpdate(
    { patient },
    {
      $pull: {
        photos: { _id: photoId },
        ...(current.photoGallery?.albums?.length && { 'photoGallery.albums.$[].photoIds': photoId }),
        'pictureQuiz.entries': { photoId },
        'homeScreen.photoPresentation.photoIds': photoId,
      },
    },
    { new: true }
  );
  if (entry && storageId) {
    await deletePhotoMedia(new mongoose.Types.ObjectId(String(storageId))).catch(() => undefined);
  }
  if (entry && photo?.size) {
    await releaseStorage(String(current.organization), Number(photo.size)).catch(() => undefined);
  }
  return entry;
};

export const getAnaboxConnection = async (patient: string) => Apps.findOne({ patient }).select('organization anabox intakeDetection');

export const saveAnaboxConnection = async ({
  patient,
  organization,
  connection,
}: {
  patient: string;
  organization: string;
  connection: Record<string, unknown>;
}) =>
  Apps.findOneAndUpdate(
    { patient },
    { $set: { organization, anabox: connection } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  ).select('organization anabox');

export const deleteAnaboxConnection = async (patient: string) =>
  Apps.findOneAndUpdate({ patient }, { $unset: { anabox: 1 } }, { new: true });
