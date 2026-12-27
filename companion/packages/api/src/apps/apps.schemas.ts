import { everydayUpdate, everydayResponse } from './everyday.js';
import { puckAddressSchema } from '../devices/puckAddress.schema.js';
import { analysisModelSettingsSchema } from './analysisModelSettings.js';
import { z } from 'zod';
import { isSupportedRadioStationId, MAX_CONFIGURED_RADIO_STATIONS } from './radioStations.js';
import { MAIN_MENU_APP_IDS, MAIN_MENU_ICON_STYLES } from './mainMenuApps.js';
import { REALTIME_VOICES } from './realtimeVoices.js';
import {
  DEFAULT_VOICE_ASSISTANT_PROMPT,
  DEFAULT_VOICE_ASSISTANT_REALTIME_MODEL,
  DEFAULT_VOICE_ASSISTANT_SHOW_BUTTON,
  DEFAULT_VOICE_ASSISTANT_SPEAKING_SPEED,
  DEFAULT_VOICE_ASSISTANT_TRANSCRIPTION_HINTS,
  DEFAULT_VOICE_ASSISTANT_TRANSCRIPTION_MODEL,
  MAX_VOICE_ASSISTANT_PROMPT_LENGTH,
  MAX_VOICE_ASSISTANT_SPEAKING_SPEED,
  MAX_VOICE_ASSISTANT_TRANSCRIPTION_HINTS_LENGTH,
  MIN_VOICE_ASSISTANT_SPEAKING_SPEED,
  VOICE_ASSISTANT_REALTIME_MODELS,
  VOICE_ASSISTANT_TRANSCRIPTION_MODELS,
} from './voiceAssistantSettings.js';
import {
  DEFAULT_MOVEMENT_COACH_SPEAKING_SPEED,
  DEFAULT_MOVEMENT_COACH_SPEECH_ENABLED,
  DEFAULT_MOVEMENT_COACH_SPEECH_MODEL,
  DEFAULT_MOVEMENT_COACH_SPEECH_VOICE,
  LEGACY_MOVEMENT_COACH_SPEECH_VOICES,
  MAX_MOVEMENT_COACH_SPEAKING_SPEED,
  MIN_MOVEMENT_COACH_SPEAKING_SPEED,
  MOVEMENT_COACH_SPEECH_MODELS,
  MOVEMENT_COACH_SPEECH_VOICES,
} from './movementCoachSettings.js';
import { CALENDAR_ENTRY_ID_PATTERN, MAX_CALENDAR_ENTRIES, MAX_CALENDAR_REMINDER_MINUTES } from './calendarSettings.js';
import { isSupportedClockTimeZone, MAX_CLOCK_TIME_ZONE_LENGTH } from './clockSettings.js';
import { DAILY_ROUTINE_KINDS, MAX_DAILY_ROUTINES, MAX_DAILY_ROUTINE_OPTIONS } from './dailyRoutines.js';
import { DEFAULT_HOME_SCREEN_SETTINGS } from './homeScreenSettings.js';
import {
  ACTIVATION_CATEGORIES,
  BIOGRAPHY_THEMES,
  MAX_WELLBEING_ENTRIES,
  MAX_WELLBEING_STEPS,
  MOVEMENT_INTENSITIES,
} from './wellbeingContent.js';
import { OFFICIAL_WARNING_SEVERITIES } from './officialWarningSettings.js';
import { MAX_PICTURE_QUIZ_ENTRIES } from './pictureQuiz.js';
import { DEFAULT_PROVIDER_COLOR, MAX_PROVIDERS } from './providers.js';
import {
  DEFAULT_PHOTO_GALLERY_SETTINGS,
  MAX_PHOTO_SLIDE_DURATION_SECONDS,
  MIN_PHOTO_SLIDE_DURATION_SECONDS,
  albumList, reviewSchema, quietHoursSchema,
} from './photoGallerySettings.js';
import { CARD_ACTIVATION_MODES, DEFAULT_DEVICE_UI_SETTINGS } from './deviceUiSettings.js';
import { CONTROLLER_ACTIONS, DEFAULT_CONTROLLER_SETTINGS, cardsSchema, photoButtonsSchema } from './controllerSettings.js';
import { isSupportedNewsSourceId, MAX_CONFIGURED_NEWS_SOURCES, MAX_CUSTOM_NEWS_SOURCES } from './newsSources.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ObjectId');
const weather = z.object({
  location: z.string().trim().min(1).max(160),
});
export const officialWarningSettingsSchema = z
  .object({
    enabled: z.boolean(),
    districtKey: z
      .string()
      .trim()
      .regex(/^\d{5}$/)
      .nullable(),
    locationName: z.string().trim().min(1).max(120).nullable(),
    minimumSeverity: z.enum(OFFICIAL_WARNING_SEVERITIES),
  })
  .refine(({ enabled, districtKey, locationName }) => !enabled || Boolean(districtKey && locationName), {
    message: 'An enabled warning subscription requires a district',
  });
