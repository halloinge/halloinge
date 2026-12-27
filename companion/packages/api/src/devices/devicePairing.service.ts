import { audiobooks } from '../apps/everyday.js';
import { configuredPhotoGallery } from '../apps/photoGallerySettings.js';
import { configuredDeviceUiSettings } from '../apps/deviceUiSettings.js';
import { configuredAnalysisModels } from '../apps/analysisModelSettings.js';
import httpStatus from 'http-status';
import { ApiError, devicesService } from '@internetderdinge/api';
import * as appsService from '../apps/apps.service.js';
import { withProgramme } from '../apps/programme.js';
import { refreshPublicFeedIfStale } from '../apps/publicCalendar.service.js';
import { configuredRadioStations } from '../apps/radioStations.js';
import { configuredMainMenuItems, configuredMainMenuIconStyle } from '../apps/mainMenuApps.js';
import { configuredRealtimeVoice, DEFAULT_REALTIME_VOICE } from '../apps/realtimeVoices.js';
import {
  configuredVoiceAssistantPrompt,
  configuredVoiceAssistantRealtimeModel,
  configuredVoiceAssistantShowButton,
  configuredVoiceAssistantSpeakingSpeed,
  configuredVoiceAssistantTranscriptionHints,
  configuredVoiceAssistantTranscriptionModel,
  DEFAULT_VOICE_ASSISTANT_PROMPT,
  DEFAULT_VOICE_ASSISTANT_REALTIME_MODEL,
  DEFAULT_VOICE_ASSISTANT_SHOW_BUTTON,
  DEFAULT_VOICE_ASSISTANT_SPEAKING_SPEED,
  DEFAULT_VOICE_ASSISTANT_TRANSCRIPTION_HINTS,
  DEFAULT_VOICE_ASSISTANT_TRANSCRIPTION_MODEL,
} from '../apps/voiceAssistantSettings.js';
import { configuredMovementCoachSettings } from '../apps/movementCoachSettings.js';
import { configuredClockSettings } from '../apps/clockSettings.js';
import { configuredHomeScreen } from '../apps/homeScreenSettings.js';
import {
  configuredActivationEntries,
  configuredBiographyEntries,
  configuredMovementEntries,
} from '../apps/wellbeingContent.js';
import { configuredOfficialWarnings } from '../apps/officialWarningSettings.js';
import { configuredPictureQuizEntries } from '../apps/pictureQuiz.js';
import { configuredControllerSettings } from '../apps/controllerSettings.js';
import { configuredNewsSourceIds, configuredNewsSources } from '../apps/newsSources.js';
import DevicePairing from './devicePairing.model.js';
import DeviceCredential from './deviceCredential.model.js';
import {
  createDeviceApiKey,
  createPairingId,
  createPairingSecret,
  hashSecret,
  pairingExpiresAt,
} from './devicePairing.crypto.js';

interface StartPairingInput {
  deviceId: string;
  name?: string;
}

interface ClaimPairingInput {
  pairingId: string;
  pairingSecret: string;
  organization: string;
  claimedBy: string;
  name?: string;
  reconnectDeviceId?: string;
}

interface ExchangePairingInput {
  pairingId: string;
  pairingSecret: string;
}

const invalidPairingError = () => new ApiError(httpStatus.UNAUTHORIZED, 'Pairing is invalid or expired');

export const startPairing = async ({ deviceId, name }: StartPairingInput) => {
  const pairingId = createPairingId();
  const pairingSecret = createPairingSecret();
  const expiresAt = pairingExpiresAt();

  await DevicePairing.create({
    pairingId,
    secretHash: hashSecret(pairingSecret),
    deviceHardwareId: deviceId,
    name,
    status: 'pending',
    expiresAt,
  });

  return {
    pairingId,
    pairingSecret,
    expiresAt,
  };
};

