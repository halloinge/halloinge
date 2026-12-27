import { describe, expect, it } from 'vitest';
import {
  homeScreenTextCreateSchema,
  photoHomeScreenUpdateSchema,
  photoOrderSchema,
  photoUploadSchema,
  photoDescriptionUpdateSchema,
  updateAppsSchema,
} from '../../src/apps/apps.schemas.js';
import { configuredMainMenuItems, MAIN_MENU_APP_IDS } from '../../src/apps/mainMenuApps.js';
import { configuredAnalysisModels } from '../../src/apps/analysisModelSettings.js';
import { configuredVoiceAssistantTranscriptionModel } from '../../src/apps/voiceAssistantSettings.js';

const organization = '65a63cfdc48687aa35b8a97f';

it('accepts both menu icon styles and legacy requests, but rejects unknown styles', () => {
  for (const iconStyle of ['standard', 'familiar', undefined]) {
    const result = updateAppsSchema.body.safeParse({ organization, mainMenu: { items: [], iconStyle } });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.mainMenu?.iconStyle).toBe(iconStyle);
  }
  expect(updateAppsSchema.body.safeParse({ organization, mainMenu: { items: [], iconStyle: 'unknown' } }).success).toBe(false);
});
const patient = '65a63cfdc48687aa35b8a97e';

it('accepts intake timeframes from one minute to three hours and preserves the default', () => {
  for (const timeoutMinutes of [1, 2, 3, 4, 5, 60, 180]) {
    const result = updateAppsSchema.body.parse({ organization, intakeDetection: { enabled: true, timeoutMinutes } });
    expect(result.intakeDetection?.timeoutMinutes).toBe(timeoutMinutes);
  }
  for (const timeoutMinutes of [0, -1, 0.5, 1.5, 181]) {
    expect(updateAppsSchema.body.safeParse({ organization, intakeDetection: { enabled: true, timeoutMinutes } }).success).toBe(false);
  }
  expect(updateAppsSchema.body.parse({ organization, intakeDetection: { enabled: true } }).intakeDetection?.timeoutMinutes).toBe(60);
});

const calendarEntry = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  title: 'Physiotherapie',
  startAt: '2026-08-18T08:00:00.000Z',
  endAt: '2026-08-18T09:00:00.000Z',
  location: 'Therapiezentrum',
  notes: 'Versichertenkarte mitnehmen',
  color: '#57a5ff',
  reminderMinutesBefore: 30,
};
const dailyRoutine = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  kind: 'check_in',
  title: 'Morgen-Check-in',
  prompt: 'Wie geht es Ihnen heute?',
  time: '09:00',
  daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
  enabled: true,
  responseOptions: [
    { id: 'good', label: 'Gut' },
    { id: 'need_help', label: 'Ich brauche Unterstützung' },
  ],
  snoozeMinutes: 15,
};
const activationEntry = {
  id: 'a1100000-0000-4000-8000-000000000001',
  title: 'Farben entdecken',
  prompt: 'Welche Farben sehen Sie?',
  instructions: ['Schauen Sie sich um.', 'Nennen Sie drei Farben.'],
  durationMinutes: 5,
  category: 'perception',
};
const movementEntry = {
  id: 'b2200000-0000-4000-8000-000000000001',
  title: 'Schultern lockern',
  prompt: 'Eine ruhige Einheit im Sitzen.',
  instructions: ['Stabil hinsetzen.', 'Schultern langsam kreisen.'],
  durationMinutes: 4,
  intensity: 'very_gentle',
  seated: true,
  safetyNote: 'Nur so weit bewegen, wie es angenehm ist.',
};
const biographyEntry = {
  id: 'c3300000-0000-4000-8000-000000000001',
  title: 'Kindheit und Zuhause',
  prompt: 'Wie sah Ihr Zuhause als Kind aus?',
  followUpPrompts: ['Wer gehörte zu Ihrem Alltag?', 'Was mochten Sie dort besonders?'],
  durationMinutes: 10,
  theme: 'childhood',
};
const pictureQuizEntry = {
  id: 'd4400000-0000-4000-8000-000000000001',
  photoId: '507f1f77bcf86cd799439011',
  question: 'Wer ist auf diesem Foto?',
  answer: 'Maria und Paul im Garten',
  conversationPrompt: 'Was haben Sie im Garten gern gemacht?',
};
const providerEntry = {
  id: 'e5500000-0000-4000-8000-000000000001',
  name: 'Hausarztpraxis am Markt',
  category: 'Hausarztpraxis',
  color: '#B85C38',
  phoneNumber: '+49345123456',
  phoneType: 'landline',
  openingHours: 'Mo–Fr: 08:00–12:00 Uhr',
  address: 'Markt 1, Halle',
};

