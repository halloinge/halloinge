import { beforeEach, describe, expect, it, vi } from 'vitest';

const { appsService, broadcastSettingsChanged, dailyRoutineResponsesService, storageUsageService } = vi.hoisted(() => ({
  appsService: {
    configuredCalendarEntries: vi.fn((entries: unknown) => entries),
    configuredDailyRoutines: vi.fn((entries: unknown) => entries || []),
    configuredProviders: vi.fn((entries: unknown) => entries || []),
    mergedCalendarEntries: vi.fn((entry: any) => entry?.calendar?.entries || []),
    getByPatient: vi.fn(),
    setHomeScreenPhotoPresentation: vi.fn(),
    clearHomeScreenPhotoPresentation: vi.fn(),
    upsertByPatient: vi.fn(),
    addPhoto: vi.fn(),
    updatePhotoDescription: vi.fn(),
  },
  broadcastSettingsChanged: vi.fn(),
  dailyRoutineResponsesService: { listForPatient: vi.fn() },
  storageUsageService: {
    StorageQuotaExceededError: class StorageQuotaExceededError extends Error {
      code = 'organization_storage_quota_exceeded';
      status = 507;
      storage: any;
      constructor(storage: any) {
        super('The organization storage limit has been reached');
        this.storage = storage;
      }
    },
  },
}));

vi.mock('../../src/apps/programme.js', () => ({ withProgramme: async (entries: unknown[]) => entries }));
vi.mock('../../src/apps/apps.service.js', () => appsService);
vi.mock('../../src/routes/v1/companionSync.ws.js', () => ({ broadcastSettingsChanged }));
vi.mock('../../src/dailyRoutines/dailyRoutineResponses.service.js', () => dailyRoutineResponsesService);
vi.mock('../../src/storageUsage/storageUsage.service.js', () => storageUsageService);
vi.mock('@internetderdinge/api', () => ({
  toJSON: vi.fn(),
  ApiError: class ApiError extends Error {
    statusCode: number;
    constructor(statusCode: number, message: string) {
      super(message);
      this.statusCode = statusCode;
    }
  },
  catchAsync: (handler: unknown) => handler,
  usersService: { getById: vi.fn() },
}));

import {
  deviceSettingsFor,
  getCalendar,
  setHomeScreenPhotoPresentation,
  settingsFor,
  updateApps,
  uploadPhoto,
  updatePhotoDescription,
} from '../../src/apps/apps.controller.js';

const organization = '65a63cfdc48687aa35b8a97f';
const patient = '65a63cfdc48687aa35b8a980';

it('includes the selected icon style in companion and device snapshots with a legacy default', () => {
  for (const snapshot of [settingsFor, deviceSettingsFor]) {
    expect(snapshot({ mainMenu: { iconStyle: 'familiar', items: [] } }).mainMenu.iconStyle).toBe('familiar');
    expect(snapshot({ mainMenu: { items: [] } }).mainMenu.iconStyle).toBe('standard');
    expect(snapshot(null).mainMenu.iconStyle).toBe('standard');
  }
});
const entries = [
  {
    id: '550e8400-e29b-41d4-a716-446655440000',
    title: 'Arzttermin',
    startAt: '2026-08-20T10:00:00.000Z',
    reminderMinutesBefore: 30,
  },
];