const clockTimeZone = z
  .string()
  .trim()
  .min(1)
  .max(MAX_CLOCK_TIME_ZONE_LENGTH)
  .refine(isSupportedClockTimeZone, 'Unsupported timezone');
export const clockDisplayShape = {
  displayMode: z.enum(['digital', 'analog']).optional(),
  textSize: z.enum(['large', 'extra-large']).optional(),
  showSeconds: z.boolean().optional(),
  showDate: z.boolean().optional(),
  showWeekday: z.boolean().optional(),
  dateFormat: z.enum(['long', 'numeric']).optional(),
};
const clock = z.object({
  timeZone: clockTimeZone,
  ...clockDisplayShape,
});
export const homeScreenPhotoPresentationSchema = z.object({
  photoIds: z.array(objectId).max(200),
  textIds: z.array(objectId).max(200).optional().default([]),
  startedAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
});
export const homeScreenTextEntrySchema = z.object({
  id: objectId,
  text: z.string().min(1).max(1000),
  backgroundColor: z.string().regex(/^#[0-9A-F]{6}$/),
  textColor: z.string().regex(/^#[0-9A-F]{6}$/),
  createdAt: z.string().optional(),
  openedAt: z.string().datetime().nullable().optional(),
});
export const homeScreenTextsSettingsSchema = z.object({
  entries: homeScreenTextEntrySchema.array().max(200),
});
export const photoGallerySettingsSchema = z.object({
  albums: albumList.optional(), review: reviewSchema.optional(),
  quietHours: quietHoursSchema.optional(),
  autoPlay: z.boolean().default(DEFAULT_PHOTO_GALLERY_SETTINGS.autoPlay),
  slideDurationSeconds: z
    .number()
    .int()
    .min(MIN_PHOTO_SLIDE_DURATION_SECONDS)
    .max(MAX_PHOTO_SLIDE_DURATION_SECONDS)
    .default(DEFAULT_PHOTO_GALLERY_SETTINGS.slideDurationSeconds),
});
export const homeScreenSettingsSchema = z.object({
  albumItem: z.object({ kind: z.enum(['media', 'text']), id: objectId }).nullable().optional(),
  showWeather: z.boolean().default(DEFAULT_HOME_SCREEN_SETTINGS.showWeather),
  showNextCalendarEntry: z.boolean().default(DEFAULT_HOME_SCREEN_SETTINGS.showNextCalendarEntry),
  announcement: z
    .object({
      title: z.string().trim().min(1).max(120),
      body: z.string().trim().max(320),
    })
    .nullable(),
  photoPresentation: homeScreenPhotoPresentationSchema.nullable().optional().default(null),
});
export const controllerSettingsSchema = z.object({
  cards: cardsSchema.optional(),
  photoButtons: photoButtonsSchema.optional(),
  enabled: z.boolean(),
  bindings: z.object({
    topLeft: z.enum(CONTROLLER_ACTIONS),
    topRight: z.enum(CONTROLLER_ACTIONS),
    rotateClockwise: z.enum(CONTROLLER_ACTIONS),
    rotateCounterClockwise: z.enum(CONTROLLER_ACTIONS),
    knobPress: z.enum(CONTROLLER_ACTIONS).optional().default(DEFAULT_CONTROLLER_SETTINGS.bindings.knobPress),
  }),
});
export const deviceUiSettingsSchema = z.object({
  addressMode: z.enum(['formal', 'informal']).default('formal'),
  powerButtonMode: z.enum(["suspend", "screen-off"]).optional(),
  cardActivation: z.enum(CARD_ACTIVATION_MODES).default(DEFAULT_DEVICE_UI_SETTINGS.cardActivation),
  reduceMotion: z.boolean().default(DEFAULT_DEVICE_UI_SETTINGS.reduceMotion),
  swipeGestures: z.boolean().default(DEFAULT_DEVICE_UI_SETTINGS.swipeGestures),
  buttonSounds: z.boolean().default(DEFAULT_DEVICE_UI_SETTINGS.buttonSounds),
  textSize: z.enum(['standard', 'large']).optional(),
  dataSaver: z.boolean().optional(),
  announceSelection: z.boolean().optional(),
});
const voiceAssistant = z.object({
  voice: z.enum(REALTIME_VOICES),
  showButton: z.boolean().default(DEFAULT_VOICE_ASSISTANT_SHOW_BUTTON),
  realtimeModel: z
    .enum(VOICE_ASSISTANT_REALTIME_MODELS)
    .default(DEFAULT_VOICE_ASSISTANT_REALTIME_MODEL),
  transcriptionModel: z
    .enum(VOICE_ASSISTANT_TRANSCRIPTION_MODELS)
    .default(DEFAULT_VOICE_ASSISTANT_TRANSCRIPTION_MODEL),
  transcriptionHints: z
    .string()
    .trim()
    .max(MAX_VOICE_ASSISTANT_TRANSCRIPTION_HINTS_LENGTH)
    .default(DEFAULT_VOICE_ASSISTANT_TRANSCRIPTION_HINTS),
  prompt: z.string().trim().min(1).max(MAX_VOICE_ASSISTANT_PROMPT_LENGTH).default(DEFAULT_VOICE_ASSISTANT_PROMPT),
  speakingSpeed: z
    .number()
    .min(MIN_VOICE_ASSISTANT_SPEAKING_SPEED)
    .max(MAX_VOICE_ASSISTANT_SPEAKING_SPEED)
    .default(DEFAULT_VOICE_ASSISTANT_SPEAKING_SPEED),
});
export const movementCoachSettingsSchema = z
  .object({
    backgroundBeatEnabled: z.boolean().default(true),
    successSoundEnabled: z.boolean().default(true),
    speechEnabled: z.boolean().default(DEFAULT_MOVEMENT_COACH_SPEECH_ENABLED),
    speechModel: z.enum(MOVEMENT_COACH_SPEECH_MODELS).default(DEFAULT_MOVEMENT_COACH_SPEECH_MODEL),
    speechVoice: z.enum(MOVEMENT_COACH_SPEECH_VOICES).default(DEFAULT_MOVEMENT_COACH_SPEECH_VOICE),
    speakingSpeed: z
      .number()
      .min(MIN_MOVEMENT_COACH_SPEAKING_SPEED)
      .max(MAX_MOVEMENT_COACH_SPEAKING_SPEED)
      .default(DEFAULT_MOVEMENT_COACH_SPEAKING_SPEED),
  })
  .superRefine(({ speechModel, speechVoice }, context) => {
    if (
      (speechModel === 'tts-1' || speechModel === 'tts-1-hd') &&
      !LEGACY_MOVEMENT_COACH_SPEECH_VOICES.includes(speechVoice)
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['speechVoice'],
        message: 'The selected voice is not supported by this speech model',
      });
    }
  });