describe('controller settings schema', () => {
  it('accepts configurable controller bindings', () => {
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        controller: {
          enabled: true,
          bindings: {
            topLeft: 'assistant',
            topRight: 'select',
            rotateClockwise: 'next',
            rotateCounterClockwise: 'previous',
            knobPress: 'back',
          },
        },
      }).success
    ).toBe(true);
  });

  it('rejects unknown and incomplete bindings while keeping old clients compatible', () => {
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        controller: {
          enabled: true,
          bindings: {
            topLeft: 'launch_everything',
            topRight: 'select',
            rotateClockwise: 'next',
            rotateCounterClockwise: 'previous',
            knobPress: 'back',
          },
        },
      }).success
    ).toBe(false);
    // Four-control clients from before knob-press support remain compatible.
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        controller: {
          enabled: true,
          bindings: {
            topLeft: 'select',
            topRight: 'back',
            rotateClockwise: 'previous',
            rotateCounterClockwise: 'next',
          },
        },
      }).success
    ).toBe(true);
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        controller: {
          enabled: true,
          bindings: { topLeft: 'back' },
        },
      }).success
    ).toBe(false);
  });
});

describe('device UI settings schema', () => {
  it('defaults older settings to normal motion and accepts toggling the preference', () => {
    expect(updateAppsSchema.body.parse({ organization, deviceUi: {} }).deviceUi).toEqual({
      addressMode: 'formal',
      cardActivation: 'direct',
      reduceMotion: false,
      swipeGestures: true,
      buttonSounds: true,
    });
    for (const reduceMotion of [true, false]) {
      expect(updateAppsSchema.body.parse({ organization, deviceUi: { reduceMotion } }).deviceUi?.reduceMotion)
        .toBe(reduceMotion);
    }
    expect(updateAppsSchema.body.safeParse({ organization, deviceUi: { reduceMotion: 'true' } }).success)
      .toBe(false);
  });

  it('accepts the three supported card activation modes', () => {
    for (const cardActivation of ['direct', 'selectThenOpen', 'doubleTap']) {
      expect(
        updateAppsSchema.body.safeParse({
          organization,
          deviceUi: { cardActivation },
        }).success
      ).toBe(true);
    }
  });

  it('rejects unknown card activation modes', () => {
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        deviceUi: { cardActivation: 'tripleTap' },
      }).success
    ).toBe(false);
  });
});

describe('provider settings schema', () => {
  it('accepts arbitrary provider categories with opening hours and a phone number', () => {
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        providers: { entries: [providerEntry] },
      }).success
    ).toBe(true);
  });

  it('adds the familiar green to provider updates from older clients', () => {
    const result = updateAppsSchema.body.safeParse({
      organization,
      providers: { entries: [{ ...providerEntry, color: undefined }] },
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.providers?.entries[0]?.color).toBe('#238D68');
    }
  });

  it('rejects duplicate providers and phone numbers without an international prefix', () => {
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        providers: { entries: [providerEntry, providerEntry] },
      }).success
    ).toBe(false);
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        providers: { entries: [{ ...providerEntry, phoneNumber: '0345 123456' }] },
      }).success
    ).toBe(false);
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        providers: { entries: [{ ...providerEntry, color: 'orange' }] },
      }).success
    ).toBe(false);
  });
});