describe('apps controller calendar settings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    appsService.configuredCalendarEntries.mockImplementation((value: unknown) => value);
    appsService.mergedCalendarEntries.mockImplementation((entry: any) => entry?.calendar?.entries || []);
  });

  it('includes normalized calendar entries in settings snapshots', () => {
    expect(settingsFor({ calendar: { entries } })).toMatchObject({
      calendar: { entries },
    });
    expect(appsService.configuredCalendarEntries).toHaveBeenCalledWith(entries);
  });

  it('exposes providers to the device without their phone number and adds them to the call allowlist', () => {
    const provider = {
      id: '550e8400-e29b-41d4-a716-446655440001',
      name: 'Apotheke am Markt',
      category: 'Apotheke',
      color: '#2F6FED',
      phoneNumber: '+49345123456',
      phoneType: 'landline',
      openingHours: 'Mo–Fr: 08:00–18:00 Uhr',
    };

    const settings = deviceSettingsFor({ providers: { entries: [provider] } });

    expect(settings.providers.entries).toEqual([
      {
        id: provider.id,
        name: provider.name,
        category: provider.category,
        color: provider.color,
        openingHours: provider.openingHours,
      },
    ]);
    expect(settings.call.contacts).toContainEqual({
      id: provider.id,
      kind: 'phone',
      name: provider.name,
    });
    expect(JSON.stringify(settings)).not.toContain(provider.phoneNumber);
  });

  it('only flags invitations for the selected guest while the contact is approved', async () => {
    const item = { ...entries[0], meetingGuests: [organization] };
    const contact = { kind: 'memo', user: organization };
    for (const [member, contacts, invited] of [[organization, [contact], true], [patient, [contact], false], [organization, [], false]] as const) {
      appsService.getByPatient.mockResolvedValue({ calendar: { entries: [item] }, call: { contacts } });
      const send = vi.fn();
      await getCalendar({ params: { patientId: patient } } as any, { locals: { appsMember: { id: member } }, send } as any, vi.fn());
      expect(send.mock.calls[0][0].invitationIds).toEqual(invited ? [item.id] : undefined);
    }
  });

  it('persists and broadcasts calendar changes', async () => {
    appsService.upsertByPatient.mockResolvedValue({ organization, calendar: { entries } });
    const send = vi.fn();

    await (updateApps as any)(
      {
        params: { patientId: patient },
        body: { organization, calendar: { entries } },
      },
      { send }
    );

    expect(appsService.upsertByPatient).toHaveBeenCalledWith(
      expect.objectContaining({ patient, organization, calendar: { entries } })
    );
    expect(broadcastSettingsChanged).toHaveBeenCalledWith(
      expect.objectContaining({
        patientId: patient,
        organization,
        desiredState: expect.objectContaining({ calendar: { entries } }),
      })
    );
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ patient, calendar: { entries } }));
  });

  it('returns a clear quota response when an organization upload no longer fits', async () => {
    const storage = {
      organization,
      usedBytes: 500 * 1024 * 1024,
      limitBytes: 500 * 1024 * 1024,
      remainingBytes: 0,
      percentUsed: 100,
      full: true,
    };
    appsService.addPhoto.mockRejectedValueOnce(new storageUsageService.StorageQuotaExceededError(storage));
    const response: any = { status: vi.fn(), send: vi.fn() };
    response.status.mockReturnValue(response);

    await (uploadPhoto as any)(
      {
        params: { patientId: patient },
        body: {
          organization,
          caption: 'Foto',
          contentType: 'image/jpeg',
          data: Buffer.from('photo').toString('base64'),
        },
      },
      response
    );

    expect(response.status).toHaveBeenCalledWith(507);
    expect(response.send).toHaveBeenCalledWith({
      code: 'organization_storage_quota_exceeded',
      message: 'Das Speicherlimit der Organisation ist erreicht.',
      storage,
    });
  });

  it('persists and broadcasts the clock timezone and display preferences', async () => {
    const clock = { timeZone: 'Europe/Berlin', displayMode: 'analog', textSize: 'large', showSeconds: false, showDate: false, showWeekday: true, dateFormat: 'numeric' };
    appsService.upsertByPatient.mockResolvedValue({ organization, clock });
    const send = vi.fn();

    await (updateApps as any)(
      {
        params: { patientId: patient },
        body: { organization, clock },
      },
      { send }
    );

    expect(appsService.upsertByPatient).toHaveBeenCalledWith(expect.objectContaining({ patient, organization, clock }));
    expect(broadcastSettingsChanged).toHaveBeenCalledWith(
      expect.objectContaining({
        patientId: patient,
        organization,
        desiredState: expect.objectContaining({ clock }),
      })
    );
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ patient, clock }));
  });

  it('persists and broadcasts automatic photo gallery playback', async () => {
    const photoGallery = { autoPlay: true, slideDurationSeconds: 12 };
    appsService.upsertByPatient.mockResolvedValue({ organization, photoGallery });
    const send = vi.fn();

    await (updateApps as any)(
      {
        params: { patientId: patient },
        body: { organization, photoGallery },
      },
      { send }
    );

    expect(appsService.upsertByPatient).toHaveBeenCalledWith(
      expect.objectContaining({ patient, organization, photoGallery })
    );
    expect(broadcastSettingsChanged).toHaveBeenCalledWith(
      expect.objectContaining({
        patientId: patient,
        organization,
        desiredState: expect.objectContaining({ photoGallery }),
      })
    );
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ patient, photoGallery }));
  });

  it('persists and broadcasts the home screen configuration', async () => {
    const homeScreen = {
      showWeather: true,
      showNextCalendarEntry: false,
      announcement: {
        title: 'Besuch am Nachmittag',
        body: 'Anna kommt um 15 Uhr vorbei.',
      },
    };
    appsService.upsertByPatient.mockResolvedValue({ organization, homeScreen });
    const send = vi.fn();

    await (updateApps as any)(
      {
        params: { patientId: patient },
        body: { organization, homeScreen },
      },
      { send }
    );

    expect(appsService.upsertByPatient).toHaveBeenCalledWith(expect.objectContaining({ patient, organization, homeScreen }));
    expect(broadcastSettingsChanged).toHaveBeenCalledWith(
      expect.objectContaining({
        patientId: patient,
        organization,
        desiredState: expect.objectContaining({
          homeScreen: { ...homeScreen, albumItem: null, photoPresentation: null },
        }),
      })
    );
  });

  it('starts and broadcasts a timed home screen photo presentation', async () => {
    const photoPresentation = {
      photoIds: ['65a63cfdc48687aa35b8a981', '65a63cfdc48687aa35b8a982'],
      textIds: [],
      startedAt: new Date('2099-08-31T12:00:00.000Z'),
      expiresAt: new Date('2099-08-31T14:00:00.000Z'),
    };
    appsService.setHomeScreenPhotoPresentation.mockResolvedValue({
      organization,
      homeScreen: { photoPresentation },
    });
    const send = vi.fn();

    await (setHomeScreenPhotoPresentation as any)(
      {
        params: { patientId: patient },
        body: { photoIds: photoPresentation.photoIds, textIds: [], durationHours: 2 },
      },
      { send, status: vi.fn() }
    );

    expect(appsService.setHomeScreenPhotoPresentation).toHaveBeenCalledWith({
      patient,
      photoIds: photoPresentation.photoIds,
      textIds: [],
      durationHours: 2,
    });
    expect(broadcastSettingsChanged).toHaveBeenCalledWith(
      expect.objectContaining({
        patientId: patient,
        organization,
        desiredState: expect.objectContaining({
          homeScreen: expect.objectContaining({
            photoPresentation: {
              photoIds: photoPresentation.photoIds,
              textIds: [],
              startedAt: photoPresentation.startedAt.toISOString(),
              expiresAt: photoPresentation.expiresAt.toISOString(),
            },
          }),
        }),
      })
    );
    expect(send).toHaveBeenCalledWith({
      photoPresentation: {
        photoIds: photoPresentation.photoIds,
        textIds: [],
        startedAt: photoPresentation.startedAt.toISOString(),
        expiresAt: photoPresentation.expiresAt.toISOString(),
      },
    });
  });

  it('persists and broadcasts controller bindings to the device', async () => {
    const controller = {
      enabled: true,
      bindings: {
        topLeft: 'back',
        topRight: 'select',
        rotateClockwise: 'next',
        rotateCounterClockwise: 'previous',
        knobPress: 'back',
      },
    };
    appsService.upsertByPatient.mockResolvedValue({ organization, controller });
    const send = vi.fn();

    await (updateApps as any)(
      {
        params: { patientId: patient },
        body: { organization, controller },
      },
      { send }
    );

    expect(appsService.upsertByPatient).toHaveBeenCalledWith(expect.objectContaining({ patient, organization, controller }));
    expect(broadcastSettingsChanged).toHaveBeenCalledWith(
      expect.objectContaining({
        patientId: patient,
        organization,
        desiredState: expect.objectContaining({ controller }),
      })
    );
  });

  it.each([true, false])('persists and broadcasts card activation, swipe gestures, button sounds and reduced motion = %s', async (reduceMotion) => {
    const deviceUi = { addressMode: reduceMotion ? 'informal' : 'formal', cardActivation: 'selectThenOpen', reduceMotion, swipeGestures: !reduceMotion, buttonSounds: !reduceMotion };
    appsService.upsertByPatient.mockResolvedValue({ organization, deviceUi });
    const send = vi.fn();

    await (updateApps as any)(
      {
        params: { patientId: patient },
        body: { organization, deviceUi },
      },
      { send }
    );

    expect(appsService.upsertByPatient).toHaveBeenCalledWith(expect.objectContaining({ patient, organization, deviceUi }));
    expect(broadcastSettingsChanged).toHaveBeenCalledWith(
      expect.objectContaining({
        patientId: patient,
        organization,
        desiredState: expect.objectContaining({ deviceUi }),
      })
    );
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ patient, deviceUi }));
  });

  it('persists and broadcasts the device voice-chat button setting', async () => {
    const voiceAssistant = {
      showButton: true,
      voice: 'marin',
      realtimeModel: 'gpt-realtime-2.1',
      transcriptionModel: 'gpt-transcribe',
      transcriptionHints: 'Ramipril, Gudrun',
      prompt: 'Bitte antworte kurz.',
      speakingSpeed: 1,
    };
    appsService.upsertByPatient.mockResolvedValue({ organization, voiceAssistant });
    const send = vi.fn();

    await (updateApps as any)(
      {
        params: { patientId: patient },
        body: { organization, voiceAssistant },
      },
      { send }
    );

    expect(appsService.upsertByPatient).toHaveBeenCalledWith(
      expect.objectContaining({ patient, organization, voiceAssistant })
    );
    expect(broadcastSettingsChanged).toHaveBeenCalledWith(
      expect.objectContaining({
        patientId: patient,
        organization,
        desiredState: expect.objectContaining({
          voiceAssistant: expect.objectContaining({ showButton: true }),
        }),
      })
    );
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        patient,
        voiceAssistant: expect.objectContaining({
          showButton: true,
          realtimeModel: 'gpt-realtime-2.1',
          transcriptionModel: 'gpt-transcribe',
        }),
      })
    );
  });

  it('persists and broadcasts the movement coach speech setting', async () => {
    const movementCoach = {
      backgroundBeatEnabled: false,
      successSoundEnabled: true,
      speechEnabled: true,
      speechModel: 'tts-1-hd',
      speechVoice: 'nova',
      speakingSpeed: 0.9,
    };
    appsService.upsertByPatient.mockResolvedValue({ organization, movementCoach });
    const send = vi.fn();

    await (updateApps as any)(
      {
        params: { patientId: patient },
        body: { organization, movementCoach },
      },
      { send }
    );

    expect(appsService.upsertByPatient).toHaveBeenCalledWith(
      expect.objectContaining({ patient, organization, movementCoach })
    );
    expect(broadcastSettingsChanged).toHaveBeenCalledWith(
      expect.objectContaining({
        patientId: patient,
        organization,
        desiredState: expect.objectContaining({ movementCoach }),
      })
    );
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ patient, movementCoach }));
  });

  it('persists and broadcasts official warning settings', async () => {
    const officialWarnings = {
      enabled: true,
      districtKey: '14713',
      locationName: 'Leipzig',
      minimumSeverity: 'Moderate',
    };
    appsService.upsertByPatient.mockResolvedValue({ organization, officialWarnings });
    const send = vi.fn();

    await (updateApps as any)(
      {
        params: { patientId: patient },
        body: { organization, officialWarnings },
      },
      { send }
    );

    expect(appsService.upsertByPatient).toHaveBeenCalledWith(
      expect.objectContaining({ patient, organization, officialWarnings })
    );
    expect(broadcastSettingsChanged).toHaveBeenCalledWith(
      expect.objectContaining({
        patientId: patient,
        organization,
        desiredState: expect.objectContaining({ officialWarnings }),
      })
    );
  });

  it('returns the merged calendar without exposing the stored app entry', async () => {
    const appEntry = { calendar: { entries }, privateValue: 'secret' };
    appsService.getByPatient.mockResolvedValue(appEntry);
    appsService.mergedCalendarEntries.mockReturnValue(entries);
    const send = vi.fn();

    await (getCalendar as any)({ params: { patientId: patient } }, { send });

    expect(appsService.getByPatient).toHaveBeenCalledWith(patient);
    expect(appsService.mergedCalendarEntries).toHaveBeenCalledWith(appEntry);
    expect(send).toHaveBeenCalledWith({ entries });
  });

  it('never includes public feed secrets in companion or device snapshots', () => {
    const entry = {
      calendar: {
        entries,
        publicFeed: {
          urlCiphertext: 'secret-ciphertext',
          urlIv: 'secret-iv',
          urlAuthTag: 'secret-tag',
          host: 'calendar.example.org',
          filterKey: 'patient-a',
        },
      },
    };

    expect(JSON.stringify(settingsFor(entry))).not.toMatch(/publicFeed|secret|calendar\.example\.org|patient-a/);
    expect(JSON.stringify(deviceSettingsFor(entry))).not.toMatch(/publicFeed|secret|calendar\.example\.org|patient-a/);
  });
});


