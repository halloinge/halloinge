import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Express } from 'express';

const pairingService = {
  startPairing: vi.fn(),
  claimPairing: vi.fn(),
  exchangePairing: vi.fn(),
  getDeviceByApiKey: vi.fn(),
  revokeDeviceCredential: vi.fn(),
};

vi.mock('../../src/devices/devicePairing.service.js', () => pairingService);
vi.mock('@sentry/node', () => ({ init: vi.fn() }));
vi.mock('@sentry/profiling-node', () => ({ nodeProfilingIntegration: vi.fn(() => ({})) }));

describe('device pairing routes', () => {
  let app: Express;

  beforeAll(async () => {
    app = (await import('../../src/app.js')).default;
  });

  it('starts pairing under the existing devices namespace', async () => {
    pairingService.startPairing.mockResolvedValue({
      pairingId: 'a'.repeat(32),
      pairingSecret: 'b'.repeat(64),
      expiresAt: new Date('2026-07-12T12:10:00.000Z'),
    });

    const response = await request(app)
      .post('/v1/devices/pair')
      .send({ deviceId: 'avatarmediki-test', name: 'Wohnzimmer' })
      .expect(201);

    expect(response.body).toMatchObject({
      pairingId: 'a'.repeat(32),
      pairingSecret: 'b'.repeat(64),
    });
  });

  it('requires caretaker authentication to reconnect an existing device', async () => {
    await request(app)
      .post('/v1/devices/65a63cfdc48687aa35b8a97e/reconnect')
      .send({ pairingId: 'a'.repeat(32), pairingSecret: 'b'.repeat(64) })
      .expect(401);
    expect(pairingService.claimPairing).not.toHaveBeenCalled();
  });

  it('returns pending while the caretaker has not claimed the pairing', async () => {
    pairingService.exchangePairing.mockResolvedValue({ status: 'pending' });

    await request(app)
      .post(`/v1/devices/pair/${'a'.repeat(32)}/exchange`)
      .send({ pairingSecret: 'b'.repeat(64) })
      .expect(202, { status: 'pending' });
  });

  it('authenticates /devices/me with a device key', async () => {
    pairingService.getDeviceByApiKey.mockResolvedValue({
      credential: { id: 'credential-id' },
      device: {
        id: '65a63cfdc48687aa35b8a97e',
        deviceId: 'avatarmediki-test',
        kind: 'avatarmediki',
        name: 'Wohnzimmer',
        organization: '65a63cfdc48687aa35b8a97f',
        patient: null,
      },
      deviceSettings: {
        mainMenu: {
          items: [
            { appId: 'weather', enabled: true },
            { appId: 'assistant', enabled: false },
          ],
        },
        dailyRoutines: {
          entries: [
            {
              id: '550e8400-e29b-41d4-a716-446655440000',
              kind: 'check_in',
              title: 'Morgen-Check-in',
              prompt: 'Wie geht es Ihnen heute?',
              time: '09:00',
              daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
              enabled: true,
              responseOptions: [{ id: 'good', label: 'Gut' }],
              snoozeMinutes: 15,
            },
          ],
        },
        calendar: { entries: [] },
        clock: { timeZone: 'Europe/Berlin' },
        weather: { location: 'Dresden' },
        radio: { stationIds: ['deutschlandfunk', 'deutschlandfunk-kultur', 'wdr-2'] },
        spotify: { playlists: [] },
        youtube: { playlists: [] },
        call: { twilioConfigured: false, contacts: [] },
      },
    });

    const response = await request(app)
      .get('/v1/devices/me')
      .set('X-Device-Key', `avmk_${'c'.repeat(64)}`)
      .expect(200);

    expect(response.body).toEqual({
      id: '65a63cfdc48687aa35b8a97e',
      deviceId: 'avatarmediki-test',
      kind: 'avatarmediki',
      name: 'Wohnzimmer',
      organization: '65a63cfdc48687aa35b8a97f',
      patient: null,
      settings: {
        mainMenu: {
          items: [
            { appId: 'weather', enabled: true },
            { appId: 'assistant', enabled: false },
          ],
        },
        dailyRoutines: {
          entries: [
            {
              id: '550e8400-e29b-41d4-a716-446655440000',
              kind: 'check_in',
              title: 'Morgen-Check-in',
              prompt: 'Wie geht es Ihnen heute?',
              time: '09:00',
              daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
              enabled: true,
              responseOptions: [{ id: 'good', label: 'Gut' }],
              snoozeMinutes: 15,
            },
          ],
        },
        calendar: { entries: [] },
        clock: { timeZone: 'Europe/Berlin' },
        weather: { location: 'Dresden' },
        radio: { stationIds: ['deutschlandfunk', 'deutschlandfunk-kultur', 'wdr-2'] },
        spotify: { playlists: [] },
        youtube: { playlists: [] },
        call: { twilioConfigured: false, contacts: [] },
      },
    });
  });

  it('rejects malformed device credentials before database access', async () => {
    await request(app).get('/v1/devices/me').set('X-Device-Key', 'short').expect(401);
    expect(pairingService.getDeviceByApiKey).not.toHaveBeenCalledWith('short');
  });

  it('validates daily-routine responses before invoking persistence', async () => {
    pairingService.getDeviceByApiKey.mockResolvedValue({
      credential: { id: 'credential-id' },
      device: {
        id: '65a63cfdc48687aa35b8a97e',
        organization: '65a63cfdc48687aa35b8a97f',
        patient: '65a63cfdc48687aa35b8a980',
      },
      deviceSettings: { weather: { location: null } },
    });

    await request(app)
      .post('/v1/devices/daily-routine-responses')
      .set('X-Device-Key', `avmk_${'c'.repeat(64)}`)
      .send({ routineId: 'not-a-routine' })
      .expect(400);
  });
});