describe('personal picture quiz settings schema', () => {
  it('accepts a personal photo question with an optional conversation prompt', () => {
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        pictureQuiz: { entries: [pictureQuizEntry] },
      }).success
    ).toBe(true);
  });

  it('rejects duplicate photos and incomplete cards', () => {
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        pictureQuiz: {
          entries: [pictureQuizEntry, { ...pictureQuizEntry, id: 'd4400000-0000-4000-8000-000000000002' }],
        },
      }).success
    ).toBe(false);
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        pictureQuiz: { entries: [{ ...pictureQuizEntry, answer: '' }] },
      }).success
    ).toBe(false);
  });
});

describe('photo order schema', () => {
  it('accepts a unique, ordered list of photo IDs', () => {
    expect(
      photoOrderSchema.body.safeParse({
        photoIds: ['65a63cfdc48687aa35b8a980', '65a63cfdc48687aa35b8a981'],
      }).success
    ).toBe(true);
    expect(photoOrderSchema.params.safeParse({ patientId: patient }).success).toBe(true);
  });

  it('rejects duplicate photo IDs', () => {
    expect(
      photoOrderSchema.body.safeParse({
        photoIds: ['65a63cfdc48687aa35b8a980', '65a63cfdc48687aa35b8a980'],
      }).success
    ).toBe(false);
  });
});

describe('photo gallery playback schema', () => {
  it('accepts automatic playback with a bounded photo duration', () => {
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        photoGallery: { autoPlay: true, slideDurationSeconds: 12 },
      }).success
    ).toBe(true);
  });

  it('rejects slideshow durations outside 3 to 120 seconds', () => {
    for (const slideDurationSeconds of [2, 121, 5.5]) {
      expect(
        updateAppsSchema.body.safeParse({
          organization,
          photoGallery: { autoPlay: true, slideDurationSeconds },
        }).success
      ).toBe(false);
    }
  });
});

describe('home screen photo presentation schema', () => {
  it('accepts one or more unique photos for each supported duration', () => {
    for (const durationHours of [1, 2, 3, 4, 24, 48]) {
      expect(
        photoHomeScreenUpdateSchema.body.safeParse({
          photoIds: ['65a63cfdc48687aa35b8a980', '65a63cfdc48687aa35b8a981'],
          durationHours,
        }).success
      ).toBe(true);
    }
  });

  it('accepts text-only and mixed presentations', () => {
    expect(
      photoHomeScreenUpdateSchema.body.safeParse({
        textIds: ['65a63cfdc48687aa35b8a982'],
        durationHours: 1,
      }).success
    ).toBe(true);
    expect(
      photoHomeScreenUpdateSchema.body.safeParse({
        photoIds: ['65a63cfdc48687aa35b8a980'],
        textIds: ['65a63cfdc48687aa35b8a982'],
        durationHours: 48,
      }).success
    ).toBe(true);
    expect(photoHomeScreenUpdateSchema.body.safeParse({ durationHours: 1 }).success).toBe(false);
  });

  it('rejects duplicate photos and unsupported durations', () => {
    expect(
      photoHomeScreenUpdateSchema.body.safeParse({
        photoIds: ['65a63cfdc48687aa35b8a980', '65a63cfdc48687aa35b8a980'],
        durationHours: 2,
      }).success
    ).toBe(false);
    expect(
      photoHomeScreenUpdateSchema.body.safeParse({
        photoIds: ['65a63cfdc48687aa35b8a980'],
        durationHours: 12,
      }).success
    ).toBe(false);
  });
});

