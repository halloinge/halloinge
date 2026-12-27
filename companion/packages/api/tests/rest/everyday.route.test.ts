import request from 'supertest';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Express } from 'express';

const auth = vi.fn();
vi.mock('../../src/devices/devicePairing.service.js', () => ({ getDeviceByApiKey: auth }));
vi.mock('@sentry/node', () => ({ init: vi.fn() }));
vi.mock('@sentry/profiling-node', () => ({ nodeProfilingIntegration: vi.fn() }));

describe('everyday device endpoints', () => {
  let app: Express;
  const device = { patient: '65a63cfdc48687aa35b8a980', organization: '65a63cfdc48687aa35b8a97f' };
  const key = 'avmk_' + 'e'.repeat(64);

  beforeAll(async () => {
    app = (await import('../../src/app.js')).default;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it('rejects unknown modules, missing credentials and missing assignments', async () => {
    await request(app).get('/v1/devices/everyday/other').expect(400);
    await request(app).get('/v1/devices/everyday/meal-plan').expect(401);
    auth.mockResolvedValue({ device: { ...device, patient: null } });
    await request(app).get('/v1/devices/everyday/instructions').set('X-Device-Key', key).expect(403);
  });

  it('merges overlapping schedules chronologically after midnight', async () => {
    const Apps = (await import('../../src/apps/apps.model.js')).default;
    auth.mockResolvedValue({ device });
    vi.spyOn(Apps.collection, 'findOne').mockResolvedValue({ everyday: { channels: ['mdr'] } });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-03-05T00:15:00+01:00'));
    const show = (title: string, beginNet: string) => ({ title, beginNet, duration: 3600, channel: { name: 'MDR' } });
    const overlap = show('Nachtfilm', '2026-03-05T00:30:00+01:00');
    const schedule = (...items: (typeof overlap)[]) => Response.json({ channels: [{ id: 'mdr', timeSlots: [items] }] });
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(schedule(overlap, show('Frühprogramm', '2026-03-05T06:00:00+01:00')))
      .mockResolvedValueOnce(schedule(show('Läuft noch', '2026-03-04T23:30:00+01:00'), overlap));
    const response = await request(app).get('/v1/devices/everyday/tv-guide').set('X-Device-Key', key).expect(200);
    expect(response.body.shows.map((item: { title: string }) => item.title)).toEqual([
      'Läuft noch',
      'Nachtfilm',
      'Frühprogramm',
    ]);
  });

  it('reads only the assigned facility and keeps the feed address out of responses', async () => {
    const Apps = (await import('../../src/apps/apps.model.js')).default;
    const calendar = await import('../../src/apps/publicCalendar.service.js');
    const { prepareEveryday } = await import('../../src/apps/everyday.service.js');
    const { settingsForCompanion } = await import('../../src/apps/everyday.js');
    vi.stubEnv('PUBLIC_CALENDAR_ENCRYPTION_KEY', 'x'.repeat(32));
    vi.spyOn(calendar, 'downloadPublicCalendar').mockResolvedValue(
      'BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:20990612T100000Z\nSUMMARY:Suppenteller\nLOCATION:Saal\nEND:VEVENT\nEND:VCALENDAR',
    );
    const url = 'https://example.org/menu.ics';
    const everyday = await prepareEveryday({ facility: { name: 'Haus am Park', url } }, device.patient);
    expect(JSON.stringify(everyday)).not.toContain(url);
    expect(settingsForCompanion(new Apps({ everyday }).everyday).facility).toEqual({ name: 'Haus am Park' });
    const query = vi.spyOn(Apps.collection, 'findOne').mockResolvedValue({ everyday });
    await Apps.findOne(device).lean();
    expect(query.mock.calls[0][1]?.projection).toMatchObject({
      'everyday.facility.urlCiphertext': 0,
      'everyday.facility.urlIv': 0,
      'everyday.facility.urlAuthTag': 0,
    });
    auth.mockResolvedValue({ device });
    const response = await request(app).get('/v1/devices/everyday/meal-plan').set('X-Device-Key', key).expect(200);
    const [filter, options] = query.mock.calls[1];
    expect(String(filter.patient)).toBe(device.patient);
    expect(String(filter.organization)).toBe(device.organization);
    expect(options?.projection).toMatchObject({
      'everyday.facility.name': 1,
      'everyday.facility.urlCiphertext': 1,
      'everyday.facility.urlIv': 1,
      'everyday.facility.urlAuthTag': 1,
    });
    expect(response.body).toEqual({
      facility: 'Haus am Park',
      meals: [
        { title: 'Suppenteller', time: Date.parse('2099-06-12T10:00:00Z'), date: '2099-06-12', location: 'Saal' },
      ],
    });
    expect(calendar.downloadPublicCalendar).toHaveBeenLastCalledWith(url);
  });
});