const dailyRoutineResponseOption = z.object({
  id: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9_-]{0,31}$/i),
  label: z.string().trim().min(1).max(80),
});
export const dailyRoutineSchema = z
  .object({
    id: z.string().trim().toLowerCase().uuid(),
    kind: z.enum(DAILY_ROUTINE_KINDS),
    title: z.string().trim().min(1).max(120),
    prompt: z.string().trim().min(1).max(320),
    time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
    daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    enabled: z.boolean(),
    responseOptions: z.array(dailyRoutineResponseOption).min(1).max(MAX_DAILY_ROUTINE_OPTIONS),
    snoozeMinutes: z.number().int().min(5).max(120).nullable(),
  })
  .superRefine((routine, context) => {
    const days = new Set<number>();
    routine.daysOfWeek.forEach((day, index) => {
      if (days.has(day)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['daysOfWeek', index],
          message: 'Each weekday may only be added once',
        });
      }
      days.add(day);
    });
    const optionIds = new Set<string>();
    routine.responseOptions.forEach((option, index) => {
      if (optionIds.has(option.id)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['responseOptions', index, 'id'],
          message: 'Each response option may only be added once',
        });
      }
      optionIds.add(option.id);
    });
  });
export const dailyRoutinesSettingsSchema = z.object({
  entries: z
    .array(dailyRoutineSchema)
    .max(MAX_DAILY_ROUTINES)
    .superRefine((entries, context) => {
      const ids = new Set<string>();
      entries.forEach((entry, index) => {
        if (ids.has(entry.id)) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: [index, 'id'],
            message: 'Each daily routine may only be added once',
          });
        }
        ids.add(entry.id);
      });
    }),
});
const wellbeingId = z.string().trim().toLowerCase().uuid();
const wellbeingSteps = z.array(z.string().trim().min(1).max(240)).min(1).max(MAX_WELLBEING_STEPS);
const uniqueWellbeingEntries = <T extends { id: string }>(entries: T[], context: z.RefinementCtx) => {
  const ids = new Set<string>();
  entries.forEach((entry, index) => {
    if (ids.has(entry.id)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: [index, 'id'],
        message: 'Each content entry may only be added once',
      });
    }
    ids.add(entry.id);
  });
};
export const activationEntrySchema = z.object({
  id: wellbeingId,
  title: z.string().trim().min(1).max(120),
  prompt: z.string().trim().min(1).max(320),
  instructions: wellbeingSteps,
  durationMinutes: z.number().int().min(1).max(60),
  category: z.enum(ACTIVATION_CATEGORIES),
});
export const activationSettingsSchema = z.object({
  entries: z.array(activationEntrySchema).min(1).max(MAX_WELLBEING_ENTRIES).superRefine(uniqueWellbeingEntries),
});
export const movementEntrySchema = z.object({
  id: wellbeingId,
  title: z.string().trim().min(1).max(120),
  prompt: z.string().trim().min(1).max(320),
  instructions: wellbeingSteps,
  durationMinutes: z.number().int().min(1).max(30),
  intensity: z.enum(MOVEMENT_INTENSITIES),
  seated: z.boolean(),
  safetyNote: z.string().trim().min(1).max(240),
});
export const movementSettingsSchema = z.object({
  entries: z.array(movementEntrySchema).min(1).max(MAX_WELLBEING_ENTRIES).superRefine(uniqueWellbeingEntries),
});
export const biographyEntrySchema = z.object({
  id: wellbeingId,
  title: z.string().trim().min(1).max(120),
  prompt: z.string().trim().min(1).max(320),
  followUpPrompts: wellbeingSteps,
  durationMinutes: z.number().int().min(1).max(60),
  theme: z.enum(BIOGRAPHY_THEMES),
});
export const biographySettingsSchema = z.object({
  entries: z.array(biographyEntrySchema).min(1).max(MAX_WELLBEING_ENTRIES).superRefine(uniqueWellbeingEntries),
});
export const pictureQuizEntrySchema = z.object({
  id: z.string().trim().toLowerCase().uuid(),
  photoId: objectId,
  question: z.string().trim().min(1).max(320),
  answer: z.string().trim().min(1).max(240),
  conversationPrompt: z.string().trim().min(1).max(320).optional(),
});
export const pictureQuizSettingsSchema = z.object({
  entries: z
    .array(pictureQuizEntrySchema)
    .max(MAX_PICTURE_QUIZ_ENTRIES)
    .superRefine((entries, context) => {
      const ids = new Set<string>();
      const photoIds = new Set<string>();
      entries.forEach((entry, index) => {
        if (ids.has(entry.id)) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: [index, 'id'],
            message: 'Each picture quiz card may only be added once',
          });
        }
        if (photoIds.has(entry.photoId)) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: [index, 'photoId'],
            message: 'Each photo may only be used once in the picture quiz',
          });
        }
        ids.add(entry.id);
        photoIds.add(entry.photoId);
      });
    }),
});
export const calendarEntrySchema = z
  .object({
    id: z
      .string()
      .trim()
      .toLowerCase()
      .uuid()
      .refine((value) => CALENDAR_ENTRY_ID_PATTERN.test(value), 'Invalid calendar entry ID'),
    title: z.string().trim().min(1).max(160),
    startAt: z.string().datetime(),
    groupMeeting: z.boolean().optional(),
    meetingCancelled: z.boolean().optional(),
    meetingGuests: z.array(objectId).min(1).max(7).refine(ids => new Set(ids).size === ids.length).optional(),
    visitContactId: z.union([objectId, z.string().uuid()]).optional(),
    visitRescheduled: z.boolean().optional(),
    endAt: z.string().datetime().optional(),
    location: z.string().trim().min(1).max(240).optional(),
    notes: z.string().trim().min(1).max(1000).optional(),
    color: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i, 'Invalid calendar color')
      .optional(),
    reminderMinutesBefore: z.number().int().min(0).max(MAX_CALENDAR_REMINDER_MINUTES).nullable(),
    allDay: z.boolean().optional(),
  })
  .refine(({ startAt, endAt }) => !endAt || new Date(endAt).getTime() >= new Date(startAt).getTime(), {
    path: ['endAt'],
    message: 'Calendar end time must not be before its start time',
  });