describe('home screen media and text schemas', () => {
  it('accepts supported video uploads and normalizes text colors', () => {
    expect(
      photoUploadSchema.body.safeParse({
        organization,
        caption: 'Sommerfest',
        contentType: 'video/mp4',
        data: 'AA==',
      }).success
    ).toBe(true);

    const textResult = homeScreenTextCreateSchema.body.safeParse({
      organization,
      text: '  Wir sehen uns um 15 Uhr.  ',
      backgroundColor: '#1a2b3c',
      textColor: '#ffffff',
    });
    expect(textResult.success).toBe(true);
    if (textResult.success) {
      expect(textResult.data).toMatchObject({
        text: 'Wir sehen uns um 15 Uhr.',
        backgroundColor: '#1A2B3C',
        textColor: '#FFFFFF',
      });
    }
  });

  it('rejects unsupported videos and invalid colors', () => {
    expect(
      photoUploadSchema.body.safeParse({
        organization,
        contentType: 'video/x-msvideo',
        data: 'AA==',
      }).success
    ).toBe(false);
    expect(
      homeScreenTextCreateSchema.body.safeParse({
        organization,
        text: 'Hinweis',
        backgroundColor: 'blue',
        textColor: '#FFFFFF',
      }).success
    ).toBe(false);
  });
});

describe('wellbeing app settings schemas', () => {
  it('accepts activation, movement, and biography content in one update', () => {
    const result = updateAppsSchema.body.safeParse({
      organization,
      activation: { entries: [activationEntry] },
      movement: { entries: [movementEntry] },
      biography: { entries: [biographyEntry] },
    });

    expect(result.success).toBe(true);
  });

  it('rejects duplicate IDs and incomplete guided content', () => {
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        activation: { entries: [activationEntry, activationEntry] },
      }).success
    ).toBe(false);
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        movement: { entries: [{ ...movementEntry, safetyNote: '' }] },
      }).success
    ).toBe(false);
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        biography: { entries: [{ ...biographyEntry, followUpPrompts: [] }] },
      }).success
    ).toBe(false);
  });
});

describe('daily routine settings schema', () => {
  it('accepts proactive check-ins with a weekly schedule and response choices', () => {
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        dailyRoutines: { entries: [dailyRoutine] },
      }).success
    ).toBe(true);
  });

  it('rejects duplicate routines, missing weekdays, and duplicate response choices', () => {
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        dailyRoutines: { entries: [dailyRoutine, dailyRoutine] },
      }).success
    ).toBe(false);
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        dailyRoutines: { entries: [{ ...dailyRoutine, daysOfWeek: [] }] },
      }).success
    ).toBe(false);
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        dailyRoutines: {
          entries: [
            {
              ...dailyRoutine,
              responseOptions: [dailyRoutine.responseOptions[0], dailyRoutine.responseOptions[0]],
            },
          ],
        },
      }).success
    ).toBe(false);
  });
});

describe('calendar app settings schema', () => {
  it('accepts visit references for memo and phone contacts and rejects image URLs', () => {
    const parse = (visitContactId: string) => updateAppsSchema.body.safeParse({
      organization,
      calendar: { entries: [{ ...calendarEntry, visitContactId }] },
    });
    expect(parse('65a63cfdc48687aa35b8a97e').success).toBe(true);
    expect(parse('aac3d96b-e7cb-4adf-941a-295d330da453').success).toBe(true);
    expect(parse('https://example.org/avatar').success).toBe(false);
  });

  it('accepts a bounded appointment with an optional reminder', () => {
    const result = updateAppsSchema.body.safeParse({
      organization,
      calendar: { entries: [calendarEntry] },
    });

    expect(result.success).toBe(true);
  });

  it('rejects duplicate IDs, invalid ranges, and reminders outside the supported window', () => {
    const duplicate = updateAppsSchema.body.safeParse({
      organization,
      calendar: {
        entries: [
          calendarEntry,
          {
            ...calendarEntry,
            id: calendarEntry.id.toUpperCase(),
            title: 'Doppelter Termin',
          },
        ],
      },
    });
    const invalidRange = updateAppsSchema.body.safeParse({
      organization,
      calendar: {
        entries: [
          {
            ...calendarEntry,
            endAt: '2026-08-18T07:59:00.000Z',
          },
        ],
      },
    });
    const invalidReminder = updateAppsSchema.body.safeParse({
      organization,
      calendar: {
        entries: [{ ...calendarEntry, reminderMinutesBefore: 10_081 }],
      },
    });
    const nilUuid = updateAppsSchema.body.safeParse({
      organization,
      calendar: {
        entries: [
          {
            ...calendarEntry,
            id: '00000000-0000-0000-0000-000000000000',
          },
        ],
      },
    });

    expect(duplicate.success).toBe(false);
    expect(invalidRange.success).toBe(false);
    expect(invalidReminder.success).toBe(false);
    expect(nilUuid.success).toBe(false);
  });

  it('limits each patient calendar to 200 entries', () => {
    const entries = Array.from({ length: 201 }, (_, index) => ({
      ...calendarEntry,
      id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    }));

    expect(
      updateAppsSchema.body.safeParse({
        organization,
        calendar: { entries },
      }).success
    ).toBe(false);
  });
});

