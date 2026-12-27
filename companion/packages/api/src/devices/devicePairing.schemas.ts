import { audiobooks } from '../apps/everyday.js';
import { analysisModelSettingsSchema } from '../apps/analysisModelSettings.js';
import { z } from 'zod';
import { isSupportedRadioStationId } from '../apps/radioStations.js';
import { isSupportedNewsSourceId } from '../apps/newsSources.js';
import { MAIN_MENU_APP_IDS, MAIN_MENU_ICON_STYLES } from '../apps/mainMenuApps.js';
import { REALTIME_VOICES } from '../apps/realtimeVoices.js';
import {
  MAX_VOICE_ASSISTANT_TRANSCRIPTION_HINTS_LENGTH,
  VOICE_ASSISTANT_REALTIME_MODELS,
  VOICE_ASSISTANT_TRANSCRIPTION_MODELS,
} from '../apps/voiceAssistantSettings.js';
import {
  activationSettingsSchema,
  biographySettingsSchema,
  calendarSettingsSchema,
  clockDisplayShape,
  controllerSettingsSchema,
  dailyRoutinesSettingsSchema,
  deviceUiSettingsSchema,
  homeScreenSettingsSchema,
  homeScreenTextsSettingsSchema,
  movementCoachSettingsSchema,
  movementSettingsSchema,
  newsSourceSchema,
  officialWarningSettingsSchema,
  pictureQuizSettingsSchema,
  photoGallerySettingsSchema,
  providerEntrySchema,
  radioStationSchema,
} from '../apps/apps.schemas.js';
import { isSupportedClockTimeZone, MAX_CLOCK_TIME_ZONE_LENGTH } from '../apps/clockSettings.js';
import { DAILY_ROUTINE_KINDS } from '../apps/dailyRoutines.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ObjectId');
const pairingId = z.string().regex(/^[a-f\d]{32}$/i, 'Invalid pairing id');
const pairingSecret = z.string().regex(/^[a-f\d]{64}$/i, 'Invalid pairing secret');
const hardwareDeviceId = z
  .string()
  .min(3)
  .max(128)
  .regex(/^[a-zA-Z0-9._:-]+$/, 'Device id contains unsupported characters');
const photoId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid photo ID');
const photoHuntTaskId = z.enum([
  'red',
  'soft',
  'holiday',
  'sound',
  'blue',
  'round',
  'scent',
  'wood',
  'pattern',
  'smile',
  'favorite',
  'keepsake',
]);

export const startPairingSchema = {
  body: z.object({
    deviceId: hardwareDeviceId,
    name: z.string().trim().min(1).max(120).optional(),
  }),
};

export const claimPairingSchema = {
  params: z.object({ pairingId }),
  body: z.object({
    pairingSecret,
    organization: objectId,
    name: z.string().trim().min(1).max(120).optional(),
  }),
};

export const exchangePairingSchema = {
  params: z.object({ pairingId }),
  body: z.object({ pairingSecret }),
};

export const reconnectPairingSchema = {
  params: z.object({ deviceId: objectId }),
  body: z.object({ pairingId, pairingSecret }),
};

export const deviceIdParamSchema = {
  params: z.object({ deviceId: objectId }),
};

export const pairingStartedResponseSchema = z.object({
  pairingId,
  pairingSecret,
  expiresAt: z.union([z.date(), z.string().datetime()]),
});

export const pairingClaimedResponseSchema = z.object({
  status: z.literal('claimed'),
  device: z.object({
    id: objectId,
    deviceId: z.string(),
    kind: z.string(),
    name: z.string().optional(),
    organization: objectId,
    patient: objectId.nullable(),
  }),
});

export const pairingExchangeResponseSchema = z.union([
  z.object({ status: z.literal('pending') }),
  z.object({
    status: z.literal('paired'),
    deviceApiKey: z.string().startsWith('avmk_'),
    deviceId: objectId,
  }),
]);