export const calendarSettingsSchema = z.object({
  entries: z
    .array(calendarEntrySchema)
    .max(MAX_CALENDAR_ENTRIES)
    .superRefine((entries, context) => {
      const seen = new Set<string>();
      entries.forEach((entry, index) => {
        const normalizedId = entry.id.toLowerCase();
        if (seen.has(normalizedId)) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: [index, 'id'],
            message: 'Each calendar entry may only be added once',
          });
        }
        seen.add(normalizedId);
      });
    }),
});
export const providerEntrySchema = z.object({
  id: z.string().trim().toLowerCase().uuid(),
  name: z.string().trim().min(1).max(160),
  category: z.string().trim().min(1).max(120),
  color: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^#[0-9A-F]{6}$/, 'Use a six-digit hexadecimal provider color')
    .optional()
    .default(DEFAULT_PROVIDER_COLOR),
  phoneNumber: z.string().regex(/^\+[1-9]\d{7,14}$/, 'Use an E.164 phone number such as +4930123456'),
  phoneType: z.enum(['landline', 'mobile']),
  openingHours: z.string().trim().min(1).max(1000),
  address: z.string().trim().min(1).max(240).optional(),
  notes: z.string().trim().min(1).max(500).optional(),
});
export const providersSettingsSchema = z.object({
  entries: z
    .array(providerEntrySchema)
    .max(MAX_PROVIDERS)
    .superRefine((entries, context) => {
      const ids = new Set<string>();
      entries.forEach((entry, index) => {
        if (ids.has(entry.id)) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: [index, 'id'],
            message: 'Each provider may only be added once',
          });
        }
        ids.add(entry.id);
      });
    }),
});
const mainMenu = z.object({
  iconStyle: z.enum(MAIN_MENU_ICON_STYLES).optional(),
  items: z
    .array(
      z.object({
        appId: z.enum(MAIN_MENU_APP_IDS),
        enabled: z.boolean(),
      })
    )
    .max(MAIN_MENU_APP_IDS.length)
    .superRefine((items, context) => {
      const seen = new Set<string>();
      items.forEach((item, index) => {
        if (seen.has(item.appId)) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: [index, 'appId'],
            message: 'Each main menu app may only be added once',
          });
        }
        seen.add(item.appId);
      });
    }),
});
const memoCallContact = z.object({
  acceptsCallbacks: z.boolean().optional(),
  acceptsNeeds: z.boolean().optional(),
  kind: z.literal('memo').optional(),
  userId: objectId,
  name: z.string().trim().min(1).max(160).optional(),
  image: z
    .string()
    .regex(/^data:image\/(jpeg|png|webp|gif|avif);base64,[A-Za-z0-9+/]+={0,2}$/i, 'Invalid call contact image')
    .max(500_000)
    .optional(),
});
const phoneCallContact = z.object({
  kind: z.literal('phone'),
  id: z.string().uuid(),
  phoneNumber: z.string().regex(/^\+[1-9]\d{7,14}$/, 'Use an E.164 phone number such as +4930123456'),
  phoneType: z.enum(['landline', 'mobile']),
  name: z.string().trim().min(1).max(160),
  image: z
    .string()
    .regex(/^data:image\/(jpeg|png|webp|gif|avif);base64,[A-Za-z0-9+/]+={0,2}$/i, 'Invalid call contact image')
    .max(500_000)
    .optional(),
});
const callContact = z.union([memoCallContact, phoneCallContact]);
const call = z.object({
  twilioPhoneNumber: z
    .string()
    .regex(/^\+[1-9]\d{7,14}$/, 'Use an E.164 phone number such as +4930123456')
    .nullable()
    .optional(),
  allowUnknownIncoming: z.boolean().default(false),
  contacts: z
    .array(callContact)
    .max(24)
    .superRefine((contacts, context) => {
      const seen = new Set<string>();
      contacts.forEach((contact, index) => {
        const key = contact.kind === 'phone' ? contact.id : contact.userId;
        if (seen.has(key)) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: [index, 'userId'],
            message: 'Each call contact may only be added once',
          });
        }
        seen.add(key);
      });
    }),
});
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
const photoHunt = z.object({
  taskId: photoHuntTaskId,
  status: z.literal('ready'),
});
const radioStationId = z.string().trim().refine(isSupportedRadioStationId, 'Unsupported radio station ID');
export const radioStationSchema = z.object({
  id: radioStationId,
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(240),
  logoSrc: z.string().max(2048),
  streamUrl: z.string().url().max(2048),
  countryCode: z.string().max(2),
  country: z.string().max(80),
  state: z.string().max(120),
  tags: z.array(z.string().max(48)).max(8),
});
const radio = z.object({
  stationIds: z
    .array(radioStationId)
    .min(1)
    .max(MAX_CONFIGURED_RADIO_STATIONS)
    .superRefine((stationIds, context) => {
      const seen = new Set<string>();
      stationIds.forEach((stationId, index) => {
        if (seen.has(stationId)) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: [index],
            message: 'Each radio station may only be added once',
          });
        }
        seen.add(stationId);
      });
    }),
});
const newsSourceId = z.string().trim().refine(isSupportedNewsSourceId, 'Unsupported news source ID');
export const newsSourceSchema = z.object({
  id: newsSourceId,
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(240),
  color: z.string().regex(/^#[0-9A-F]{6}$/i),
});
const customFeedUrl = z
  .string()
  .trim()
  .url()
  .max(2048)
  .refine((value) => {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  }, 'Custom RSS feeds must use HTTPS without embedded credentials');
export const customNewsSourceSchema = z.object({
  id: z.string().regex(/^custom-[a-f\d]{32}$/),
  name: z.string().trim().min(1).max(160),
  feedUrl: customFeedUrl,
  color: z.string().regex(/^#[0-9A-F]{6}$/i),
});
const news = z
  .object({
    sourceIds: z
      .array(newsSourceId)
      .min(1)
      .max(MAX_CONFIGURED_NEWS_SOURCES)
      .superRefine((sourceIds, context) => {
        const seen = new Set<string>();
        sourceIds.forEach((sourceId, index) => {
          if (seen.has(sourceId)) {
            context.addIssue({
              code: z.ZodIssueCode.custom,
              path: [index],
              message: 'Each news source may only be added once',
            });
          }
          seen.add(sourceId);
        });
      }),
    customSources: z.array(customNewsSourceSchema).max(MAX_CUSTOM_NEWS_SOURCES).default([]),
  })
  .superRefine(({ sourceIds, customSources }, context) => {
    const customIds = new Set<string>();
    const feedUrls = new Set<string>();
    customSources.forEach((source, index) => {
      if (customIds.has(source.id) || feedUrls.has(source.feedUrl)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['customSources', index],
          message: 'Each custom RSS source may only be added once',
        });
      }
      customIds.add(source.id);
      feedUrls.add(source.feedUrl);
    });
    sourceIds.forEach((sourceId, index) => {
      if (sourceId.startsWith('custom-') && !customIds.has(sourceId)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['sourceIds', index],
          message: 'Selected custom RSS source is missing its configuration',
        });
      }
    });
  });