describe('clock app settings schema', () => {
  it('accepts display preferences and rejects invalid options', () => {
    const clock = { timeZone: 'Europe/Berlin', displayMode: 'analog', textSize: 'large', showSeconds: false, showDate: false, showWeekday: true, dateFormat: 'numeric' };
    expect(updateAppsSchema.body.parse({ organization, clock }).clock).toEqual(clock);
    for (const invalid of [{ displayMode: 'invalid' }, { textSize: 'tiny' }, { dateFormat: 'invalid' }, { showSeconds: 'false' }, { showDate: 0 }, { showWeekday: null }]) {
      expect(updateAppsSchema.body.safeParse({ organization, clock: { ...clock, ...invalid } }).success).toBe(false);
    }
  });
  it('accepts IANA timezones and rejects unsupported values', () => {
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        clock: { timeZone: 'Europe/Berlin' },
      }).success
    ).toBe(true);
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        clock: { timeZone: 'Not/A_Timezone' },
      }).success
    ).toBe(false);
  });
});

describe('home screen settings schema', () => {
  it('accepts a simple announcement and display switches', () => {
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        homeScreen: {
          showWeather: true,
          showNextCalendarEntry: false,
          announcement: {
            title: 'Kaffee am Nachmittag',
            body: 'Anna kommt um 15 Uhr vorbei.',
          },
        },
      }).success
    ).toBe(true);
  });

  it('rejects an empty announcement title', () => {
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        homeScreen: {
          showWeather: true,
          showNextCalendarEntry: true,
          announcement: { title: '   ', body: 'Text' },
        },
      }).success
    ).toBe(false);
  });
});

describe('official warning settings schema', () => {
  it('accepts an enabled district subscription and a disabled empty subscription', () => {
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        officialWarnings: {
          enabled: true,
          districtKey: '14713',
          locationName: 'Leipzig',
          minimumSeverity: 'Moderate',
        },
      }).success
    ).toBe(true);
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        officialWarnings: {
          enabled: false,
          districtKey: null,
          locationName: null,
          minimumSeverity: 'Minor',
        },
      }).success
    ).toBe(true);
  });

  it('rejects enabled subscriptions without a valid district', () => {
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        officialWarnings: {
          enabled: true,
          districtKey: '123',
          locationName: 'Unbekannt',
          minimumSeverity: 'Minor',
        },
      }).success
    ).toBe(false);
  });
});