describe('photo description controller', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns the saved description and tells the device to refresh its gallery', async () => {
    const photoId = '65a63cfdc48687aa35b8a981';
    appsService.updatePhotoDescription.mockResolvedValue({
      organization,
      photos: [{ _id: photoId, caption: 'IMG_1234', description: 'Im Garten', contentType: 'image/jpeg', size: 5 }],
    });
    const send = vi.fn();
    await (updatePhotoDescription as any)({ params: { patientId: patient, photoId }, body: { description: 'Im Garten' } }, { send });
    expect(appsService.updatePhotoDescription).toHaveBeenCalledWith(patient, photoId, 'Im Garten');
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ id: photoId, description: 'Im Garten' }));
    expect(broadcastSettingsChanged).toHaveBeenCalledWith(expect.objectContaining({
      patientId: patient, organization, desiredState: expect.objectContaining({ photosRevision: expect.any(Number) }),
    }));
  });

  it('returns 404 without broadcasting when the media is absent', async () => {
    appsService.updatePhotoDescription.mockResolvedValue(null);
    const response: any = { status: vi.fn(), send: vi.fn() };
    response.status.mockReturnValue(response);
    await (updatePhotoDescription as any)({ params: { patientId: patient, photoId: 'missing' }, body: { description: '' } }, response);
    expect(response.status).toHaveBeenCalledWith(404);
    expect(broadcastSettingsChanged).not.toHaveBeenCalled();
  });
});