export const claimPairing = async ({ pairingId, pairingSecret, organization, claimedBy, name, reconnectDeviceId }: ClaimPairingInput) => {
  const now = new Date();
  const pairing = await DevicePairing.findOneAndUpdate(
    {
      pairingId,
      secretHash: hashSecret(pairingSecret),
      status: 'pending',
      expiresAt: { $gt: now },
    },
    {
      $set: {
        status: 'claimed',
        organization,
        claimedBy,
        claimedAt: now,
        ...(name ? { name } : {}),
      },
    },
    { new: true }
  );

  if (!pairing) throw invalidPairingError();

  let device: any;
  let deviceWasCreated = false;

  try {
    const hardwareDevice: any = await devicesService.getDeviceByDeviceId(pairing.deviceHardwareId);
    const hardwareCredential = await DeviceCredential.findOne({ hardwareDeviceId: pairing.deviceHardwareId });
    const existingDevice: any = hardwareDevice || (hardwareCredential
      ? await devicesService.getById(String(hardwareCredential.device))
      : null);
    if (reconnectDeviceId) {
      device = await devicesService.getById(reconnectDeviceId);
      if (!device || device.kind !== 'avatarmediki' || String(device.organization) !== organization) {
        throw new ApiError(httpStatus.NOT_FOUND, 'Gerät nicht gefunden.');
      }
      if ((existingDevice && String(existingDevice.id) !== reconnectDeviceId) ||
          (hardwareCredential && String(hardwareCredential.device) !== reconnectDeviceId)) {
        throw new ApiError(httpStatus.CONFLICT, 'Dieser QR-Code gehört zu einem anderen gekoppelten Gerät.');
      }
      const credential = await DeviceCredential.findOne({ device: reconnectDeviceId });
      const lastUsedAt = credential?.lastUsedAt?.getTime() ?? NaN;
      if (!credential || !Number.isFinite(lastUsedAt) || now.getTime() - lastUsedAt <= 10 * 60_000) {
        throw new ApiError(httpStatus.CONFLICT, 'Das Gerät muss seit mehr als zehn Minuten offline sein.');
      }
      // Keep the existing key valid until this QR session is exchanged. The hash
      // also prevents an older approved session from replacing a newer key.
      pairing.reconnectCredentialHash = credential.keyHash;
    } else if (existingDevice) {
      if (String(existingDevice.organization || '') !== organization) {
        throw new ApiError(httpStatus.CONFLICT, 'Device is already paired with another organization');
      }

      const activeCredential = await DeviceCredential.exists({ device: existingDevice.id, revokedAt: null });
      if (activeCredential) {
        throw new ApiError(httpStatus.CONFLICT, 'Device already has an active credential');
      }
      device = existingDevice;
    } else {
      device = await devicesService.createDevice({
        deviceId: pairing.deviceHardwareId,
        kind: 'avatarmediki',
        organization,
        patient: null,
        name: name || pairing.name || 'Hallo Inge',
        meta: { name: name || pairing.name || 'Hallo Inge', locallyManaged: true },
      } as any);
      deviceWasCreated = true;
    }

    pairing.device = device.id;
    await pairing.save();
  } catch (error) {
    await DevicePairing.updateOne(
      { _id: pairing.id, status: 'claimed', exchangedAt: { $exists: false } },
      { $set: { status: 'pending' }, $unset: { organization: 1, claimedBy: 1, claimedAt: 1, device: 1, reconnectCredentialHash: 1 } }
    );
    if (deviceWasCreated && device?.id) {
      await devicesService.deleteById(device.id, false).catch(() => undefined);
    }
    throw error;
  }

  return {
    status: 'claimed' as const,
    device: {
      id: device.id,
      deviceId: device.deviceId,
      kind: device.kind,
      name: device.name || device.meta?.name,
      organization: device.organization,
      patient: device.patient || null,
    },
  };
};

export const exchangePairing = async ({ pairingId, pairingSecret }: ExchangePairingInput) => {
  const now = new Date();
  const secretHash = hashSecret(pairingSecret);
  const pairing = await DevicePairing.findOne({ pairingId, secretHash, expiresAt: { $gt: now } });

  if (!pairing) throw invalidPairingError();
  if (pairing.status === 'pending') return { status: 'pending' as const };
  if (pairing.status !== 'claimed' || !pairing.device) {
    throw new ApiError(httpStatus.CONFLICT, 'Pairing was already exchanged');
  }

  const claimedPairing = await DevicePairing.findOneAndUpdate(
    { _id: pairing.id, status: 'claimed', exchangedAt: { $exists: false } },
    { $set: { status: 'exchanged', exchangedAt: now } },
    { new: true }
  );
  if (!claimedPairing) throw new ApiError(httpStatus.CONFLICT, 'Pairing was already exchanged');

  const deviceApiKey = createDeviceApiKey();
  try {
    const credential = await DeviceCredential.findOneAndUpdate(
      {
        device: pairing.device,
        ...(pairing.reconnectCredentialHash ? {
          keyHash: pairing.reconnectCredentialHash,
          lastUsedAt: { $lt: new Date(now.getTime() - 10 * 60_000) },
        } : {}),
      },
      {
        $set: { keyHash: hashSecret(deviceApiKey), hardwareDeviceId: pairing.deviceHardwareId },
        $unset: { revokedAt: 1, lastUsedAt: 1 },
      },
      { upsert: !pairing.reconnectCredentialHash, new: true, setDefaultsOnInsert: true }
    );
    if (!credential) {
      throw new ApiError(httpStatus.CONFLICT, 'Die Geräteverbindung hat sich geändert. Bitte starte die Kopplung erneut.');
    }
  } catch (error) {
    await DevicePairing.updateOne(
      { _id: pairing.id, status: 'exchanged', exchangedAt: now },
      { $set: { status: 'claimed' }, $unset: { exchangedAt: 1 } }
    );
    throw error;
  }

  return {
    status: 'paired' as const,
    deviceApiKey,
    deviceId: String(pairing.device),
  };
};