describe('voice assistant settings schema', () => {
  it('preserves the Local Qwen placeholder when saving and reading settings', () => {
    const analysisModels = {
      deviceVideo: 'local-qwen-leipzig',
      packages: 'local-qwen-leipzig',
      companionVideo: 'local-qwen-leipzig',
      documents: 'local-qwen-leipzig',
    };
    const settings = updateAppsSchema.body.parse({
      organization,
      analysisModels,
      voiceAssistant: { voice: 'marin', transcriptionModel: 'local-qwen-leipzig' },
    });
    expect(settings.analysisModels).toEqual(analysisModels);
    expect(configuredAnalysisModels(settings.analysisModels)).toEqual(analysisModels);
    expect(settings.voiceAssistant?.transcriptionModel).toBe('local-qwen-leipzig');
    expect(configuredVoiceAssistantTranscriptionModel(settings.voiceAssistant?.transcriptionModel))
      .toBe('local-qwen-leipzig');
  });

  it('accepts supported Realtime voices and rejects unknown voices', () => {
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        voiceAssistant: { voice: 'marin' },
      }).success
    ).toBe(true);
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        voiceAssistant: { voice: 'unknown' },
      }).success
    ).toBe(false);
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        voiceAssistant: {
          showButton: true,
          voice: 'marin',
          realtimeModel: 'gpt-realtime-2.1',
          transcriptionModel: 'gpt-transcribe',
          transcriptionHints: 'Ramipril, Gudrun',
          prompt: 'Bitte antworte kurz.',
          speakingSpeed: 0.9,
        },
      }).success
    ).toBe(true);
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        voiceAssistant: {
          showButton: 'yes',
          voice: 'marin',
          prompt: 'Bitte antworte kurz.',
          speakingSpeed: 1,
        },
      }).success
    ).toBe(false);
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        voiceAssistant: {
          realtimeModel: 'gpt-unknown',
          transcriptionModel: 'gpt-transcribe',
          voice: 'marin',
          prompt: 'Bitte antworte kurz.',
          speakingSpeed: 1,
        },
      }).success
    ).toBe(false);
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        voiceAssistant: {
          realtimeModel: 'gpt-realtime-2.1',
          transcriptionModel: 'whisper-1',
          voice: 'marin',
          prompt: 'Bitte antworte kurz.',
          speakingSpeed: 1,
        },
      }).success
    ).toBe(false);
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        voiceAssistant: {
          voice: 'marin',
          prompt: 'Bitte antworte kurz.',
          speakingSpeed: 2,
        },
      }).success
    ).toBe(false);
  });
});

describe('movement coach speech settings schema', () => {
  it('accepts the internal voice and all supported cloud models', () => {
    for (const { speechModel, speechVoice } of [
      { speechModel: 'gpt-4o-mini-tts', speechVoice: 'marin' },
      { speechModel: 'gpt-4o-mini-tts', speechVoice: 'cedar' },
      { speechModel: 'tts-1', speechVoice: 'nova' },
      { speechModel: 'tts-1-hd', speechVoice: 'shimmer' },
    ]) {
      expect(
        updateAppsSchema.body.safeParse({
          organization,
          movementCoach: {
            speechEnabled: true,
            speechModel,
            speechVoice,
            speakingSpeed: 0.9,
          },
        }).success
      ).toBe(true);
    }

    expect(
      updateAppsSchema.body.safeParse({
        organization,
        movementCoach: {
          speechEnabled: true,
          speechModel: 'system',
          speechVoice: 'marin',
          speakingSpeed: 1,
        },
      }).success
    ).toBe(true);
  });

  it('rejects unknown models, voices, and speeds outside the safe range', () => {
    for (const movementCoach of [
      {
        speechEnabled: true,
        speechModel: 'unknown',
        speechVoice: 'marin',
        speakingSpeed: 0.9,
      },
      {
        speechEnabled: true,
        speechModel: 'gpt-4o-mini-tts',
        speechVoice: 'unknown',
        speakingSpeed: 0.9,
      },
      {
        speechEnabled: true,
        speechModel: 'gpt-4o-mini-tts',
        speechVoice: 'marin',
        speakingSpeed: 1.5,
      },
      {
        speechEnabled: true,
        speechModel: 'tts-1-hd',
        speechVoice: 'marin',
        speakingSpeed: 0.9,
      },
    ]) {
      expect(updateAppsSchema.body.safeParse({ organization, movementCoach }).success).toBe(false);
    }
  });
});

