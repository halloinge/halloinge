import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/apps/programme.js', () => ({ withProgramme: async (entries: unknown[]) => entries }));
const { pairingModel, credentialModel, devicesService, appsService } = vi.hoisted(() => ({
  pairingModel: {
    create: vi.fn(),
    findOne: vi.fn(),
    findOneAndUpdate: vi.fn(),
    updateOne: vi.fn(),
  },
  credentialModel: {
    exists: vi.fn(),
    findOne: vi.fn(),
    findOneAndUpdate: vi.fn(),
    updateOne: vi.fn(),
  },
  devicesService: {
    createDevice: vi.fn(),
    deleteById: vi.fn(),
    getById: vi.fn(),
    getDeviceByDeviceId: vi.fn(),
  },
  appsService: {
    getByPatient: vi.fn(),
    configuredDailyRoutines: vi.fn((entries: any[] = []) => entries),
    configuredProviders: vi.fn((entries: any[] = []) => entries),
    configuredCalendarEntries: vi.fn((entries: any[] = []) =>
      entries.map((entry) => ({
        id: String(entry.id),
        title: String(entry.title).trim(),
        startAt: new Date(entry.startAt).toISOString(),
        ...(entry.endAt ? { endAt: new Date(entry.endAt).toISOString() } : {}),
        ...(entry.location ? { location: String(entry.location).trim() } : {}),
        ...(entry.notes ? { notes: String(entry.notes).trim() } : {}),
        ...(entry.color ? { color: String(entry.color) } : {}),
        reminderMinutesBefore: typeof entry.reminderMinutesBefore === 'number' ? entry.reminderMinutesBefore : null,
      }))
    ),
    mergedCalendarEntries: vi.fn((entry: any) =>
      (entry?.calendar?.entries || []).map((calendarEntry: any) => ({
        id: String(calendarEntry.id),
        title: String(calendarEntry.title).trim(),
        startAt: new Date(calendarEntry.startAt).toISOString(),
        ...(calendarEntry.location ? { location: String(calendarEntry.location).trim() } : {}),
        reminderMinutesBefore:
          typeof calendarEntry.reminderMinutesBefore === 'number' ? calendarEntry.reminderMinutesBefore : null,
      }))
    ),
  },
}));

vi.mock('../../src/devices/devicePairing.model.js', () => ({ default: pairingModel }));
vi.mock('../../src/devices/deviceCredential.model.js', () => ({ default: credentialModel }));
vi.mock('../../src/apps/apps.service.js', () => appsService);
vi.mock('../../src/apps/publicCalendar.service.js', () => ({
  refreshPublicFeedIfStale: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@internetderdinge/api', () => ({
  ApiError: class ApiError extends Error {
    statusCode: number;
    constructor(statusCode: number, message: string) {
      super(message);
      this.statusCode = statusCode;
    }
  },
  devicesService,
}));

import * as service from '../../src/devices/devicePairing.service.js';

