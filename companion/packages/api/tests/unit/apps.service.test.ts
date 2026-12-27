import { beforeEach, describe, expect, it, vi } from 'vitest';

const { appsModel, photoMediaStorage, storageUsageService, usersService } = vi.hoisted(() => ({
  usersService: { getById: vi.fn(), getUsersByOrganization: vi.fn() },
  appsModel: {
    findOne: vi.fn(),
    findOneAndUpdate: vi.fn(),
  },
  photoMediaStorage: {
    storePhotoMedia: vi.fn().mockResolvedValue(undefined),
    readPhotoMedia: vi.fn(),
    deletePhotoMedia: vi.fn().mockResolvedValue(undefined),
  },
  storageUsageService: {
    reserveStorage: vi.fn().mockResolvedValue(undefined),
    releaseStorage: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../../src/apps/apps.model.js', () => ({ default: appsModel }));
vi.mock('../../src/apps/photoMediaStorage.js', () => photoMediaStorage);
vi.mock('../../src/storageUsage/storageUsage.service.js', () => storageUsageService);

vi.mock('@internetderdinge/api', () => ({ usersService }));

import * as service from '../../src/apps/apps.service.js';

describe('apps service', () => {
  it('saves and clears an album selection while preserving it for older clients', async () => {
    appsModel.findOneAndUpdate.mockResolvedValue({});
    const homeScreen = { showWeather: true, showNextCalendarEntry: true, announcement: null, photoPresentation: null };
    const albumItem = { kind: 'media' as const, id: '65a63cfdc48687aa35b8a982' };
    for (const selection of [albumItem, null]) {
      await service.upsertByPatient({ patient: 'patient', organization: 'organization', homeScreen: { ...homeScreen, albumItem: selection } });
      expect(appsModel.findOneAndUpdate.mock.lastCall?.[1].$set['homeScreen.albumItem']).toEqual(selection);
    }
    await service.upsertByPatient({ patient: 'patient', organization: 'organization', homeScreen });
    expect(appsModel.findOneAndUpdate.mock.lastCall?.[1].$set).not.toHaveProperty('homeScreen.albumItem');
  });

  it('persists clock display preferences and preserves them for timezone-only updates', async () => {
    appsModel.findOneAndUpdate.mockResolvedValue({});
    await service.upsertByPatient({
      patient: 'patient', organization: 'organization',
      clock: { timeZone: ' Europe/Berlin ', displayMode: 'analog', textSize: 'large', showSeconds: false, showDate: false, showWeekday: false, dateFormat: 'numeric' },
    });
    expect(appsModel.findOneAndUpdate.mock.lastCall?.[1].$set).toEqual({
      organization: 'organization', 'clock.timeZone': 'Europe/Berlin',
      'clock.displayMode': 'analog', 'clock.textSize': 'large', 'clock.showSeconds': false, 'clock.showDate': false,
      'clock.showWeekday': false, 'clock.dateFormat': 'numeric',
    });
    await service.upsertByPatient({ patient: 'patient', organization: 'organization', clock: { timeZone: 'Europe/London' } });
    expect(appsModel.findOneAndUpdate.mock.lastCall?.[1].$set).toEqual({
      organization: 'organization', 'clock.timeZone': 'Europe/London',
    });
  });
  it('persists menu style changes without changing other app preferences', async () => {
    appsModel.findOneAndUpdate.mockResolvedValue({});
    for (const iconStyle of ['familiar', 'standard'] as const) {
      const items = [{ appId: 'radio', enabled: false }, { appId: 'call', enabled: true }];
      await service.upsertByPatient({ patient: 'patient', organization: 'organization', mainMenu: { items, iconStyle } });
      expect(appsModel.findOneAndUpdate.mock.lastCall?.[1].$set).toEqual({
        organization: 'organization', 'mainMenu.items': items, 'mainMenu.iconStyle': iconStyle,
      });
    }
  });

  it('does not reset icon style when an older client only updates menu items', async () => {
    appsModel.findOneAndUpdate.mockResolvedValue({});
    await service.upsertByPatient({ patient: 'patient', organization: 'organization', mainMenu: { items: [] } });
    expect(appsModel.findOneAndUpdate.mock.lastCall?.[1].$set).not.toHaveProperty('mainMenu.iconStyle');
  });
  it('persists the independently disabled movement coach audio switches', async () => {
    appsModel.findOneAndUpdate.mockResolvedValue({});
    await service.upsertByPatient({
      patient: '65a63cfdc48687aa35b8a97e',
      organization: '65a63cfdc48687aa35b8a97f',
      movementCoach: {
        backgroundBeatEnabled: false,
        successSoundEnabled: false,
        speechEnabled: true,
        speechModel: 'system',
        speechVoice: 'marin',
        speakingSpeed: 0.9,
      },
    });
    expect(appsModel.findOneAndUpdate.mock.calls[0][1].$set).toMatchObject({
      'movementCoach.backgroundBeatEnabled': false,
      'movementCoach.successSoundEnabled': false,
      'movementCoach.speechEnabled': true,
    });
  });
  beforeEach(() => {
    vi.clearAllMocks();
    photoMediaStorage.storePhotoMedia.mockResolvedValue(undefined);
    photoMediaStorage.deletePhotoMedia.mockResolvedValue(undefined);
    storageUsageService.reserveStorage.mockResolvedValue(undefined);
    storageUsageService.releaseStorage.mockResolvedValue(undefined);
  });

  it('returns the requested embedded photo instead of depending on a positional projection', async () => {
    const select = vi.fn().mockResolvedValue({
      organization: '65a63cfdc48687aa35b8a97f',
      photos: [
        { _id: '65a63cfdc48687aa35b8a980', contentType: 'image/png', data: Buffer.from('png') },
        { _id: '65a63cfdc48687aa35b8a981', contentType: 'image/jpeg', data: Buffer.from('jpeg') },
      ],
    });
    appsModel.findOne.mockReturnValue({ select });

    const result = await service.getPhoto('65a63cfdc48687aa35b8a97e', '65a63cfdc48687aa35b8a981');

    expect(appsModel.findOne).toHaveBeenCalledWith({ patient: '65a63cfdc48687aa35b8a97e' });
    expect(select).toHaveBeenCalledWith('organization photos');
    expect(result).toMatchObject({
      organization: '65a63cfdc48687aa35b8a97f',
      photo: { _id: '65a63cfdc48687aa35b8a981', contentType: 'image/jpeg' },
    });
  });

  it('returns null when the requested photo is absent', async () => {
    appsModel.findOne.mockReturnValue({
      select: vi.fn().mockResolvedValue({ organization: '65a63cfdc48687aa35b8a97f', photos: [] }),
    });

    await expect(service.getPhoto('65a63cfdc48687aa35b8a97e', '65a63cfdc48687aa35b8a981')).resolves.toBeNull();
  });

  it('checks album membership on the scoped settings write and does not create missing media', async () => {
    appsModel.findOneAndUpdate.mockResolvedValueOnce(null);
    const id = 'a'.repeat(24);
    const album = { id: '00000000-0000-4000-8000-000000000001', title: 'Reise', autoPlay: true, photoIds: [id] };
    await expect(service.upsertByPatient({ patient: 'p', organization: 'o',
      photoGallery: { autoPlay: false, slideDurationSeconds: 10, albums: [album] } })).resolves.toBeNull();
    const [where, , options] = appsModel.findOneAndUpdate.mock.calls[0];
    expect(where).toMatchObject({ organization: 'o', patient: 'p' });
    expect(String(where.photos.$all[0].$elemMatch._id)).toBe(id);
    expect(where.photos.$all[0].$elemMatch.contentType.test('video/mp4')).toBe(false);
    expect(options.upsert).toBe(false);
  });

  it('reuses a completed upload after a lost response without reserving more storage', async () => {
    const uploadId = '00000000-0000-4000-8000-000000000001';
    const photo = { uploadId, _id: 'a'.repeat(24) };
    appsModel.findOne.mockReturnValueOnce({ select: () => ({ lean: async () => ({ photos: [photo] }) }) });
    const input = { patient: 'p', organization: 'o', uploadId, caption: 'Reise', contentType: 'image/png', data: Buffer.from('file') };
    await expect(service.addPhoto(input)).resolves.toEqual(photo);
    expect(appsModel.findOne).toHaveBeenCalledWith({ patient: 'p', organization: 'o', 'photos.uploadId': uploadId });
    expect(storageUsageService.reserveStorage).not.toHaveBeenCalled();
    expect(photoMediaStorage.storePhotoMedia).not.toHaveBeenCalled();
  });

  it('stores new media outside the patient document and reads it back', async () => {
    const data = Buffer.from('video-data');
    appsModel.findOneAndUpdate.mockImplementationOnce(async (_filter, update) => ({
      photos: [update.$push.photos],
    }));

    const created: any = await service.addPhoto({
      patient: '65a63cfdc48687aa35b8a97e',
      organization: '65a63cfdc48687aa35b8a97f',
      caption: 'Sommerfest',
      contentType: 'video/mp4',
      data,
    });

    expect(photoMediaStorage.storePhotoMedia).toHaveBeenCalledWith(
      expect.objectContaining({ data, contentType: 'video/mp4' })
    );
    expect(storageUsageService.reserveStorage).toHaveBeenCalledWith('65a63cfdc48687aa35b8a97f', data.length);
    expect(created).toMatchObject({
      caption: 'Sommerfest',
      contentType: 'video/mp4',
      size: data.length,
    });
    expect(created.data).toBeUndefined();

    photoMediaStorage.readPhotoMedia.mockResolvedValueOnce(data);
    appsModel.findOne.mockReturnValueOnce({
      select: vi.fn().mockResolvedValue({
        organization: '65a63cfdc48687aa35b8a97f',
        photos: [created],
      }),
    });
    const loaded = await service.getPhoto('65a63cfdc48687aa35b8a97e', String(created._id));
    expect(loaded?.photo.data).toEqual(data);
    expect(photoMediaStorage.readPhotoMedia).toHaveBeenCalledOnce();
  });

  it('releases reserved organization storage when media persistence fails', async () => {
    const data = Buffer.from('image-data');
    appsModel.findOneAndUpdate.mockRejectedValueOnce(new Error('database unavailable'));

    await expect(
      service.addPhoto({
        patient: '65a63cfdc48687aa35b8a97e',
        organization: '65a63cfdc48687aa35b8a97f',
        caption: 'Portrait',
        contentType: 'image/jpeg',
        data,
      })
    ).rejects.toThrow('database unavailable');

    expect(photoMediaStorage.deletePhotoMedia).toHaveBeenCalledOnce();
    expect(storageUsageService.releaseStorage).toHaveBeenCalledWith('65a63cfdc48687aa35b8a97f', data.length);
  });

  it('releases organization storage after deleting a media item', async () => {
    const photoId = '65a63cfdc48687aa35b8a980';
    appsModel.findOne.mockReturnValueOnce({
      select: vi.fn().mockResolvedValue({
        organization: '65a63cfdc48687aa35b8a97f',
        photos: [{ _id: photoId, storageId: photoId, size: 4_096 }],
      }),
    });
    appsModel.findOneAndUpdate.mockResolvedValueOnce({ organization: '65a63cfdc48687aa35b8a97f' });

    await service.deletePhoto('65a63cfdc48687aa35b8a97e', photoId);

    expect(photoMediaStorage.deletePhotoMedia).toHaveBeenCalledOnce();
    expect(storageUsageService.releaseStorage).toHaveBeenCalledWith('65a63cfdc48687aa35b8a97f', 4_096);
  });

  it('persists the requested order for all embedded photos', async () => {
    const firstPhoto = { _id: '65a63cfdc48687aa35b8a980', caption: 'First' };
    const secondPhoto = { _id: '65a63cfdc48687aa35b8a981', caption: 'Second' };
    const entry = { photos: [firstPhoto, secondPhoto], save: vi.fn() };
    appsModel.findOne.mockReturnValue({ select: vi.fn().mockResolvedValue(entry) });

    const result = await service.reorderPhotos('65a63cfdc48687aa35b8a97e', [secondPhoto._id, firstPhoto._id]);

    expect(entry.photos).toEqual([secondPhoto, firstPhoto]);
    expect(entry.save).toHaveBeenCalledOnce();
    expect(result).toBe(entry);
  });

  it('rejects an order that does not contain each current photo exactly once', async () => {
    const entry = {
      photos: [
        { _id: '65a63cfdc48687aa35b8a980', caption: 'First' },
        { _id: '65a63cfdc48687aa35b8a981', caption: 'Second' },
      ],
      save: vi.fn(),
    };
    appsModel.findOne.mockReturnValue({ select: vi.fn().mockResolvedValue(entry) });

    const result = await service.reorderPhotos('65a63cfdc48687aa35b8a97e', [
      '65a63cfdc48687aa35b8a980',
      '65a63cfdc48687aa35b8a980',
    ]);

    expect(result).toBeNull();
    expect(entry.save).not.toHaveBeenCalled();
  });

  it('stores selected home screen photos with the requested expiration', async () => {
    const photoIds = ['65a63cfdc48687aa35b8a980', '65a63cfdc48687aa35b8a981'];
    appsModel.findOne.mockReturnValue({
      select: vi.fn().mockResolvedValue({
        organization: '65a63cfdc48687aa35b8a97f',
        photos: photoIds.map((_id) => ({ _id })),
      }),
    });
    appsModel.findOneAndUpdate.mockResolvedValue({ homeScreen: {} });

    await service.setHomeScreenPhotoPresentation({
      patient: '65a63cfdc48687aa35b8a97e',
      photoIds,
      textIds: [],
      durationHours: 2,
    });

    const update = appsModel.findOneAndUpdate.mock.calls[0][1] as any;
    const presentation = update.$set['homeScreen.photoPresentation'];
    expect(appsModel.findOneAndUpdate).toHaveBeenCalledWith(
      { patient: '65a63cfdc48687aa35b8a97e' },
      expect.any(Object),
      { new: true }
    );
    expect(presentation.photoIds).toEqual(photoIds);
    expect(presentation.textIds).toEqual([]);
    expect(presentation.startedAt).toBeInstanceOf(Date);
    expect(presentation.expiresAt).toBeInstanceOf(Date);
    expect(presentation.expiresAt.getTime() - presentation.startedAt.getTime()).toBe(2 * 60 * 60 * 1000);
  });

  it('does not start a presentation for photos that are no longer available', async () => {
    appsModel.findOne.mockReturnValue({
      select: vi.fn().mockResolvedValue({
        organization: '65a63cfdc48687aa35b8a97f',
        photos: [{ _id: '65a63cfdc48687aa35b8a980' }],
      }),
    });

    await expect(
      service.setHomeScreenPhotoPresentation({
        patient: '65a63cfdc48687aa35b8a97e',
        photoIds: ['65a63cfdc48687aa35b8a981'],
        textIds: [],
        durationHours: 1,
      })
    ).resolves.toBeNull();
    expect(appsModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('normalizes calendar entries for API and device settings snapshots', () => {
    const id = '550e8400-e29b-41d4-a716-446655440000';
    const entries = service.configuredCalendarEntries([
      {
        id: id.toUpperCase(),
        title: ' Physiotherapie ',
        startAt: new Date('2026-08-18T08:00:00.000Z'),
        endAt: new Date('2026-08-18T09:00:00.000Z'),
        location: ' Therapiezentrum ',
        notes: '   ',
        color: '#57a5ff',
        reminderMinutesBefore: 30,
      },
      {
        id,
        title: 'Doppelter Termin',
        startAt: '2026-08-19T08:00:00.000Z',
        reminderMinutesBefore: 15,
      },
      {
        id: 'not-a-calendar-uuid',
        title: 'Ungültige ID',
        startAt: '2026-08-19T08:00:00.000Z',
      },
      {
        id: 'db278bae-53e3-43c1-81b7-b7a217f06c0e',
        title: '',
        startAt: 'not-a-date',
      },
    ]);

    expect(entries).toEqual([
      {
        id,
        title: 'Physiotherapie',
        startAt: '2026-08-18T08:00:00.000Z',
        endAt: '2026-08-18T09:00:00.000Z',
        location: 'Therapiezentrum',
        color: '#57a5ff',
        reminderMinutesBefore: 30,
      },
    ]);
  });

  it('marks a moved visit, preserves the change through edits and clears it on a new visitor', async () => {
    const visit = {
      id: '550e8400-e29b-41d4-a716-446655440000',
      title: 'Besuch',
      startAt: '2026-08-18T08:00:00.000Z',
      reminderMinutesBefore: null,
      visitContactId: '65a63cfdc48687aa35b8a97e',
    };
    const moved = { ...visit, startAt: '2026-08-18T14:00:00.000Z' };
    const marked = { ...moved, visitRescheduled: true };
    const save = async (before: typeof visit | null, after: typeof visit) => {
      appsModel.findOne.mockReturnValueOnce({
        select: vi.fn().mockResolvedValue(before && { calendar: { entries: [before] } }),
      });
      await service.upsertByPatient({ patient: 'patient', organization: 'organization', calendar: { entries: [after] } });
      expect(appsModel.findOne).toHaveBeenLastCalledWith({ patient: 'patient', organization: 'organization' });
      return appsModel.findOneAndUpdate.mock.lastCall?.[1].$set['calendar.entries'][0];
    };
    expect(await save(null, marked)).toEqual(moved);
    expect(await save(visit, moved)).toEqual(marked);
    expect(await save(marked, moved)).toEqual(marked);
    expect(await save(marked, { ...moved, visitContactId: '65a63cfdc48687aa35b8a97d' }))
      .not.toHaveProperty('visitRescheduled');
  });

  it('stores a complete bounded calendar snapshot for the patient', async () => {
    const entries: service.CalendarEntrySettings[] = [
      {
        id: '550e8400-e29b-41d4-a716-446655440000',
        title: 'Arzttermin',
        startAt: '2026-08-20T10:00:00.000Z',
        reminderMinutesBefore: null,
      },
    ];
    appsModel.findOneAndUpdate.mockResolvedValue({ calendar: { entries } });

    await service.upsertByPatient({
      patient: '65a63cfdc48687aa35b8a97e',
      organization: '65a63cfdc48687aa35b8a97f',
      calendar: { entries },
    });

    expect(appsModel.findOneAndUpdate).toHaveBeenCalledWith(
      { patient: '65a63cfdc48687aa35b8a97e' },
      {
        $set: {
          organization: '65a63cfdc48687aa35b8a97f',
          'calendar.entries': entries,
        },
      },
      {
        new: true,
        upsert: true,
        setDefaultsOnInsert: true,
        runValidators: true,
      }
    );
  });

  it('updates home screen text settings without clearing an active photo presentation', async () => {
    appsModel.findOneAndUpdate.mockResolvedValue({ homeScreen: {} });

    await service.upsertByPatient({
      patient: '65a63cfdc48687aa35b8a97e',
      organization: '65a63cfdc48687aa35b8a97f',
      homeScreen: {
        showWeather: false,
        showNextCalendarEntry: true,
        announcement: { title: 'Besuch', body: 'Um 15 Uhr' },
        photoPresentation: null,
      },
    });

    expect(appsModel.findOneAndUpdate).toHaveBeenCalledWith(
      { patient: '65a63cfdc48687aa35b8a97e' },
      {
        $set: {
          organization: '65a63cfdc48687aa35b8a97f',
          'homeScreen.showWeather': false,
          'homeScreen.showNextCalendarEntry': true,
          'homeScreen.announcement': { title: 'Besuch', body: 'Um 15 Uhr' },
        },
      },
      {
        new: true,
        upsert: true,
        setDefaultsOnInsert: true,
        runValidators: true,
      }
    );
  });
});


describe('photo description updates', () => {
  beforeEach(() => vi.clearAllMocks());
  it('updates only the matching patient media description, including clearing it', async () => {
    const select = vi.fn().mockResolvedValue({ photos: [] });
    appsModel.findOneAndUpdate.mockReturnValue({ select });
    for (const description of ['Im Garten', '']) {
      await service.updatePhotoDescription('patient-1', 'photo-1', description);
      expect(appsModel.findOneAndUpdate).toHaveBeenLastCalledWith(
        { patient: 'patient-1', 'photos._id': 'photo-1' },
        { $set: { 'photos.$.description': description } },
        { new: true, runValidators: true }
      );
    }
    expect(select).toHaveBeenCalledWith('-photos.data');
    expect(photoMediaStorage.storePhotoMedia).not.toHaveBeenCalled();
  });
});

it('persists patient analysis selections without overwriting unrelated settings', async () => {
  appsModel.findOneAndUpdate.mockResolvedValue({});
  const analysisModels = { deviceVideo: 'gpt-6-astra', packages: 'default', companionVideo: 'gpt-4o', documents: 'default' } as const;
  await service.upsertByPatient({ patient: 'patient', organization: 'organization', analysisModels });
  expect(appsModel.findOneAndUpdate.mock.lastCall?.[0]).toMatchObject({ patient: 'patient' });
  expect(appsModel.findOneAndUpdate.mock.lastCall?.[1].$set).toEqual({ organization: 'organization', analysisModels });
  await service.upsertByPatient({ patient: 'patient', organization: 'organization', weather: { location: 'Berlin' } });
  expect(appsModel.findOneAndUpdate.mock.lastCall?.[1].$set).not.toHaveProperty('analysisModels');
});

describe('default call contacts', () => {
  beforeEach(() => vi.clearAllMocks());

  it('includes existing companion contacts of the patient organization without other patients', async () => {
    appsModel.findOne.mockReturnValue({ select: vi.fn().mockResolvedValue(null) });
    usersService.getById.mockResolvedValue({ organization: 'org' });
    usersService.getUsersByOrganization.mockResolvedValue([
      { _id: 'patient', name: 'Patient' },
      { _id: 'other-patient', category: 'patient', name: 'Other' },
      { _id: 'anna', meta: { firstName: 'Anna', lastName: 'Muster' } },
      { _id: 'max', name: 'Max' },
    ]);
    appsModel.findOneAndUpdate.mockImplementation((_filter, update) => ({
      select: vi.fn().mockResolvedValue({ call: { contacts: update.$set?.['call.contacts'] } }),
    }));
    const result = await service.getByPatient('patient');
    expect(usersService.getUsersByOrganization).toHaveBeenCalledWith('org');
    expect(result.call.contacts).toEqual([
      { kind: 'memo', user: 'anna', name: 'Anna Muster' },
      { kind: 'memo', user: 'max', name: 'Max' },
    ]);
  });

  it.each([
    { contactsConfigured: true, contacts: [] },
    { contacts: [{ kind: 'memo', user: 'chosen', name: 'Chosen' }] },
  ])('preserves a saved selection %j', async (call) => {
    const entry = { call };
    appsModel.findOne.mockReturnValue({ select: vi.fn().mockResolvedValue(entry) });
    expect(await service.getByPatient('patient')).toBe(entry);
    expect(usersService.getUsersByOrganization).not.toHaveBeenCalled();
  });

  it('marks an explicitly cleared list as configured', async () => {
    appsModel.findOneAndUpdate.mockResolvedValue({});
    await service.upsertByPatient({ patient: 'patient', organization: 'org', call: { contacts: [], allowUnknownIncoming: false } });
    expect(appsModel.findOneAndUpdate.mock.lastCall?.[1].$set).toMatchObject({
      'call.contacts': [], 'call.contactsConfigured': true,
    });
  });
});