describe('Spotify app settings schema', () => {
  it('accepts an ordered Spotify playlist allowlist', () => {
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        spotify: {
          playlists: [
            { playlistId: '37i9dQZF1DXcBWIGoYBM5M', name: 'Lieblingsmusik' },
            { playlistId: '37i9dQZF1DX4WYpdgoIcn6', name: 'Ruhige Musik' },
          ],
        },
      }).success
    ).toBe(true);
  });

  it('rejects duplicate or malformed Spotify playlist IDs', () => {
    const duplicate = updateAppsSchema.body.safeParse({
      organization,
      spotify: {
        playlists: [
          { playlistId: '37i9dQZF1DXcBWIGoYBM5M', name: 'Eins' },
          { playlistId: '37i9dQZF1DXcBWIGoYBM5M', name: 'Zwei' },
        ],
      },
    });
    const malformed = updateAppsSchema.body.safeParse({
      organization,
      spotify: { playlists: [{ playlistId: 'not-a-playlist', name: 'Falsch' }] },
    });

    expect(duplicate.success).toBe(false);
    expect(malformed.success).toBe(false);
  });
});

describe('radio app settings schema', () => {
  it('accepts an ordered Radio Browser allowlist and rejects arbitrary IDs', () => {
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        radio: {
          stationIds: ['960e57c5-0601-11e8-ae97-52543be04c81', 'deutschlandfunk'],
        },
      }).success
    ).toBe(true);
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        radio: { stationIds: ['https://untrusted.example/stream.mp3'] },
      }).success
    ).toBe(false);
  });
});

describe('news app settings schema', () => {
  it('accepts supported RSS sources and rejects duplicates or arbitrary IDs', () => {
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        news: { sourceIds: ['tagesschau', 'nachrichtenleicht'] },
      }).success
    ).toBe(true);
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        news: { sourceIds: ['tagesschau', 'tagesschau'] },
      }).success
    ).toBe(false);
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        news: { sourceIds: ['https://untrusted.example/feed.xml'] },
      }).success
    ).toBe(false);
  });

  it('accepts public custom RSS feeds and requires their selected configuration', () => {
    const id = `custom-${'a'.repeat(32)}`;
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        news: {
          sourceIds: ['mdr-sachsen', id],
          customSources: [
            {
              id,
              name: 'Lokale Nachrichten',
              feedUrl: 'https://example.org/lokal.rss',
              color: '#6D5FB8',
            },
          ],
        },
      }).success
    ).toBe(true);
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        news: { sourceIds: [id], customSources: [] },
      }).success
    ).toBe(false);
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        news: {
          sourceIds: [id],
          customSources: [
            {
              id,
              name: 'Interne Quelle',
              feedUrl: 'http://localhost/feed.xml',
              color: '#6D5FB8',
            },
          ],
        },
      }).success
    ).toBe(false);
  });
});

describe('YouTube app settings schema', () => {
  it('accepts an ordered YouTube playlist allowlist', () => {
    expect(
      updateAppsSchema.body.safeParse({
        organization,
        youtube: {
          playlists: [
            { playlistId: 'PLrAXtmRdnEQy6nuLMHjMZOz59Oq8Pzfy7', name: 'Alte Schlager' },
            { playlistId: 'UU_x5XG1OV2P6uZZ5FSM9Ttw', name: 'Lieblingskanal' },
          ],
        },
      }).success
    ).toBe(true);
  });

  it('rejects duplicate or malformed YouTube playlist IDs', () => {
    const duplicate = updateAppsSchema.body.safeParse({
      organization,
      youtube: {
        playlists: [
          { playlistId: 'PLrAXtmRdnEQy6nuLMHjMZOz59Oq8Pzfy7', name: 'Eins' },
          { playlistId: 'PLrAXtmRdnEQy6nuLMHjMZOz59Oq8Pzfy7', name: 'Zwei' },
        ],
      },
    });
    const malformed = updateAppsSchema.body.safeParse({
      organization,
      youtube: { playlists: [{ playlistId: 'not a playlist', name: 'Falsch' }] },
    });

    expect(duplicate.success).toBe(false);
    expect(malformed.success).toBe(false);
  });
});