describe('device pairing service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pairingModel.updateOne.mockResolvedValue({});
    credentialModel.findOneAndUpdate.mockResolvedValue({});
    credentialModel.findOne.mockResolvedValue(null);
    credentialModel.exists.mockResolvedValue(false);
    devicesService.deleteById.mockResolvedValue({});
    devicesService.createDevice.mockResolvedValue({
      id: '65a63cfdc48687aa35b8a97e',
      deviceId: 'avatarmediki-test',
      kind: 'avatarmediki',
      name: 'Wohnzimmer',
      organization: '65a63cfdc48687aa35b8a97f',
      patient: null,
    });
  });

  it('stores only a hash when starting a pairing', async () => {
    pairingModel.create.mockResolvedValue({});

    const result = await service.startPairing({ deviceId: 'avatarmediki-test', name: 'Wohnzimmer' });

    expect(result.pairingSecret).toMatch(/^[a-f0-9]{64}$/);
    expect(pairingModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        pairingId: result.pairingId,
        deviceHardwareId: 'avatarmediki-test',
        secretHash: expect.stringMatching(/^[a-f0-9]{64}$/),
      })
    );
    expect(pairingModel.create.mock.calls[0][0].secretHash).not.toBe(result.pairingSecret);
  });

  it('creates an unassigned local AvatarMediKi when a caretaker claims a pairing', async () => {
    const pairing = {
      id: 'pair-document-id',
      deviceHardwareId: 'avatarmediki-test',
      name: 'Wohnzimmer',
      save: vi.fn().mockResolvedValue(undefined),
    };
    pairingModel.findOneAndUpdate.mockResolvedValue(pairing);
    devicesService.getDeviceByDeviceId.mockResolvedValue(null);
    const result = await service.claimPairing({
      pairingId: 'a'.repeat(32),
      pairingSecret: 'b'.repeat(64),
      organization: '65a63cfdc48687aa35b8a97f',
      claimedBy: 'auth0|caretaker',
    });

    expect(devicesService.createDevice).toHaveBeenCalledTimes(1);
    expect(devicesService.createDevice).toHaveBeenCalledWith(
      expect.objectContaining({
        deviceId: 'avatarmediki-test',
        kind: 'avatarmediki',
        patient: null,
        organization: '65a63cfdc48687aa35b8a97f',
      })
    );
    expect(result).toMatchObject({ status: 'claimed', device: { patient: null } });
  });

  it('returns pending without issuing a key before caretaker approval', async () => {
    pairingModel.findOne.mockResolvedValue({ status: 'pending' });
    await expect(service.exchangePairing({ pairingId: 'a'.repeat(32), pairingSecret: 'b'.repeat(64) })).resolves.toEqual({
      status: 'pending',
    });
    expect(credentialModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('issues one hashed device credential after approval', async () => {
    const pairing = { id: 'pair-document-id', status: 'claimed', device: '65a63cfdc48687aa35b8a97e' };
    pairingModel.findOne.mockResolvedValue(pairing);
    pairingModel.findOneAndUpdate.mockResolvedValue({ ...pairing, status: 'exchanged' });

    const result = await service.exchangePairing({
      pairingId: 'a'.repeat(32),
      pairingSecret: 'b'.repeat(64),
    });

    expect(result.status).toBe('paired');
    if (result.status !== 'paired') throw new Error('Expected paired result');
    expect(result.deviceApiKey).toMatch(/^avmk_[a-f0-9]{64}$/);
    expect(credentialModel.findOneAndUpdate).toHaveBeenCalledWith(
      { device: pairing.device },
      expect.objectContaining({
        $set: expect.objectContaining({ keyHash: expect.stringMatching(/^[a-f0-9]{64}$/) }),
      }),
      expect.objectContaining({ upsert: true })
    );
    expect(credentialModel.findOneAndUpdate.mock.calls[0][1].$set.keyHash).not.toBe(result.deviceApiKey);
  });

  it('keeps the assigned profile’s menu order, hidden tiles and icons on a replacement tablet', async () => {
    const profile = { patient: '65a63cfdc48687aa35b8a980', organization: '65a63cfdc48687aa35b8a97f' };
    const items = [{ appId: 'radio', enabled: true }, { appId: 'weather', enabled: false }, { appId: 'calendar', enabled: true }];
    credentialModel.updateOne.mockResolvedValue({});
    appsService.getByPatient.mockResolvedValue({ organization: profile.organization, mainMenu: { items, iconStyle: 'familiar' } });
    for (const id of ['a', 'b']) {
      credentialModel.findOne.mockResolvedValue({ id, device: id });
      devicesService.getById.mockResolvedValue({ ...profile, id });
      const { deviceSettings } = await service.getDeviceByApiKey('avmk_' + id.repeat(64));
      expect(appsService.getByPatient).toHaveBeenLastCalledWith(profile.patient);
      expect(deviceSettings.mainMenu.items.slice(0, items.length)).toEqual(items);
      expect(deviceSettings.mainMenu.iconStyle).toBe('familiar');
    }
  });

  it.each([undefined, 'formal', 'informal'])('returns the assigned patient settings and address preference (%s)', async (addressMode) => {
    credentialModel.findOne.mockResolvedValue({ id: 'credential-id' });
    credentialModel.updateOne.mockResolvedValue({});
    devicesService.getById.mockResolvedValue({
      id: '65a63cfdc48687aa35b8a97e',
      organization: '65a63cfdc48687aa35b8a97f',
      patient: '65a63cfdc48687aa35b8a980',
    });
    appsService.getByPatient.mockResolvedValue({
      organization: '65a63cfdc48687aa35b8a97f',
      mainMenu: {
        iconStyle: 'familiar',
        items: [
          { appId: 'weather', enabled: true },
          { appId: 'assistant', enabled: false },
        ],
      },
      deviceUi: { addressMode },
      weather: { location: ' Dresden ' },
      officialWarnings: {
        enabled: true,
        districtKey: '14612',
        locationName: 'Dresden',
        minimumSeverity: 'Moderate',
      },
      analysisModels: { deviceVideo: 'gpt-6-astra', packages: 'gpt-5.4', documents: 'gpt-6-astra' },
      clock: { timeZone: 'Europe/Berlin' },
      voiceAssistant: {
        voice: 'cedar',
        showButton: true,
        realtimeModel: 'gpt-realtime-2.1-mini',
        transcriptionModel: 'gpt-live-transcribe',
        transcriptionHints: 'Gudrun, Ramipril',
      },
      movementCoach: {
        backgroundBeatEnabled: false,
        successSoundEnabled: true,
        speechEnabled: true,
        speechModel: 'tts-1-hd',
        speechVoice: 'nova',
        speakingSpeed: 0.9,
      },
      dailyRoutines: {
        entries: [
          {
            id: '550e8400-e29b-41d4-a716-446655440000',
            kind: 'check_in',
            title: 'Morgen-Check-in',
            prompt: 'Wie geht es Ihnen heute?',
            time: '09:00',
            daysOfWeek: [1, 2, 3, 4, 5],
            enabled: true,
            responseOptions: [{ id: 'good', label: 'Gut' }],
            snoozeMinutes: 15,
          },
        ],
      },
      calendar: {
        entries: [
          {
            id: '550e8400-e29b-41d4-a716-446655440000',
            title: ' Arzttermin ',
            startAt: new Date('2026-08-20T10:00:00.000Z'),
            location: ' Praxis ',
            reminderMinutesBefore: 30,
          },
        ],
      },
      photoGallery: {
        autoPlay: true, slideDurationSeconds: 30,
        quietHours: { weekdays: null, weekend: { start: '22:30', end: '08:00' }, showClock: true },
      },
      radio: { stationIds: ['wdr-2'] },
      spotify: {
        playlists: [{ playlistId: '37i9dQZF1DXcBWIGoYBM5M', name: 'Gute Musik' }],
      },
      youtube: {
        playlists: [{ playlistId: 'PLrAXtmRdnEQy6nuLMHjMZOz59Oq8Pzfy7', name: 'Alte Schlager' }],
      },
    });

    await expect(service.getDeviceByApiKey(`avmk_${'c'.repeat(64)}`)).resolves.toMatchObject({
      deviceSettings: {
        mainMenu: {
          iconStyle: 'familiar',
          items: expect.arrayContaining([
            { appId: 'weather', enabled: true },
            { appId: 'assistant', enabled: false },
          ]),
        },
        photoGallery: {
          autoPlay: true, slideDurationSeconds: 30,
          quietHours: { weekdays: null, weekend: { start: '22:30', end: '08:00' }, showClock: true },
        },
        deviceUi: expect.objectContaining({ addressMode: addressMode || 'formal' }),
        weather: { location: 'Dresden' },
        officialWarnings: {
          enabled: true,
          districtKey: '14612',
          locationName: 'Dresden',
          minimumSeverity: 'Moderate',
        },
        analysisModels: { deviceVideo: 'gpt-6-astra', packages: 'gpt-5.4', documents: 'gpt-6-astra', companionVideo: 'default' },
        clock: { timeZone: 'Europe/Berlin' },
        voiceAssistant: {
          voice: 'cedar',
          showButton: true,
          realtimeModel: 'gpt-realtime-2.1-mini',
          transcriptionModel: 'gpt-live-transcribe',
          transcriptionHints: 'Gudrun, Ramipril',
        },
        movementCoach: {
          backgroundBeatEnabled: false,
          successSoundEnabled: true,
          speechEnabled: true,
          speechModel: 'tts-1-hd',
          speechVoice: 'nova',
          speakingSpeed: 0.9,
        },
        dailyRoutines: {
          entries: [
            expect.objectContaining({
              id: '550e8400-e29b-41d4-a716-446655440000',
              prompt: 'Wie geht es Ihnen heute?',
            }),
          ],
        },
        calendar: {
          entries: [
            {
              id: '550e8400-e29b-41d4-a716-446655440000',
              title: 'Arzttermin',
              startAt: '2026-08-20T10:00:00.000Z',
              location: 'Praxis',
              reminderMinutesBefore: 30,
            },
          ],
        },
        radio: { stationIds: ['wdr-2'] },
        spotify: {
          playlists: [{ playlistId: '37i9dQZF1DXcBWIGoYBM5M', name: 'Gute Musik' }],
        },
        youtube: {
          playlists: [{ playlistId: 'PLrAXtmRdnEQy6nuLMHjMZOz59Oq8Pzfy7', name: 'Alte Schlager' }],
        },
      },
    });
    expect(credentialModel.updateOne).toHaveBeenCalledWith(
      { _id: 'credential-id' },
      { $set: { lastUsedAt: expect.any(Date) } }
    );
  });

  it('returns an empty calendar for a device without an assigned patient', async () => {
    credentialModel.findOne.mockResolvedValue({ id: 'credential-id' });
    credentialModel.updateOne.mockResolvedValue({});
    devicesService.getById.mockResolvedValue({
      id: '65a63cfdc48687aa35b8a97e',
      organization: '65a63cfdc48687aa35b8a97f',
      patient: null,
    });

    await expect(service.getDeviceByApiKey(`avmk_${'c'.repeat(64)}`)).resolves.toMatchObject({
      deviceSettings: {
        calendar: { entries: [] },
      },
    });
    expect(appsService.getByPatient).not.toHaveBeenCalled();
  });

  it('returns the last time a device credential was used', async () => {
    const lastUsedAt = new Date('2026-07-22T12:34:56.000Z');
    credentialModel.findOne.mockResolvedValue({ lastUsedAt });

    await expect(service.getDeviceLastSeenAt('65a63cfdc48687aa35b8a97e')).resolves.toEqual(lastUsedAt);
    expect(credentialModel.findOne).toHaveBeenCalledWith({ device: '65a63cfdc48687aa35b8a97e' });
  });

  it('returns null when a device credential has never contacted the API', async () => {
    credentialModel.findOne.mockResolvedValue(null);

    await expect(service.getDeviceLastSeenAt('65a63cfdc48687aa35b8a97e')).resolves.toBeNull();
  });

  describe('reconnecting a retained device', () => {
    const deviceId = '65a63cfdc48687aa35b8a97e';
    const organization = '65a63cfdc48687aa35b8a97f';
    const keyHash = 'c'.repeat(64);
    const input = {
      pairingId: 'a'.repeat(32), pairingSecret: 'b'.repeat(64),
      organization, claimedBy: 'auth0|caretaker', reconnectDeviceId: deviceId,
    };
    let pairing: any;
    let device: any;

    beforeEach(() => {
      pairing = {
        id: 'pair-document-id', deviceHardwareId: 'new-browser-profile',
        save: vi.fn().mockResolvedValue(undefined),
      };
      device = {
        id: deviceId, deviceId: 'original-hardware-id', kind: 'avatarmediki',
        organization, patient: '65a63cfdc48687aa35b8a980', meta: { name: 'Wohnzimmer' },
      };
      pairingModel.findOneAndUpdate.mockResolvedValue(pairing);
      devicesService.getById.mockResolvedValue(device);
      devicesService.getDeviceByDeviceId.mockResolvedValue(null);
      credentialModel.findOne.mockImplementation(async (query) => query.device ? {
        keyHash, lastUsedAt: new Date(Date.now() - 11 * 60_000),
      } : null);
    });

    it('keeps the device, patient, name and old key when a new QR code is approved', async () => {
      const result = await service.claimPairing(input);
      expect(result.device).toMatchObject({ id: deviceId, deviceId: 'original-hardware-id', patient: device.patient, name: 'Wohnzimmer' });
      expect(pairing.device).toBe(deviceId);
      expect(pairing.reconnectCredentialHash).toBe(keyHash);
      expect(pairing.save).toHaveBeenCalledTimes(1);
      expect(devicesService.createDevice).not.toHaveBeenCalled();
      expect(credentialModel.findOneAndUpdate).not.toHaveBeenCalled();
      expect(credentialModel.updateOne).not.toHaveBeenCalled();
    });

    it.each([0, 9 * 60_000, 10 * 60_000, -60_000, null])('rejects recent, future or unknown API contact (%s)', async (age) => {
      credentialModel.findOne.mockImplementation(async (query) => query.device ? {
        keyHash, lastUsedAt: age === null ? undefined : new Date(Date.now() - age),
      } : null);
      await expect(service.claimPairing(input)).rejects.toThrow('zehn Minuten');
      expect(pairing.save).not.toHaveBeenCalled();
      expect(credentialModel.findOneAndUpdate).not.toHaveBeenCalled();
      expect(pairingModel.updateOne).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ $set: { status: 'pending' } }));
    });

    it('rejects an expired or already claimed QR code without touching credentials', async () => {
      pairingModel.findOneAndUpdate.mockResolvedValue(null);
      await expect(service.claimPairing(input)).rejects.toThrow('invalid or expired');
      expect(credentialModel.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it.each(['different-organization', 'wrong-kind'])('rejects an unsuitable target (%s)', async (reason) => {
      if (reason === 'wrong-kind') device.kind = 'epaper';
      else device.organization = '65a63cfdc48687aa35b8a981';
      await expect(service.claimPairing(input)).rejects.toThrow('nicht gefunden');
      expect(credentialModel.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it.each(['original', 'reconnected'])('rejects QR codes already assigned to another device (%s)', async (source) => {
      if (source === 'original') devicesService.getDeviceByDeviceId.mockResolvedValue({ id: 'other' });
      else credentialModel.findOne.mockResolvedValue({ device: 'other' });
      await expect(service.claimPairing(input)).rejects.toThrow('anderen gekoppelten Gerät');
      expect(credentialModel.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('rotates the old key only on exchange, using its hash and stale contact as atomic preconditions', async () => {
      pairing = { ...pairing, status: 'claimed', device: deviceId, reconnectCredentialHash: keyHash };
      pairingModel.findOne.mockResolvedValue(pairing);
      const result = await service.exchangePairing(input);
      expect(result.status).toBe('paired');
      expect(credentialModel.findOneAndUpdate).toHaveBeenCalledWith({
        device: deviceId, keyHash, lastUsedAt: { $lt: expect.any(Date) },
      }, {
        $set: { keyHash: expect.stringMatching(/^[a-f0-9]{64}$/), hardwareDeviceId: 'new-browser-profile' },
        $unset: { revokedAt: 1, lastUsedAt: 1 },
      }, expect.objectContaining({ upsert: false }));
    });

    it('does not overwrite a newer key or a device that returned online before exchange', async () => {
      pairingModel.findOne.mockResolvedValue({ ...pairing, status: 'claimed', device: deviceId, reconnectCredentialHash: keyHash });
      credentialModel.findOneAndUpdate.mockResolvedValue(null);
      await expect(service.exchangePairing(input)).rejects.toThrow('Geräteverbindung hat sich geändert');
      expect(pairingModel.updateOne).toHaveBeenCalledWith(expect.anything(), {
        $set: { status: 'claimed' }, $unset: { exchangedAt: 1 },
      });
    });

    it('does not create a duplicate through normal pairing after the browser identity changed', async () => {
      credentialModel.findOne.mockResolvedValue({ device: deviceId });
      credentialModel.exists.mockResolvedValue(true);
      await expect(service.claimPairing({ ...input, reconnectDeviceId: undefined })).rejects.toThrow('active credential');
      expect(devicesService.createDevice).not.toHaveBeenCalled();
    });
  });
});
