import request from 'supertest';
import { afterEach, beforeEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Express } from 'express';

const auth = vi.fn();
vi.mock('../../src/devices/devicePairing.service.js', () => ({ getDeviceByApiKey: auth }));
vi.mock('@sentry/node', () => ({ init: vi.fn() }));
vi.mock('@sentry/profiling-node', () => ({ nodeProfilingIntegration: vi.fn() }));

describe('calendar delivery', () => {
  let app: Express;
  const device = { id: '65a63cfdc48687aa35b8a981', patient: '65a63cfdc48687aa35b8a980', organization: '65a63cfdc48687aa35b8a97f' };
  const entry = {
    id: '9ba7b77e-9825-4cf3-84fc-73bf82f590eb',
    startAt: new Date().toISOString(), reminderMinutesBefore: 5,
  };
  const receipt = { ...entry, acknowledgedAt: entry.startAt };
  const post = () => request(app).post('/v1/devices/calendar-receipts');
  const submit = (body: object) => post().set('X-Device-Key', 'avmk_' + 'e'.repeat(64)).send(body);
  beforeAll(async () => {
    app = (await import('../../src/app.js')).default;
  });
  beforeEach(() => {
    auth.mockResolvedValue({ device, deviceSettings: { calendar: { entries: [entry] } } });
  });
  afterEach(() => vi.restoreAllMocks());

  it('requires a valid device and the matching patient assignment', async () => {
    const body = { patientId: device.patient, receipts: [receipt] };
    await post().send(body).expect(401);
    await submit({ ...body, patientId: device.id }).expect(403);
    await submit({ ...body, receipts: [{ ...receipt, title: 'unexpected' }] }).expect(400);
  });

  it('uses the same insert-only record for retries and discards stale versions', async () => {
    const { CalendarReceipt } = await import('../../src/apps/calendarReceipts.js');
    const write = vi.spyOn(CalendarReceipt, 'bulkWrite').mockResolvedValue({} as never);
    const body = { patientId: device.patient, receipts: [receipt, { ...receipt, reminderMinutesBefore: 15 }] };
    await submit(body).expect(204);
    await submit(body).expect(204);
    const [first, retry] = write.mock.calls.map(([ops]) => ops);
    expect(first).toHaveLength(2);
    expect(retry[1]).toMatchObject({ updateOne: {
      filter: { _id: [device.organization, device.patient, device.id, entry.id, entry.startAt, 5].join(':') },
      update: { $setOnInsert: { eventId: entry.id, acknowledgedAt: new Date(entry.startAt) } },
      upsert: true,
    } });
  });
});