describe('main menu app settings', () => {
  it('accepts movement and gait as independently configured apps', () => {
    const items = [
      { appId: 'gait', enabled: true },
      { appId: 'movement', enabled: false },
    ];
    expect(updateAppsSchema.body.safeParse({ organization, mainMenu: { items } }).success).toBe(true);
    expect(configuredMainMenuItems(items).slice(0, 2)).toEqual(items);
  });

  it('accepts ordered visibility settings and rejects duplicate apps', () => {
    const valid = updateAppsSchema.body.safeParse({
      organization,
      mainMenu: {
        items: [
          { appId: 'weather', enabled: true },
          { appId: 'assistant', enabled: false },
        ],
      },
    });
    const duplicate = updateAppsSchema.body.safeParse({
      organization,
      mainMenu: {
        items: [
          { appId: 'weather', enabled: true },
          { appId: 'weather', enabled: false },
        ],
      },
    });

    expect(valid.success).toBe(true);
    expect(duplicate.success).toBe(false);
  });

  it('keeps configured order and adds new or missing apps as visible defaults', () => {
    const items = configuredMainMenuItems([
      { appId: 'weather', enabled: false },
      { appId: 'assistant', enabled: true },
      { appId: 'unknown', enabled: false },
    ]);

    expect(items.slice(0, 2)).toEqual([
      { appId: 'weather', enabled: false },
      { appId: 'assistant', enabled: true },
    ]);
    expect(items).toHaveLength(MAIN_MENU_APP_IDS.length);
    expect(items.find(({ appId }) => appId === 'spotify')).toEqual({
      appId: 'spotify',
      enabled: false,
    });
    expect(items.find(({ appId }) => appId === 'youtube')).toEqual({
      appId: 'youtube',
      enabled: true,
    });
    expect(items.find(({ appId }) => appId === 'word-guess')).toEqual({
      appId: 'word-guess',
      enabled: false,
    });
    expect(items.find(({ appId }) => appId === 'home-assistant')).toEqual({
      appId: 'home-assistant',
      enabled: false,
    });
  });
});


describe('photo descriptions', () => {
  it('accepts and trims an optional upload description without copying the caption', () => {
    const upload = { organization, caption: 'IMG_1234', contentType: 'image/jpeg', data: 'YQ==' };
    expect(photoUploadSchema.body.parse(upload).description).toBe('');
    expect(photoUploadSchema.body.parse({ ...upload, description: '  Im Garten  ' }).description).toBe('Im Garten');
  });

  it('supports editing and clearing descriptions, but rejects missing or oversized values', () => {
    const body = photoDescriptionUpdateSchema.body;
    expect(body.parse({ description: '  Im Garten  ' })).toEqual({ description: 'Im Garten' });
    expect(body.parse({ description: '   ' })).toEqual({ description: '' });
    expect(body.safeParse({}).success).toBe(false);
    expect(body.safeParse({ description: 'x'.repeat(501) }).success).toBe(false);
    expect(body.safeParse({ description: 'Text', caption: 'IMG_1234' }).success).toBe(false);
  });
});

it('accepts opt-in analysis models and rejects unsupported models and extra fields', () => {
  expect(updateAppsSchema.body.parse({ organization, analysisModels: { documents: 'gpt-6-astra' } }).analysisModels)
    .toEqual({ deviceVideo: 'default', packages: 'default', companionVideo: 'default', documents: 'gpt-6-astra' });
  for (const analysisModels of [{ documents: 'gpt-5.4' }, { packages: 'gpt-4o' }, { documents: 'unknown' }, { secret: 'x' }]) {
    expect(updateAppsSchema.body.safeParse({ organization, analysisModels }).success).toBe(false);
  }
});

it('makes intake skeleton previews opt-in while preserving explicit preference', () => {
  expect(updateAppsSchema.body.parse({ organization, intakeDetection: { enabled: true } }).intakeDetection?.generatePreviews).toBe(false);
  expect(updateAppsSchema.body.parse({ organization, intakeDetection: { enabled: false, generatePreviews: true } }).intakeDetection?.generatePreviews).toBe(true);
});