const spotifyPlaylist = z.object({
  playlistId: z.string().regex(/^[A-Za-z0-9]{22}$/, 'Invalid Spotify playlist ID'),
  name: z.string().trim().min(1).max(160),
});
const spotify = z.object({
  playlists: z
    .array(spotifyPlaylist)
    .max(24)
    .superRefine((playlists, context) => {
      const seen = new Set<string>();
      playlists.forEach((playlist, index) => {
        if (seen.has(playlist.playlistId)) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: [index, 'playlistId'],
            message: 'Each Spotify playlist may only be added once',
          });
        }
        seen.add(playlist.playlistId);
      });
    }),
});
const youtubePlaylist = z.object({
  latestFirst: z.boolean().optional(),
  playlistId: z.string().regex(/^[A-Za-z0-9_-]{10,64}$/, 'Invalid YouTube playlist ID'),
  name: z.string().trim().min(1).max(160),
});
const youtube = z.object({
  playlists: z
    .array(youtubePlaylist)
    .max(24)
    .superRefine((playlists, context) => {
      const seen = new Set<string>();
      playlists.forEach((playlist, index) => {
        if (seen.has(playlist.playlistId)) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: [index, 'playlistId'],
            message: 'Each YouTube playlist may only be added once',
          });
        }
        seen.add(playlist.playlistId);
      });
    }),
});
const photoId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid photo ID');
const mediaType = z.enum([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/ogg',
  'audio/wav',
]);