it('includes analysis selections and defaults in both settings snapshots', () => {
  for (const snapshot of [settingsFor, deviceSettingsFor]) {
    expect(snapshot(null).analysisModels).toEqual({ deviceVideo: 'default', packages: 'default', companionVideo: 'default', documents: 'default' });
    expect(snapshot({ analysisModels: { packages: 'gpt-6-astra', documents: 'gpt-4o' } }).analysisModels)
      .toEqual({ deviceVideo: 'default', packages: 'gpt-6-astra', companionVideo: 'default', documents: 'gpt-4o' });
  }
});

it.each(['formal', 'informal'])('preserves address mode %s together with all-frame intake settings', async (addressMode) => {
  const { updateAppsSchema } = await import('../../src/apps/apps.schemas.js');
  const body = updateAppsSchema.body.parse({
    organization,
    deviceUi: { addressMode },
    intakeDetection: { enabled: true, saveAllFrames: true, enableMediaPipe: true, mediaPipeAllFrames: true },
  });
  appsService.upsertByPatient.mockResolvedValue(body);
  const send = vi.fn();
  await (updateApps as any)({ params: { patientId: patient }, body }, { send });
  expect(appsService.upsertByPatient).toHaveBeenCalledWith(expect.objectContaining({
    patient, deviceUi: body.deviceUi, intakeDetection: body.intakeDetection,
  }));
  for (const snapshot of [settingsFor(body), deviceSettingsFor(body)]) {
    expect(snapshot.deviceUi.addressMode).toBe(addressMode);
    expect(snapshot.intakeDetection).toMatchObject({
      enabled: true, saveAllFrames: true, enableMediaPipe: true, mediaPipeAllFrames: true,
    });
  }
  expect(broadcastSettingsChanged).toHaveBeenCalledWith(expect.objectContaining({
    desiredState: expect.objectContaining({
      deviceUi: expect.objectContaining({ addressMode }),
      intakeDetection: expect.objectContaining({ saveAllFrames: true }),
    }),
  }));
});

it('includes the shelf in live device snapshots without exposing other everyday settings', () => {
  const book = { id: '084a87ce-30d3-4163-90e0-0338b19410d2', title: 'Abend', cover: 'c'.repeat(24), chapters: ['a'.repeat(24)] };
  const entry = { everyday: { books: [book], facility: { urlCiphertext: 'not-for-device' } } };
  const snapshot = deviceSettingsFor(entry);
  expect(snapshot.books).toEqual([book]);
  expect(snapshot).not.toHaveProperty('everyday');
  expect(deviceSettingsFor({ everyday: { books: [{ ...book, chapters: ['../missing'] }] } })).not.toHaveProperty('books');
});