export const verifyDeviceKey = async (deviceApiKey: string) => {
  const credential = await DeviceCredential.findOne({
    keyHash: hashSecret(deviceApiKey),
    revokedAt: null,
  });
  if (!credential) throw new ApiError(httpStatus.UNAUTHORIZED, 'Invalid device credential');

  const device: any = await devicesService.getById(String(credential.device));
  if (!device) throw new ApiError(httpStatus.UNAUTHORIZED, 'Invalid device credential');

  return { credential, device };
};

export const getDeviceByApiKey = async (deviceApiKey: string) => {
  const { credential, device } = await verifyDeviceKey(deviceApiKey);
  const defaultRadioStations = configuredRadioStations(null);
  let deviceSettings = {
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
    dailyRoutines: { entries: [] as appsService.DailyRoutineSettings[] },
    activation: { entries: configuredActivationEntries(null) },
    movement: { entries: configuredMovementEntries(null) },
    biography: { entries: configuredBiographyEntries(null) },
    pictureQuiz: { entries: configuredPictureQuizEntries(null) },
    providers: { entries: [] as Array<Omit<appsService.ProviderSettings, 'phoneNumber' | 'phoneType'>> },
    calendar: { entries: [] as appsService.CalendarEntrySettings[] },
    clock: configuredClockSettings(null),
    weather: { location: null as string | null },
    officialWarnings: configuredOfficialWarnings(null),
    radio: {
      stationIds: defaultRadioStations.map(({ id }) => id),
      stations: defaultRadioStations,
    },
    news: {
      sourceIds: configuredNewsSourceIds(null),
      sources: configuredNewsSources(null),
    },
    spotify: { playlists: [] as Array<{ playlistId: string; name: string }> },
    youtube: { playlists: [] as Array<{ playlistId: string; name: string }> },
    call: {
      twilioConfigured: false,
      contacts: [] as Array<{ id: string; kind: 'memo' | 'phone'; name: string; image?: string }>,
    },
    photoHunt: null as {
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
      status: 'ready' | 'active' | 'completed';
      selectedAt: string;
      completedAt?: string | null;
    } | null,
  };
  if (device.patient) {
    const appSettings: any = await appsService.getByPatient(String(device.patient));
    if (appSettings && String(appSettings.organization) === String(device.organization)) {
      void Promise.resolve(refreshPublicFeedIfStale(appSettings)).catch(() => undefined);
      const location = appSettings.weather?.location;
      const providers = appsService.configuredProviders(appSettings.providers?.entries);
      const callContacts = (appSettings.call?.contacts || [])
        .map((contact: any) => ({
          id: contact.kind === 'phone' ? String(contact.contactId || '') : String(contact.user || ''),
          kind: contact.kind === 'phone' ? ('phone' as const) : ('memo' as const),
          name: typeof contact.name === 'string' ? contact.name.trim() : '',
          ...(typeof contact.image === 'string' && contact.image ? { image: contact.image } : {}),
        }))
        .filter((contact: { id: string; name: string }) => contact.id && contact.name);
      const callContactIds = new Set(callContacts.map(({ id }: { id: string }) => id));
      const providerContacts = providers.flatMap((provider) => {
        if (callContactIds.has(provider.id)) return [];
        callContactIds.add(provider.id);
        return [{ id: provider.id, kind: 'phone' as const, name: provider.name }];
      });
      const books = audiobooks.safeParse(appSettings.everyday?.books);
      deviceSettings = {
        ...(books.success && books.data.length ? { books: books.data } : {}),
        mainMenu: {
          items: configuredMainMenuItems(appSettings.mainMenu?.items),
          iconStyle: configuredMainMenuIconStyle(appSettings.mainMenu?.iconStyle),
        },
        homeScreen: configuredHomeScreen(appSettings.homeScreen),
        photoGallery: configuredPhotoGallery(appSettings.photoGallery),
        controller: configuredControllerSettings(appSettings.controller),
        deviceUi: configuredDeviceUiSettings(appSettings.deviceUi),
        analysisModels: configuredAnalysisModels(appSettings.analysisModels),
        voiceAssistant: {
          showButton: configuredVoiceAssistantShowButton(appSettings.voiceAssistant?.showButton),
          voice: configuredRealtimeVoice(appSettings.voiceAssistant?.voice),
          realtimeModel: configuredVoiceAssistantRealtimeModel(appSettings.voiceAssistant?.realtimeModel),
          transcriptionModel: configuredVoiceAssistantTranscriptionModel(
            appSettings.voiceAssistant?.transcriptionModel
          ),
          transcriptionHints: configuredVoiceAssistantTranscriptionHints(
            appSettings.voiceAssistant?.transcriptionHints
          ),
          prompt: configuredVoiceAssistantPrompt(appSettings.voiceAssistant?.prompt),
          speakingSpeed: configuredVoiceAssistantSpeakingSpeed(appSettings.voiceAssistant?.speakingSpeed),
        },
        movementCoach: configuredMovementCoachSettings(appSettings.movementCoach),
        dailyRoutines: {
          entries: appsService.configuredDailyRoutines(appSettings.dailyRoutines?.entries),
        },
        activation: {
          entries: configuredActivationEntries(appSettings.activation?.entries),
        },
        movement: {
          entries: configuredMovementEntries(appSettings.movement?.entries),
        },
        biography: {
          entries: configuredBiographyEntries(appSettings.biography?.entries),
        },
        pictureQuiz: {
          entries: configuredPictureQuizEntries(appSettings.pictureQuiz?.entries),
        },
        providers: {
          entries: providers.map(({ phoneNumber: _phoneNumber, phoneType: _phoneType, ...provider }) => provider),
        },
        calendar: {
          entries: await withProgramme(appsService.mergedCalendarEntries(appSettings), String(device.organization),
            String(device.patient), callContacts.filter((c: { kind: string }) => c.kind === 'memo').map((c: { id: string }) => c.id)),
        },
        clock: configuredClockSettings(appSettings.clock),
        weather: {
          location: typeof location === 'string' && location.trim() ? location.trim() : null,
        },
        officialWarnings: configuredOfficialWarnings(appSettings.officialWarnings),
        radio: (() => {
          const stations = configuredRadioStations(appSettings.radio?.stations, appSettings.radio?.stationIds);
          return { stationIds: stations.map(({ id }) => id), stations };
        })(),
        news: {
          sourceIds: configuredNewsSourceIds(appSettings.news?.sourceIds, appSettings.news?.customSources),
          sources: configuredNewsSources(appSettings.news?.sourceIds, appSettings.news?.customSources),
        },
        spotify: {
          playlists: (appSettings.spotify?.playlists || []).map((playlist: any) => ({
            playlistId: String(playlist.playlistId),
            name: String(playlist.name),
          })),
        },
        youtube: {
          playlists: (appSettings.youtube?.playlists || []).map((playlist: any) => ({
          ...(playlist.latestFirst === true ? { latestFirst: true } : {}),
            playlistId: String(playlist.playlistId),
            name: String(playlist.name),
          })),
        },
        call: {
          twilioConfigured: Boolean(appSettings.call?.twilioPhoneNumber),
          contacts: [...callContacts, ...providerContacts],
        },
        photoHunt:
          appSettings.photoHunt?.taskId && appSettings.photoHunt?.selectedAt
            ? {
                taskId: appSettings.photoHunt.taskId,
                status: appSettings.photoHunt.status || 'ready',
                selectedAt: new Date(appSettings.photoHunt.selectedAt).toISOString(),
                completedAt: appSettings.photoHunt.completedAt
                  ? new Date(appSettings.photoHunt.completedAt).toISOString()
                  : null,
              }
            : null,
      };
    }
  }

  void DeviceCredential.updateOne({ _id: credential.id }, { $set: { lastUsedAt: new Date() } }).catch(() => undefined);
  return { credential, device, deviceSettings };
};

export const getDeviceLastSeenAt = async (deviceId: string): Promise<Date | null> => {
  const credential = await DeviceCredential.findOne({ device: deviceId });
  return credential?.lastUsedAt ? new Date(credential.lastUsedAt) : null;
};

export const revokeDeviceCredential = async (deviceId: string) => {
  const credential = await DeviceCredential.findOneAndUpdate(
    { device: deviceId, revokedAt: null },
    { $set: { revokedAt: new Date() } },
    { new: true }
  );
  if (!credential) throw new ApiError(httpStatus.NOT_FOUND, 'Active device credential not found');
  return { revoked: true };
};