export const appsParamsSchema = { params: z.object({ patientId: objectId }) };
export const calendarResponseSchema = calendarSettingsSchema.extend({
  invitationIds: z.array(z.string().uuid()).max(MAX_CALENDAR_ENTRIES).optional(),
});
export const radioCatalogRequestSchema = {
  params: z.object({ patientId: objectId }),
  query: z.object({
    q: z.string().trim().max(80).optional(),
    tag: z.string().trim().max(48).optional(),
    limit: z.coerce.number().int().min(1).max(48).optional(),
  }),
};
export const radioCatalogResponseSchema = z.object({
  location: z.string().nullable(),
  local: z.array(radioStationSchema),
  stations: z.array(radioStationSchema),
  selected: z.array(radioStationSchema),
  fallback: z.boolean(),
});
export const newsCatalogResponseSchema = z.object({
  sources: z.array(newsSourceSchema),
  selected: z.array(newsSourceSchema),
  customSources: z.array(customNewsSourceSchema),
});
export const officialWarningRegionSearchSchema = {
  params: z.object({ patientId: objectId }),
  query: z.object({ q: z.string().trim().min(2).max(80) }),
};
export const officialWarningRegionSearchResponseSchema = z.object({
  results: z.array(
    z.object({
      districtKey: z.string().regex(/^\d{5}$/),
      locationName: z.string().min(1).max(120),
      districtName: z.string().min(1).max(120),
      federalState: z.string().min(1).max(80),
      examplePostalCode: z
        .string()
        .regex(/^\d{5}$/)
        .nullable(),
    })
  ),
});
export const intakeDetectionSchema = z.object({
  triggerSource: z.enum(['anabox', 'puck']).default('anabox'),
  withoutAnaboxTrigger: z.boolean().default(false),
  puckAddress: puckAddressSchema.nullable().default(null),
  dailyTimes: z.array(z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)).max(24).default([]),
  timeZone: z.string().max(80).refine(value => { try { new Intl.DateTimeFormat('de', { timeZone: value }); return true; } catch { return false; } }, 'Ungültige Zeitzone').default('Europe/Berlin'),
  enabled: z.boolean(),
  saveAllFrames: z.boolean().default(false),
  generatePreviews: z.boolean().default(false),
  enableMediaPipe: z.boolean().default(false),
  mediaPipeAllFrames: z.boolean().default(false),
  timeoutMinutes: z.number().int().min(1).max(180).default(60),
}).refine(value => value.triggerSource !== 'puck' || !value.enabled || Boolean(value.puckAddress && value.dailyTimes.length),
  'Für Puck.js bitte einen Puck und mindestens eine Einnahmezeit wählen.');

