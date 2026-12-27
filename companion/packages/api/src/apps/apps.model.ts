import mongoose from 'mongoose';
import { toJSON } from '@internetderdinge/api';
import { MAIN_MENU_APP_IDS, MAIN_MENU_ICON_STYLES } from './mainMenuApps.js';
import { DEFAULT_REALTIME_VOICE, REALTIME_VOICES } from './realtimeVoices.js';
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
  MAX_MOVEMENT_COACH_SPEAKING_SPEED,
  MIN_MOVEMENT_COACH_SPEAKING_SPEED,
  MOVEMENT_COACH_SPEECH_MODELS,
  MOVEMENT_COACH_SPEECH_VOICES,
} from './movementCoachSettings.js';
import { CALENDAR_ENTRY_ID_PATTERN, MAX_CALENDAR_ENTRIES, MAX_CALENDAR_REMINDER_MINUTES } from './calendarSettings.js';
import { isSupportedClockTimeZone, MAX_CLOCK_TIME_ZONE_LENGTH } from './clockSettings.js';
import { DAILY_ROUTINE_KINDS, MAX_DAILY_ROUTINES } from './dailyRoutines.js';
import {
  ACTIVATION_CATEGORIES,
  BIOGRAPHY_THEMES,
  DEFAULT_ACTIVATION_ENTRIES,
  DEFAULT_BIOGRAPHY_ENTRIES,
  DEFAULT_MOVEMENT_ENTRIES,
  MAX_WELLBEING_ENTRIES,
  MAX_WELLBEING_STEPS,
  MOVEMENT_INTENSITIES,
} from './wellbeingContent.js';
import { OFFICIAL_WARNING_SEVERITIES } from './officialWarningSettings.js';
import { MAX_PICTURE_QUIZ_ENTRIES } from './pictureQuiz.js';
import { DEFAULT_PROVIDER_COLOR, MAX_PROVIDERS } from './providers.js';
import { CONTROLLER_ACTIONS, DEFAULT_CONTROLLER_SETTINGS } from './controllerSettings.js';
import {
  DEFAULT_PHOTO_GALLERY_SETTINGS,
  MAX_PHOTO_SLIDE_DURATION_SECONDS,
  MIN_PHOTO_SLIDE_DURATION_SECONDS,
} from './photoGallerySettings.js';
import { CARD_ACTIVATION_MODES, DEFAULT_DEVICE_UI_SETTINGS } from './deviceUiSettings.js';
import { MAX_CUSTOM_NEWS_SOURCES } from './newsSources.js';

const radioStationSchema = new mongoose.Schema(
  {
    id: { type: String, trim: true, maxlength: 64, required: true },
    name: { type: String, trim: true, maxlength: 160, required: true },
    description: { type: String, trim: true, maxlength: 240, default: '' },
    logoSrc: { type: String, trim: true, maxlength: 2048, default: '' },
    streamUrl: { type: String, trim: true, maxlength: 2048, required: true },
    countryCode: { type: String, trim: true, maxlength: 2, default: '' },
    country: { type: String, trim: true, maxlength: 80, default: '' },
    state: { type: String, trim: true, maxlength: 120, default: '' },
    tags: [{ type: String, trim: true, maxlength: 48 }],
  },
  { _id: false }
);

const customNewsSourceSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      trim: true,
      lowercase: true,
      required: true,
      match: /^custom-[a-f\d]{32}$/,
    },
    name: { type: String, trim: true, maxlength: 160, required: true },
    feedUrl: { type: String, trim: true, maxlength: 2048, required: true },
    color: {
      type: String,
      trim: true,
      uppercase: true,
      required: true,
      match: /^#[0-9a-f]{6}$/i,
    },
  },
  { _id: false }
);