export const deviceMeResponseSchema = z.object({
  id: objectId,
  deviceId: z.string(),
  kind: z.string(),
  name: z.string().optional(),
  organization: objectId,
  patient: objectId.nullable(),
  settings: z.object({
    mainMenu: z.object({
      iconStyle: z.enum(MAIN_MENU_ICON_STYLES),
      items: z.array(
        z.object({
          appId: z.enum(MAIN_MENU_APP_IDS),
          enabled: z.boolean(),
        })
      ),
    }),
    homeScreen: homeScreenSettingsSchema,
    homeScreenTexts: homeScreenTextsSettingsSchema,
    books: audiobooks.optional(),
    photoGallery: photoGallerySettingsSchema,
    deviceUi: deviceUiSettingsSchema,
    controller: controllerSettingsSchema,
    analysisModels: analysisModelSettingsSchema,
    voiceAssistant: z.object({
      showButton: z.boolean(),
      voice: z.enum(REALTIME_VOICES),
      realtimeModel: z.enum(VOICE_ASSISTANT_REALTIME_MODELS),
      transcriptionModel: z.enum(VOICE_ASSISTANT_TRANSCRIPTION_MODELS),
      transcriptionHints: z.string().max(MAX_VOICE_ASSISTANT_TRANSCRIPTION_HINTS_LENGTH),
      prompt: z.string().trim().min(1).max(12_000),
      speakingSpeed: z.number().min(0.25).max(1.5),
    }),
    movementCoach: movementCoachSettingsSchema,
    dailyRoutines: dailyRoutinesSettingsSchema,
    activation: activationSettingsSchema,
    movement: movementSettingsSchema,
    biography: biographySettingsSchema,
    pictureQuiz: pictureQuizSettingsSchema,
    providers: z.object({
      entries: z.array(providerEntrySchema.omit({ phoneNumber: true, phoneType: true })).max(24),
    }),
    calendar: calendarSettingsSchema,
    clock: z.object({
      ...clockDisplayShape,
      timeZone: z
        .string()
        .trim()
        .min(1)
        .max(MAX_CLOCK_TIME_ZONE_LENGTH)
        .refine(isSupportedClockTimeZone, 'Unsupported timezone')
        .nullable(),
    }),
    weather: z.object({
      location: z.string().trim().min(1).max(160).nullable(),
    }),
    officialWarnings: officialWarningSettingsSchema,
    radio: z.object({
      stationIds: z.array(z.string().refine(isSupportedRadioStationId)),
      stations: z.array(radioStationSchema).optional(),
    }),
    news: z.object({
      sourceIds: z.array(z.string().refine(isSupportedNewsSourceId)),
      sources: z.array(newsSourceSchema),
    }),
    spotify: z.object({
      playlists: z.array(
        z.object({
          playlistId: z.string().regex(/^[A-Za-z0-9]{22}$/),
          name: z.string().trim().min(1).max(160),
        })
      ),
    }),
    youtube: z.object({
      playlists: z.array(
        z.object({
          playlistId: z.string().regex(/^[A-Za-z0-9_-]{10,64}$/),
          latestFirst: z.boolean().optional(),
          name: z.string().trim().min(1).max(160),
        })
      ),
    }),
    call: z.object({
      twilioConfigured: z.boolean(),
      contacts: z.array(
        z.object({
          id: z.string().min(1).max(64),
          kind: z.enum(['memo', 'phone']),
          name: z.string().trim().min(1).max(160),
          image: z.string().optional(),
        })
      ),
    }),
    photoHunt: z
      .object({
        taskId: photoHuntTaskId,
        status: z.enum(['ready', 'active', 'completed']),
        selectedAt: z.string().datetime(),
        completedAt: z.string().datetime().nullable().optional(),
      })
      .nullable(),
  }),
});

export const deviceNewsResponseSchema = z.object({
  updatedAt: z.string().datetime(),
  sources: z.array(newsSourceSchema),
  articles: z.array(
    z.object({
      id: z.string().regex(/^[a-f\d]{32}$/),
      sourceId: z.string().refine(isSupportedNewsSourceId),
      sourceName: z.string().trim().min(1).max(160),
      title: z.string().trim().min(1).max(240),
      summary: z.string().trim().min(1).max(1200),
      content: z.array(z.string()).optional(),
      imageUrl: z.string().url().optional(),
      contentKind: z.enum(['article', 'feed', 'summary']).optional(),
      publishedAt: z.string().datetime().nullable(),
      url: z.string().url().max(2048),
    })
  ),
  unavailableSourceIds: z.array(z.string().refine(isSupportedNewsSourceId)),
});

export const deviceOfficialWarningsResponseSchema = z.object({
  enabled: z.boolean(),
  locationName: z.string().max(120).nullable(),
  updatedAt: z.string().datetime(),
  source: z.literal('Bundeswarnportal / Warn-App NINA'),
  warnings: z.array(
    z.object({
      id: z.string().min(1).max(240),
      headline: z.string().min(1).max(500),
      description: z.string().max(5000),
      instruction: z.string().max(3000),
      area: z.string().max(500),
      sender: z.string().max(180),
      sentAt: z.string().datetime(),
      expiresAt: z.string().datetime().nullable(),
      severity: z.enum(['Minor', 'Moderate', 'Severe', 'Extreme']),
      messageType: z.enum(['Alert', 'Update', 'Cancel']),
    })
  ),
});

export const devicePhotoHuntUpdateSchema = {
  body: z.object({
    taskId: photoHuntTaskId,
    status: z.enum(['active', 'completed']),
  }),
};

export const deviceDailyRoutineResponseSchema = {
  body: z.object({
    routineId: z.string().trim().toLowerCase().uuid(),
    kind: z.enum(DAILY_ROUTINE_KINDS),
    title: z.string().trim().min(1).max(120),
    prompt: z.string().trim().min(1).max(320),
    occurrenceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    scheduledTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
    timeZone: z.string().trim().min(1).max(64).nullable(),
    response: z.object({
      id: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9][a-z0-9_-]{0,31}$/i),
      label: z.string().trim().min(1).max(80),
    }),
    respondedAt: z.string().datetime(),
  }),
};

export const deviceDailyRoutineRecordedResponseSchema = z.object({
  recorded: z.literal(true),
});

export const credentialRevokedResponseSchema = z.object({ revoked: z.literal(true) });
export const deviceLastSeenResponseSchema = z.object({
  lastSeenAt: z.string().datetime().nullable(),
});
export const devicePhotoParamsSchema = { params: z.object({ photoId }) };
export const devicePhotoListResponseSchema = z.object({
  results: z.array(
    z.object({
      id: photoId,
      caption: z.string(),
      description: z.string(),
      contentType: z.string(),
      size: z.number().int().positive(),
    })
  ),
});