export const updateAppsSchema = {
  params: z.object({ patientId: objectId }),
  body: z
    .object({
      organization: objectId,
      everyday: everydayUpdate.optional(),
      mainMenu: mainMenu.optional(),
      homeScreen: homeScreenSettingsSchema.optional(),
      photoGallery: photoGallerySettingsSchema.optional(),
      intakeDetection: intakeDetectionSchema.optional(),
      deviceUi: deviceUiSettingsSchema.optional(),
      controller: controllerSettingsSchema.optional(),
      analysisModels: analysisModelSettingsSchema.optional(),
      voiceAssistant: voiceAssistant.optional(),
      movementCoach: movementCoachSettingsSchema.optional(),
      dailyRoutines: dailyRoutinesSettingsSchema.optional(),
      activation: activationSettingsSchema.optional(),
      movement: movementSettingsSchema.optional(),
      biography: biographySettingsSchema.optional(),
      pictureQuiz: pictureQuizSettingsSchema.optional(),
      calendar: calendarSettingsSchema.optional(),
      providers: providersSettingsSchema.optional(),
      clock: clock.optional(),
      weather: weather.optional(),
      officialWarnings: officialWarningSettingsSchema.optional(),
      call: call.optional(),
      radio: radio.optional(),
      news: news.optional(),
      spotify: spotify.optional(),
      youtube: youtube.optional(),
      photoHunt: photoHunt.optional(),
    })
    .refine(
      (value) =>
        value.everyday !== undefined ||
        value.mainMenu !== undefined ||
        value.homeScreen !== undefined ||
        value.photoGallery !== undefined ||
        value.intakeDetection !== undefined ||
        value.deviceUi !== undefined ||
        value.controller !== undefined ||
        value.analysisModels !== undefined ||
        value.voiceAssistant !== undefined ||
        value.movementCoach !== undefined ||
        value.dailyRoutines !== undefined ||
        value.activation !== undefined ||
        value.movement !== undefined ||
        value.biography !== undefined ||
        value.pictureQuiz !== undefined ||
        value.calendar !== undefined ||
        value.providers !== undefined ||
        value.clock !== undefined ||
        value.weather !== undefined ||
        value.officialWarnings !== undefined ||
        value.call !== undefined ||
        value.radio !== undefined ||
        value.news !== undefined ||
        value.spotify !== undefined ||
        value.youtube !== undefined ||
        value.photoHunt !== undefined,
      {
        message: 'At least one app setting is required',
      }
    ),
};
export const appsResponseSchema = z.object({
  id: objectId,
  patient: objectId,
  everyday: everydayResponse,
  mainMenu,
  homeScreen: homeScreenSettingsSchema,
  homeScreenTexts: homeScreenTextsSettingsSchema,
  photoGallery: photoGallerySettingsSchema,
  intakeDetection: intakeDetectionSchema,
  deviceUi: deviceUiSettingsSchema,
  controller: controllerSettingsSchema,
  analysisModels: analysisModelSettingsSchema,
  voiceAssistant,
  movementCoach: movementCoachSettingsSchema,
  dailyRoutines: dailyRoutinesSettingsSchema,
  activation: activationSettingsSchema,
  movement: movementSettingsSchema,
  biography: biographySettingsSchema,
  pictureQuiz: pictureQuizSettingsSchema,
  calendar: calendarSettingsSchema,
  providers: providersSettingsSchema,
  clock: z.object({ timeZone: clockTimeZone.nullable(), ...clockDisplayShape }),
  weather: z.object({ location: z.string().nullable() }),
  officialWarnings: officialWarningSettingsSchema,
  radio: z.object({
    stationIds: z.array(radioStationId),
    stations: z.array(radioStationSchema),
  }),
  news: z.object({
    sourceIds: z.array(newsSourceId),
    sources: z.array(newsSourceSchema),
    customSources: z.array(customNewsSourceSchema),
  }),
  spotify,
  youtube,
  call: z.object({
    twilioPhoneNumber: z.string().nullable(),
    allowUnknownIncoming: z.boolean(),
    contacts: z.array(
      z.object({
        id: z.string(),
        kind: z.enum(['memo', 'phone']),
        acceptsCallbacks: z.boolean().optional(),
        acceptsNeeds: z.boolean().optional(),
        name: z.string(),
        image: z.string().optional(),
        phoneNumber: z.string().optional(),
        phoneType: z.enum(['landline', 'mobile']).optional(),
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
});
export const dailyRoutineResponsesRequestSchema = {
  params: z.object({ patientId: objectId }),
  query: z.object({ limit: z.coerce.number().int().min(1).max(200).optional() }),
};
export const dailyRoutineResponseSchema = z.object({
  id: objectId,
  routineId: z.string().uuid(),
  kind: z.enum(DAILY_ROUTINE_KINDS),
  title: z.string(),
  prompt: z.string(),
  occurrenceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  scheduledTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  timeZone: z.string().nullable(),
  response: dailyRoutineResponseOption,
  respondedAt: z.string().datetime(),
});
export const dailyRoutineResponsesResponseSchema = z.object({
  results: z.array(dailyRoutineResponseSchema),
});
export const photoResponseSchema = z.object({
  id: photoId,
  caption: z.string(),
  description: z.string(),
  contentType: mediaType,
  size: z.number().int().positive(),
  createdAt: z.string().optional(),
  openedAt: z.string().datetime().nullable().optional(),
});
export const photoListResponseSchema = z.object({ results: photoResponseSchema.array() });
export const photoUploadSchema = {
  params: z.object({ patientId: objectId }),
  body: z.object({
    organization: objectId,
    uploadId: z.string().uuid().optional(),
    caption: z.string().trim().max(500).optional().default(''),
    description: z.string().trim().max(500).optional().default(''),
    contentType: mediaType,
    data: z
      .string()
      .regex(/^[A-Za-z0-9+/]+={0,2}$/)
      .min(1)
      .max(43_000_000),
  }),
};
export const photoOrderSchema = {
  params: z.object({ patientId: objectId }),
  body: z.object({
    photoIds: z
      .array(photoId)
      .min(1)
      .superRefine((photoIds, context) => {
        const seen = new Set<string>();
        photoIds.forEach((id, index) => {
          if (seen.has(id)) {
            context.addIssue({
              code: z.ZodIssueCode.custom,
              path: [index],
              message: 'Each photo may only appear once',
            });
          }
          seen.add(id);
        });
      }),
  }),
};
const uniqueHomeScreenItemIds = z
  .array(photoId)
  .max(200)
  .superRefine((photoIds, context) => {
    const seen = new Set<string>();
    photoIds.forEach((id, index) => {
      if (seen.has(id)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: [index],
          message: 'Each photo may only appear once',
        });
      }
      seen.add(id);
    });
  });
export const photoHomeScreenParamsSchema = { params: z.object({ patientId: objectId }) };
export const photoHomeScreenUpdateSchema = {
  params: z.object({ patientId: objectId }),
  body: z
    .object({
      photoIds: uniqueHomeScreenItemIds.default([]),
      textIds: uniqueHomeScreenItemIds.default([]),
      durationHours: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(24), z.literal(48)]),
    })
    .refine(({ photoIds, textIds }) => photoIds.length + textIds.length > 0, {
      message: 'At least one media or text item is required',
    })
    .refine(({ photoIds, textIds }) => photoIds.length + textIds.length <= 200, {
      message: 'No more than 200 media and text items may be selected',
    }),
};
export const photoHomeScreenResponseSchema = z.object({
  photoPresentation: homeScreenPhotoPresentationSchema.nullable(),
});
export const photoParamsSchema = { params: z.object({ patientId: objectId, photoId }) };
export const photoDescriptionUpdateSchema = {
  ...photoParamsSchema,
  body: z.object({ description: z.string().trim().max(500) }).strict(),
};
export const homeScreenTextResponseSchema = homeScreenTextEntrySchema;
export const homeScreenTextListResponseSchema = z.object({
  results: homeScreenTextResponseSchema.array(),
});
export const homeScreenTextCreateSchema = {
  params: z.object({ patientId: objectId }),
  body: z.object({
    organization: objectId,
    text: z.string().trim().min(1).max(1000),
    backgroundColor: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^#[0-9A-F]{6}$/),
    textColor: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^#[0-9A-F]{6}$/),
  }),
};
export const homeScreenTextParamsSchema = {
  params: z.object({ patientId: objectId, textId: objectId }),
};

export const spotifySearchRequestSchema = {
  ...appsParamsSchema,
  query: z.object({ q: z.string().trim().min(2).max(100), offset: z.coerce.number().int().min(0).max(1000).default(0) }),
};
export const spotifySearchResponseSchema = z.object({
  results: z.array(z.object({ playlistId: z.string(), name: z.string(), owner: z.string() })),
  nextOffset: z.number().nullable(),
});

export const youtubeSearchRequestSchema = {
  ...appsParamsSchema,
  query: z.object({ q: z.string().trim().min(2).max(100), pageToken: z.string().regex(/^[A-Za-z0-9_-]{1,256}$/).optional() }),
};
export const youtubeSearchResponseSchema = z.object({
  results: z.array(z.object({ playlistId: z.string(), name: z.string(), owner: z.string() })),
  nextPageToken: z.string().nullable(),
});