const calendarEntrySchema = new mongoose.Schema(
  {
    id: {
      type: String,
      trim: true,
      lowercase: true,
      required: true,
      maxlength: 36,
      match: CALENDAR_ENTRY_ID_PATTERN,
    },
    title: { type: String, trim: true, required: true, maxlength: 160 },
    startAt: { type: Date, required: true },
    meetingGuests: { type: [String], default: undefined },
    visitContactId: { type: String, maxlength: 36 },
    visitRescheduled: { type: Boolean },
    endAt: { type: Date },
    location: { type: String, trim: true, maxlength: 240 },
    notes: { type: String, trim: true, maxlength: 1000 },
    color: { type: String, trim: true, match: /^#[0-9a-f]{6}$/i },
    reminderMinutesBefore: {
      type: Number,
      min: 0,
      max: MAX_CALENDAR_REMINDER_MINUTES,
      default: null,
    },
    allDay: { type: Boolean },
  },
  { _id: false }
);

const dailyRoutineSchema = new mongoose.Schema(
  {
    id: { type: String, trim: true, lowercase: true, required: true, maxlength: 36 },
    kind: { type: String, enum: DAILY_ROUTINE_KINDS, required: true },
    title: { type: String, trim: true, required: true, maxlength: 120 },
    prompt: { type: String, trim: true, required: true, maxlength: 320 },
    time: { type: String, required: true, match: /^(?:[01]\d|2[0-3]):[0-5]\d$/ },
    daysOfWeek: [{ type: Number, min: 0, max: 6, required: true }],
    enabled: { type: Boolean, required: true, default: true },
    responseOptions: [
      {
        _id: false,
        id: { type: String, trim: true, lowercase: true, required: true, maxlength: 32 },
        label: { type: String, trim: true, required: true, maxlength: 80 },
      },
    ],
    snoozeMinutes: { type: Number, min: 5, max: 120, default: null },
  },
  { _id: false }
);

const activationEntrySchema = new mongoose.Schema(
  {
    id: { type: String, trim: true, lowercase: true, required: true, maxlength: 36 },
    title: { type: String, trim: true, required: true, maxlength: 120 },
    prompt: { type: String, trim: true, required: true, maxlength: 320 },
    instructions: {
      type: [{ type: String, trim: true, maxlength: 240 }],
      validate: { validator: (items: string[]) => items.length >= 1 && items.length <= MAX_WELLBEING_STEPS },
    },
    durationMinutes: { type: Number, min: 1, max: 60, required: true },
    category: { type: String, enum: ACTIVATION_CATEGORIES, required: true },
  },
  { _id: false }
);

const movementEntrySchema = new mongoose.Schema(
  {
    id: { type: String, trim: true, lowercase: true, required: true, maxlength: 36 },
    title: { type: String, trim: true, required: true, maxlength: 120 },
    prompt: { type: String, trim: true, required: true, maxlength: 320 },
    instructions: {
      type: [{ type: String, trim: true, maxlength: 240 }],
      validate: { validator: (items: string[]) => items.length >= 1 && items.length <= MAX_WELLBEING_STEPS },
    },
    durationMinutes: { type: Number, min: 1, max: 30, required: true },
    intensity: { type: String, enum: MOVEMENT_INTENSITIES, required: true },
    seated: { type: Boolean, required: true, default: true },
    safetyNote: { type: String, trim: true, required: true, maxlength: 240 },
  },
  { _id: false }
);

const biographyEntrySchema = new mongoose.Schema(
  {
    id: { type: String, trim: true, lowercase: true, required: true, maxlength: 36 },
    title: { type: String, trim: true, required: true, maxlength: 120 },
    prompt: { type: String, trim: true, required: true, maxlength: 320 },
    followUpPrompts: {
      type: [{ type: String, trim: true, maxlength: 240 }],
      validate: { validator: (items: string[]) => items.length >= 1 && items.length <= MAX_WELLBEING_STEPS },
    },
    durationMinutes: { type: Number, min: 1, max: 60, required: true },
    theme: { type: String, enum: BIOGRAPHY_THEMES, required: true },
  },
  { _id: false }
);

const pictureQuizEntrySchema = new mongoose.Schema(
  {
    id: { type: String, trim: true, lowercase: true, required: true, maxlength: 36 },
    photoId: { type: mongoose.Schema.Types.ObjectId, required: true },
    question: { type: String, trim: true, required: true, maxlength: 320 },
    answer: { type: String, trim: true, required: true, maxlength: 240 },
    conversationPrompt: { type: String, trim: true, maxlength: 320 },
  },
  { _id: false }
);

const providerEntrySchema = new mongoose.Schema(
  {
    id: {
      type: String,
      trim: true,
      lowercase: true,
      required: true,
      maxlength: 36,
      match: /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    },
    name: { type: String, trim: true, required: true, maxlength: 160 },
    category: { type: String, trim: true, required: true, maxlength: 120 },
    color: {
      type: String,
      trim: true,
      uppercase: true,
      required: true,
      default: DEFAULT_PROVIDER_COLOR,
      match: /^#[0-9a-f]{6}$/i,
    },
    phoneNumber: { type: String, trim: true, required: true, match: /^\+[1-9]\d{7,14}$/ },
    phoneType: { type: String, enum: ['landline', 'mobile'], required: true, default: 'landline' },
    openingHours: { type: String, trim: true, required: true, maxlength: 1000 },
    address: { type: String, trim: true, maxlength: 240 },
    notes: { type: String, trim: true, maxlength: 500 },
  },
  { _id: false }
);

const appsSchema = new mongoose.Schema(
  {
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    organization: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    everyday: {
      tv: { type: mongoose.Schema.Types.Mixed },
      channels: { type: [String], default: undefined },
      stop: { type: mongoose.Schema.Types.Mixed },
      guides: { type: mongoose.Schema.Types.Mixed },
      books: { type: mongoose.Schema.Types.Mixed },
      recipes: { type: mongoose.Schema.Types.Mixed },
      facility: {
        type: new mongoose.Schema({
          name: { type: String, required: true, maxlength: 80 },
          urlCiphertext: { type: String, select: false },
          urlIv: { type: String, select: false },
          urlAuthTag: { type: String, select: false },
        }, { _id: false }),
      },
    },
    mainMenu: {
      iconStyle: { type: String, enum: MAIN_MENU_ICON_STYLES, default: 'standard' },
      items: [
        {
          appId: { type: String, enum: MAIN_MENU_APP_IDS, required: true },
          enabled: { type: Boolean, required: true, default: true },
        },
      ],
    },
    homeScreen: {
      albumItem: {
        type: {
          kind: { type: String, enum: ['media', 'text'], required: true },
          id: { type: String, required: true },
        },
        default: null,
        _id: false,
      },
      showWeather: { type: Boolean, required: true, default: true },
      showNextCalendarEntry: { type: Boolean, required: true, default: true },
      announcement: {
        type: {
          title: { type: String, trim: true, required: true, maxlength: 120 },
          body: { type: String, trim: true, maxlength: 320, default: '' },
        },
        default: null,
        _id: false,
      },
      photoPresentation: {
        type: {
          photoIds: [{ type: mongoose.Schema.Types.ObjectId, required: true }],
          textIds: [{ type: mongoose.Schema.Types.ObjectId, required: true }],
          startedAt: { type: Date, required: true },
          expiresAt: { type: Date, required: true },
        },
        default: null,
        _id: false,
      },
    },
    controller: {
      cards: {
        type: [{
          _id: false,
          uid: { type: String, maxlength: 20, required: true },
          name: { type: String, trim: true, maxlength: 28, required: true },
          image: { type: String, maxlength: 200000 },
          action: { type: String, enum: ['photos', 'call', 'radio', 'spotify', 'app', 'book'], required: true },
          target: { type: String, maxlength: 48 },
        }],
        default: undefined,
      },
      photoButtons: {
        type: [{
          _id: false,
          name: { type: String, trim: true, maxlength: 28, required: true },
          image: { type: String, maxlength: 200000 },
          action: { type: String, enum: ['photos', 'call', 'radio', 'tv-guide'], required: true },
          target: { type: String, maxlength: 48 },
        }],
        default: undefined,
      },
      enabled: { type: Boolean, required: true, default: DEFAULT_CONTROLLER_SETTINGS.enabled },
      bindings: {
        topLeft: {
          type: String,
          enum: CONTROLLER_ACTIONS,
          required: true,
          default: DEFAULT_CONTROLLER_SETTINGS.bindings.topLeft,
        },
        topRight: {
          type: String,
          enum: CONTROLLER_ACTIONS,
          required: true,
          default: DEFAULT_CONTROLLER_SETTINGS.bindings.topRight,
        },
        rotateClockwise: {
          type: String,
          enum: CONTROLLER_ACTIONS,
          required: true,
          default: DEFAULT_CONTROLLER_SETTINGS.bindings.rotateClockwise,
        },
        rotateCounterClockwise: {
          type: String,
          enum: CONTROLLER_ACTIONS,
          required: true,
          default: DEFAULT_CONTROLLER_SETTINGS.bindings.rotateCounterClockwise,
        },
        knobPress: {
          type: String,
          enum: CONTROLLER_ACTIONS,
          required: true,
          default: DEFAULT_CONTROLLER_SETTINGS.bindings.knobPress,
        },
      },
    },
    intakeDetection: {
      triggerSource: { type: String, enum: ['anabox', 'puck'], default: 'anabox' },
      withoutAnaboxTrigger: { type: Boolean, default: false },
      puckAddress: { type: String, default: null },
      dailyTimes: { type: [String], default: [] },
      timeZone: { type: String, default: 'Europe/Berlin' },
      saveAllFrames: { type: Boolean, default: false },
      generatePreviews: { type: Boolean, default: false },
      enableMediaPipe: { type: Boolean, default: false },
      mediaPipeAllFrames: { type: Boolean, default: false },
      enabled: { type: Boolean, default: false },
      timeoutMinutes: { type: Number, default: 60, min: 1, max: 180 },
    },
    deviceUi: {
      addressMode: { type: String, enum: ['formal', 'informal'], default: 'formal', required: true },
      powerButtonMode: { type: String, enum: ["suspend", "screen-off"] },
      cardActivation: {
        type: String,
        enum: CARD_ACTIVATION_MODES,
        required: true,
        default: DEFAULT_DEVICE_UI_SETTINGS.cardActivation,
      },
      textSize: { type: String, enum: ['standard', 'large'] },
      dataSaver: { type: Boolean },
      announceSelection: { type: Boolean },
      buttonSounds: {
        type: Boolean,
        required: true,
        default: DEFAULT_DEVICE_UI_SETTINGS.buttonSounds,
      },
      swipeGestures: {
        type: Boolean,
        required: true,
        default: DEFAULT_DEVICE_UI_SETTINGS.swipeGestures,
      },
      reduceMotion: {
        type: Boolean,
        required: true,
        default: DEFAULT_DEVICE_UI_SETTINGS.reduceMotion,
      },
    },
    weather: {
      location: { type: String, trim: true, maxlength: 160 },
    },
    officialWarnings: {
      enabled: { type: Boolean, required: true, default: false },
      districtKey: { type: String, trim: true, match: /^\d{5}$/ },
      locationName: { type: String, trim: true, maxlength: 120 },
      minimumSeverity: {
        type: String,
        enum: OFFICIAL_WARNING_SEVERITIES,
        required: true,
        default: 'Minor',
      },
    },
    clock: {
      displayMode: { type: String, enum: ['digital', 'analog'], default: 'digital' },
      textSize: { type: String, enum: ['large', 'extra-large'], default: 'extra-large' },
      showSeconds: { type: Boolean, default: true },
      showDate: { type: Boolean, default: true },
      showWeekday: { type: Boolean, default: true },
      dateFormat: { type: String, enum: ['long', 'numeric'], default: 'long' },
      timeZone: {
        type: String,
        trim: true,
        maxlength: MAX_CLOCK_TIME_ZONE_LENGTH,
        validate: {
          validator: isSupportedClockTimeZone,
          message: 'Unsupported timezone',
        },
      },
    },
    analysisModels: {
      deviceVideo: { type: String, enum: ['default', 'gpt-5.4', 'gpt-6-astra', 'local-qwen-leipzig'], default: 'default' },
      packages: { type: String, enum: ['default', 'gpt-5.4', 'gpt-6-astra', 'local-qwen-leipzig'], default: 'default' },
      companionVideo: { type: String, enum: ['default', 'gpt-4o', 'gpt-6-astra', 'local-qwen-leipzig'], default: 'default' },
      documents: { type: String, enum: ['default', 'gpt-4o', 'gpt-6-astra', 'local-qwen-leipzig'], default: 'default' },
    },
    voiceAssistant: {
      showButton: {
        type: Boolean,
        required: true,
        default: DEFAULT_VOICE_ASSISTANT_SHOW_BUTTON,
      },
      voice: {
        type: String,
        enum: REALTIME_VOICES,
        default: DEFAULT_REALTIME_VOICE,
      },
      realtimeModel: {
        type: String,
        enum: VOICE_ASSISTANT_REALTIME_MODELS,
        default: DEFAULT_VOICE_ASSISTANT_REALTIME_MODEL,
      },
      transcriptionModel: {
        type: String,
        enum: VOICE_ASSISTANT_TRANSCRIPTION_MODELS,
        default: DEFAULT_VOICE_ASSISTANT_TRANSCRIPTION_MODEL,
      },
      transcriptionHints: {
        type: String,
        maxlength: MAX_VOICE_ASSISTANT_TRANSCRIPTION_HINTS_LENGTH,
        default: DEFAULT_VOICE_ASSISTANT_TRANSCRIPTION_HINTS,
      },
      prompt: {
        type: String,
        maxlength: MAX_VOICE_ASSISTANT_PROMPT_LENGTH,
        default: DEFAULT_VOICE_ASSISTANT_PROMPT,
      },
      speakingSpeed: {
        type: Number,
        min: MIN_VOICE_ASSISTANT_SPEAKING_SPEED,
        max: MAX_VOICE_ASSISTANT_SPEAKING_SPEED,
        default: DEFAULT_VOICE_ASSISTANT_SPEAKING_SPEED,
      },
    },
    movementCoach: {
      backgroundBeatEnabled: { type: Boolean, required: true, default: true },
      successSoundEnabled: { type: Boolean, required: true, default: true },
      speechEnabled: {
        type: Boolean,
        required: true,
        default: DEFAULT_MOVEMENT_COACH_SPEECH_ENABLED,
      },
      speechModel: {
        type: String,
        enum: MOVEMENT_COACH_SPEECH_MODELS,
        required: true,
        default: DEFAULT_MOVEMENT_COACH_SPEECH_MODEL,
      },
      speechVoice: {
        type: String,
        enum: MOVEMENT_COACH_SPEECH_VOICES,
        required: true,
        default: DEFAULT_MOVEMENT_COACH_SPEECH_VOICE,
      },
      speakingSpeed: {
        type: Number,
        min: MIN_MOVEMENT_COACH_SPEAKING_SPEED,
        max: MAX_MOVEMENT_COACH_SPEAKING_SPEED,
        required: true,
        default: DEFAULT_MOVEMENT_COACH_SPEAKING_SPEED,
      },
    },
    dailyRoutines: {
      entries: {
        type: [dailyRoutineSchema],
        default: [],
        validate: {
          validator: (entries: unknown[]) => entries.length <= MAX_DAILY_ROUTINES,
          message: 'At most 24 daily routines may be configured',
        },
      },
    },
    activation: {
      entries: {
        type: [activationEntrySchema],
        default: () =>
          DEFAULT_ACTIVATION_ENTRIES.map((entry) => ({
            ...entry,
            instructions: [...entry.instructions],
          })),
        validate: {
          validator: (entries: unknown[]) => entries.length >= 1 && entries.length <= MAX_WELLBEING_ENTRIES,
          message: 'Between 1 and 16 activation entries must be configured',
        },
      },
    },
    movement: {
      entries: {
        type: [movementEntrySchema],
        default: () =>
          DEFAULT_MOVEMENT_ENTRIES.map((entry) => ({
            ...entry,
            instructions: [...entry.instructions],
          })),
        validate: {
          validator: (entries: unknown[]) => entries.length >= 1 && entries.length <= MAX_WELLBEING_ENTRIES,
          message: 'Between 1 and 16 movement entries must be configured',
        },
      },
    },
    biography: {
      entries: {
        type: [biographyEntrySchema],
        default: () =>
          DEFAULT_BIOGRAPHY_ENTRIES.map((entry) => ({
            ...entry,
            followUpPrompts: [...entry.followUpPrompts],
          })),
        validate: {
          validator: (entries: unknown[]) => entries.length >= 1 && entries.length <= MAX_WELLBEING_ENTRIES,
          message: 'Between 1 and 16 biography entries must be configured',
        },
      },
    },
    pictureQuiz: {
      entries: {
        type: [pictureQuizEntrySchema],
        default: [],
        validate: {
          validator: (entries: unknown[]) => entries.length <= MAX_PICTURE_QUIZ_ENTRIES,
          message: 'At most 24 picture quiz entries may be configured',
        },
      },
    },
    providers: {
      entries: {
        type: [providerEntrySchema],
        default: [],
        validate: {
          validator: (entries: unknown[]) => entries.length <= MAX_PROVIDERS,
          message: 'At most 24 providers may be configured',
        },
      },
    },
    calendar: {
      publicFeedTombstoneRevision: { type: String, trim: true, maxlength: 36, match: CALENDAR_ENTRY_ID_PATTERN },
      entries: {
        type: [calendarEntrySchema],
        default: [],
        validate: {
          validator: (entries: unknown[]) => entries.length <= MAX_CALENDAR_ENTRIES,
          message: 'A calendar may contain at most 200 entries',
        },
      },
      publicFeed: {
        revision: { type: String, trim: true, maxlength: 36, match: CALENDAR_ENTRY_ID_PATTERN },
        sourceId: { type: String, trim: true, maxlength: 36, match: CALENDAR_ENTRY_ID_PATTERN },
        host: { type: String, trim: true, maxlength: 255 },
        filterKey: { type: String, trim: true, maxlength: 64, match: /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/ },
        timezone: { type: String, trim: true, maxlength: 64 },
        urlCiphertext: { type: String, select: false },
        urlIv: { type: String, select: false },
        urlAuthTag: { type: String, select: false },
        entries: {
          type: [calendarEntrySchema],
          default: [],
          validate: {
            validator: (entries: unknown[]) => entries.length <= MAX_CALENDAR_ENTRIES,
            message: 'A public calendar may contain at most 200 entries',
          },
        },
        connectedAt: { type: Date },
        lastSyncedAt: { type: Date },
        lastAttemptAt: { type: Date },
        refreshLeaseUntil: { type: Date },
        errorCode: { type: String, enum: ['FETCH_FAILED', 'INVALID_FEED'] },
      },
    },
    radio: {
      stationIds: [{ type: String, trim: true }],
      stations: [radioStationSchema],
    },
    news: {
      sourceIds: [{ type: String, trim: true }],
      customSources: {
        type: [customNewsSourceSchema],
        validate: {
          validator: (sources: unknown[]) => sources.length <= MAX_CUSTOM_NEWS_SOURCES,
          message: `At most ${MAX_CUSTOM_NEWS_SOURCES} custom news sources are allowed`,
        },
      },
    },
    spotify: {
      playlists: [
        {
          playlistId: { type: String, trim: true, required: true },
          name: { type: String, trim: true, maxlength: 160, required: true },
        },
      ],
    },
    youtube: {
      playlists: [
        {
          latestFirst: Boolean,
          playlistId: { type: String, trim: true, required: true },
          name: { type: String, trim: true, maxlength: 160, required: true },
        },
      ],
    },
    callbackRequest: {
      type: new mongoose.Schema({
        need: { type: String, enum: ['callback', 'drink', 'company', 'help'], default: 'callback' },
        requestId: { type: String, required: true },
        deviceId: { type: mongoose.Schema.Types.ObjectId, required: true },
        recipients: [{ type: mongoose.Schema.Types.ObjectId }],
        claimedBy: { type: mongoose.Schema.Types.ObjectId },
        createdAt: { type: Date, required: true },
      }, { _id: false }),
      select: false,
    },
    call: {
      contactsConfigured: { type: Boolean, default: false },
      twilioPhoneNumber: { type: String, trim: true, match: /^\+[1-9]\d{7,14}$/ },
      allowUnknownIncoming: { type: Boolean, required: true, default: false },
      contacts: [
        {
          kind: { type: String, enum: ['memo', 'phone'], required: true, default: 'memo' },
          contactId: { type: String, trim: true, maxlength: 36 },
          acceptsCallbacks: { type: Boolean },
          acceptsNeeds: { type: Boolean },
          user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
          },
          phoneNumber: { type: String, trim: true, match: /^\+[1-9]\d{7,14}$/ },
          phoneType: { type: String, enum: ['landline', 'mobile'] },
          name: { type: String, trim: true, maxlength: 160, required: true },
          // Optional small data URL used as the dedicated call-directory
          // picture. When absent, clients use the user's normal avatar.
          image: { type: String, trim: true, maxlength: 500_000 },
        },
      ],
    },
    photoHunt: {
      taskId: {
        type: String,
        enum: [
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
        ],
      },
      status: {
        type: String,
        enum: ['ready', 'active', 'completed'],
      },
      selectedAt: { type: Date },
      completedAt: { type: Date },
    },
    anabox: {
      externalOrganizationId: { type: String, trim: true },
      externalOrganizationName: { type: String, trim: true, maxlength: 200 },
      externalPatientId: { type: String, trim: true },
      externalPatientName: { type: String, trim: true, maxlength: 200 },
      externalDeviceId: { type: String, trim: true },
      externalDeviceName: { type: String, trim: true, maxlength: 200 },
      accountEmail: { type: String, trim: true, maxlength: 320 },
      apiKeyCiphertext: { type: String },
      apiKeyIv: { type: String },
      apiKeyAuthTag: { type: String },
      connectedAt: { type: Date },
    },
    // Omit unpublished articles from the standard patient settings and exports.
    familyPaper: { type: mongoose.Schema.Types.Mixed, select: false },
    photoGallery: {
      albums: {
        type: [new mongoose.Schema({ id: String, title: String, autoPlay: Boolean, photoIds: [String] }, { _id: false })],
        default: undefined,
      },
      review: {
        type: new mongoose.Schema({ time: String, minutes: Number, photos: Boolean, greetings: Boolean, calendar: Boolean }, { _id: false }),
        default: undefined,
      },
      quietHours: {
        type: new mongoose.Schema({
          weekdays: { type: new mongoose.Schema({ start: String, end: String }, { _id: false }), default: null },
          weekend: { type: new mongoose.Schema({ start: String, end: String }, { _id: false }), default: null },
          showClock: { type: Boolean, required: true },
        }, { _id: false }),
        default: undefined,
      },
      autoPlay: {
        type: Boolean,
        required: true,
        default: DEFAULT_PHOTO_GALLERY_SETTINGS.autoPlay,
      },
      slideDurationSeconds: {
        type: Number,
        required: true,
        min: MIN_PHOTO_SLIDE_DURATION_SECONDS,
        max: MAX_PHOTO_SLIDE_DURATION_SECONDS,
        default: DEFAULT_PHOTO_GALLERY_SETTINGS.slideDurationSeconds,
      },
    },
    photos: [
      {
        uploadId: String,
        caption: { type: String, trim: true, maxlength: 500, default: '' },
        createdAt: { type: Date },
        openedAt: { type: Date, default: null },
        heart: Boolean,
        voiceReply: { type: Buffer, select: false },
        voiceType: { type: String, enum: ['audio/webm', 'audio/ogg', 'audio/mp4'] },
        voiceAt: Date,
        description: { type: String, trim: true, maxlength: 500, default: '' },
        contentType: { type: String, required: true },
        data: { type: Buffer },
        storageId: { type: mongoose.Schema.Types.ObjectId },
        size: { type: Number, required: true },
      },
    ],
    homeScreenTexts: [
      {
        text: { type: String, trim: true, required: true, maxlength: 1000 },
        createdAt: { type: Date },
        openedAt: { type: Date, default: null },
        backgroundColor: {
          type: String,
          required: true,
          uppercase: true,
          match: /^#[0-9A-F]{6}$/,
        },
        textColor: {
          type: String,
          required: true,
          uppercase: true,
          match: /^#[0-9A-F]{6}$/,
        },
      },
    ],
  },
  { collection: 'apps', timestamps: true }
);

appsSchema.plugin((schema) => toJSON(schema, true));
appsSchema.index(
  { 'call.twilioPhoneNumber': 1 },
  {
    unique: true,
    partialFilterExpression: { 'call.twilioPhoneNumber': { $type: 'string' } },
  }
);

export default mongoose.model('Apps', appsSchema);
