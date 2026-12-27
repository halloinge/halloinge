import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const appsService = vi.hoisted(() => ({
  getAnaboxConnection: vi.fn(),
  saveAnaboxConnection: vi.fn(),
  deleteAnaboxConnection: vi.fn(),
}));

vi.mock('../../src/apps/apps.service.js', () => appsService);

import { connectAnabox, getMedicationPlan, getIntakeSchedule } from '../../src/apps/anabox.service.js';

const organizationId = '65a63cfdc48687aa35b8a97f';
const patientId = '65a63cfdc48687aa35b8a97e';
const deviceId = '6767d9f20ccade51599aaaa3';
const apiKey = 'a'.repeat(64);

const jsonResponse = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  });

describe('ANABOX connection service', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('ANABOX_MEMO_API_URL', 'https://api.memo.wirewire.de/v1/');
    vi.stubEnv('ANABOX_CONNECTION_ENCRYPTION_KEY', 'test-secret-that-is-longer-than-thirty-two-characters');
    appsService.getAnaboxConnection.mockReset();
    appsService.saveAnaboxConnection.mockReset();
    appsService.deleteAnaboxConnection.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('asks for an organization and user before encrypting the key and saving the mapping', async () => {
    const fetchMock = vi.fn(async (input: URL | RequestInfo) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/accounts/current')) {
        return jsonResponse({ email: 'caretaker@example.test' });
      }
      if (url.pathname.endsWith('/organizations')) {
        return jsonResponse([{ id: organizationId, name: 'Pflegedienst Muster' }]);
      }
      if (url.pathname.endsWith('/users')) {
        return jsonResponse({
          results: [
            {
              id: patientId,
              category: 'patient',
              meta: { firstName: 'Ada', lastName: 'Muster' },
            },
          ],
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    appsService.saveAnaboxConnection.mockImplementation(async ({ patient, organization, connection }) => ({
      patient,
      organization,
      anabox: connection,
    }));

    const discovery = await connectAnabox({
      patient: '65973c52227c5879de7fa281',
      organization: '65a197cdff47ac7e92b3d5e4',
      apiKey,
    });

    expect(discovery).toEqual({
      connected: false,
      organizations: [{ organizationId, organizationName: 'Pflegedienst Muster' }],
      users: [{ organizationId, userId: patientId, userName: 'Ada Muster' }],
    });
    expect(appsService.saveAnaboxConnection).not.toHaveBeenCalled();

    const result = await connectAnabox({
      patient: '65973c52227c5879de7fa281',
      organization: '65a197cdff47ac7e92b3d5e4',
      apiKey,
      externalOrganizationId: organizationId,
      externalUserId: patientId,
    });

    expect(result).toMatchObject({
      connected: true,
      organizationId,
      organizationName: 'Pflegedienst Muster',
      patientId,
      patientName: 'Ada Muster',
    });
    const stored = appsService.saveAnaboxConnection.mock.calls[0][0].connection;
    expect(stored).toMatchObject({
      externalOrganizationId: organizationId,
      externalOrganizationName: 'Pflegedienst Muster',
      externalPatientId: patientId,
      externalPatientName: 'Ada Muster',
    });
    expect(stored.apiKeyCiphertext).not.toContain(apiKey);
    expect(stored).not.toHaveProperty('apiKey');
    expect(fetchMock).toHaveBeenCalledTimes(6);
    for (const [, init] of fetchMock.mock.calls) {
      expect((init as RequestInit).headers).toMatchObject({ 'x-api-key': apiKey });
    }
  });

  it('returns a normalized read-only medication plan', async () => {
    const { encryptAnaboxApiKey } = await import('../../src/apps/anabox.crypto.js');
    appsService.getAnaboxConnection.mockResolvedValue({
      anabox: {
        externalOrganizationId: organizationId,
        externalOrganizationName: 'Pflegedienst Muster',
        externalPatientId: patientId,
        externalPatientName: 'Ada Muster',
        externalDeviceId: deviceId,
        externalDeviceName: 'ANABOX Küche',
        connectedAt: new Date('2026-07-18T10:00:00.000Z'),
        ...encryptAnaboxApiKey(apiKey),
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          results: [
            {
              id: 'calendar-1',
              amount: 1,
              unit: 'St',
              date: '2026-07-18T08:00:00.000Z',
              timeCategory: 'morning',
              bake: false,
              emptyStomach: true,
              instruction: 'Mit Wasser einnehmen',
              medicationData: {
                Kurzname: 'TESTMED 10 MG',
                manufacturer: { Firmenname: 'Test Pharma' },
              },
            },
            {
              id: 'baked-copy',
              bake: true,
              date: '2026-07-18T08:00:00.000Z',
            },
          ],
        }),
      ),
    );

    await expect(getMedicationPlan('65973c52227c5879de7fa281')).resolves.toMatchObject({
      connection: { connected: true, patientName: 'Ada Muster' },
      entries: [
        {
          id: 'calendar-1',
          name: 'TESTMED 10 MG',
          amount: 1,
          unit: 'St',
          timeCategory: 'morning',
          emptyStomach: true,
          manufacturer: 'Test Pharma',
        },
      ],
    });
  });
  it.each([
    ['Europe/Berlin', 'Europe/Berlin'],
    ['America/New_York', 'America/New_York'],
    [undefined, 'Europe/Berlin'],
    ['', 'Europe/Berlin'],
    ['invalid/timezone', 'Europe/Berlin'],
  ])('groups Memo entries and returns the patient timezone with fallback (%s)', async (timezone, expectedTimeZone) => {
    const { encryptAnaboxApiKey } = await import('../../src/apps/anabox.crypto.js');
    appsService.getAnaboxConnection.mockResolvedValue({ anabox: {
      externalPatientId: patientId, ...encryptAnaboxApiKey(apiKey),
    } });
    const fetchMock = vi.fn(async (input: URL | RequestInfo) => {
      const path = new URL(String(input)).pathname;
      if (path.endsWith('/devices')) return jsonResponse({ results: [{ id: deviceId, kind: 'anabox-smart' }] });
      if (path.includes('/devices/events/')) return jsonResponse({ message: [] });
      if (path.includes('/users/')) return jsonResponse({ timezone });
      return jsonResponse({ results: [
      { id: 'plan', bake: false, date: '2026-09-01T08:00:00.000Z', rrule: { freq: 'DAILY' }, name: 'Med A', intake: { time: '2026-09-01T08:02:00.000Z' } },
      { id: 'baked', originalId: 'plan', bake: true, date: '2026-09-05T08:00:00.000Z', name: 'Med A', intake: { time: '2026-09-05T08:03:00.000Z' } },
      { id: 'second', bake: true, date: '2026-09-05T08:00:00.000Z', name: 'Med B' },
      { id: 'later', bake: false, date: '2026-09-20T17:45:00.000Z', name: 'Med C', amount: 2, unit: 'St', instruction: 'Zum Essen', rrule: { freq: 'WEEKLY' } },
    ] }); });
    vi.stubGlobal('fetch', fetchMock);
    const schedule = await getIntakeSchedule('local-patient', new Date('2026-09-05T08:05:00.000Z'));
    expect(schedule.timeZone).toBe(expectedTimeZone);
    expect(schedule.medicationPlan?.map(entry => entry.name)).toEqual(['Med A', 'Med B', 'Med C']);
    expect(schedule.medicationPlan?.[2]).toMatchObject({ amount: 2, unit: 'St', instruction: 'Zum Essen', recurrence: { freq: 'WEEKLY' } });
    expect(schedule.medicationPlan?.[2]).not.toHaveProperty('id');
    const current = schedule.entries.find(e => e.scheduledAt === '2026-09-05T08:00:00.000Z');
    expect(current).toMatchObject({ names: ['Med A', 'Med B'], cupRemovedAt: '2026-09-05T08:03:00.000Z' });
    expect(current?.key).toMatch(/^[a-f0-9]{64}$/);
    expect(schedule.entries.find(e => e.scheduledAt === '2026-09-06T08:00:00.000Z')?.cupRemovedAt).toBeNull();
    expect(String(fetchMock.mock.calls[0][0])).toContain(`patient=${patientId}`);
  });

  it('does not invent an empty schedule on upstream failures', async () => {
    const { encryptAnaboxApiKey } = await import('../../src/apps/anabox.crypto.js');
    appsService.getAnaboxConnection.mockResolvedValue({ anabox: { externalPatientId: patientId, ...encryptAnaboxApiKey(apiKey) } });
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({}, 503)));
    await expect(getIntakeSchedule('local-patient')).rejects.toThrow(/HTTP 503/);
  });

  const invalidResponses = [
    'unavailable', 'wrong-device', 'malformed', 'null', 'failed', 'http-error', 'unauthorized', 'timeout', 'ambiguous',
  ];
  it.each([
    'physical', 'sensor', 'reinserted', 'reinserted-with-alarm', 'both', 'heartbeat', 'empty', 'manual',
    'calendar-confirmed', ...invalidResponses,
  ])('handles %s IoT responses', async (scenario) => {
    const { encryptAnaboxApiKey } = await import('../../src/apps/anabox.crypto.js');
    appsService.getAnaboxConnection.mockResolvedValue({ anabox: {
      externalPatientId: patientId, ...encryptAnaboxApiKey(apiKey),
    } });
    const fetchMock = vi.fn(async (input: URL | RequestInfo) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/calendars')) return jsonResponse({ results: [
        { id: 'dose', bake: true, date: '2026-09-12T05:30:00Z', timeCategory: 'morning', amount: 0,
          ...(scenario === 'manual' ? { intakeTime: '2026-09-12T05:30:00Z' } : {}),
          ...(scenario === 'calendar-confirmed' ? { intake: { time: '2026-09-12T05:30:07Z' } } : {}) },
      ] });
      if (url.pathname.endsWith('/devices')) return jsonResponse({ results:
        scenario === 'ambiguous' ? [{ id: deviceId, kind: 'anabox-smart' }, { id: 'other', kind: 'anabox-smart' }]
          : [{ id: deviceId, kind: 'anabox-smart' }],
      });
      if (url.pathname.includes('/users/')) return jsonResponse({ timezone: 'Europe/Berlin' });
      if (url.pathname.includes('/devices/events/')) {
        const filter = url.searchParams.get('TypeFilter');
        expect(url.pathname).toBe(`/v1/devices/events/${deviceId}`);
        expect(url.searchParams.get('DateStart')).toBe('2026-09-11T05:31:00.000Z');
        expect(url.searchParams.get('DateEnd')).toBe('2026-09-12T05:31:00.000Z');
        if (scenario === 'calendar-confirmed') return jsonResponse({ device: { _id: deviceId, kind: 'anabox-smart' } });
        if (scenario === 'unavailable') return jsonResponse({ device: {} });
        if (scenario === 'wrong-device') return jsonResponse({ device: { id: 'other', kind: 'anabox-smart' } });
        if (scenario === 'malformed') return jsonResponse({ device: { id: deviceId, kind: 'anabox-smart' }, message: null });
        if (scenario === 'null') return jsonResponse(null);
        if (scenario === 'failed') return jsonResponse({ success: false, message: [] });
        if (scenario === 'http-error') return jsonResponse({}, 503);
        if (scenario === 'unauthorized') return jsonResponse({}, 401);
        if (scenario === 'timeout') throw new DOMException('Request timed out', 'TimeoutError');
        const events = [
          ...(['physical', 'both', 'reinserted-with-alarm'].includes(scenario)
            ? [{ EventType: 'alarm', EventMessage: { off: 6 }, EventTimestamp: '2026-09-12T05:30:05Z' }] : []),
          ...(['sensor', 'reinserted', 'reinserted-with-alarm', 'both'].includes(scenario)
            ? [{ EventType: 'CaseTrigger', CaseStatus: scenario.startsWith('reinserted') ? 1 : 0,
              CaseNumber: 6, EventTimestamp: Date.parse('2026-09-12T05:30:03Z') }] : []),
          ...(scenario === 'heartbeat'
            ? [{ EventType: 'shadowdata', EventMessage: { bat: 3958 }, EventTimestamp: Date.parse('2026-09-12T05:00:00Z') }] : []),
        ];
        // Reproduce Memo's current response when one filtered event type has
        // no matches. The other source must still work on its own.
        if (filter) {
          const filtered = events.filter(event => event.EventType === filter);
          return jsonResponse(filtered.length ? { success: true, message: filtered } : null);
        }
        return jsonResponse({ success: true, message: events });
      }
      throw new Error('Unexpected endpoint');
    });
    vi.stubGlobal('fetch', fetchMock);
    const result = getIntakeSchedule('local-patient', new Date('2026-09-12T05:31:00Z'));
    if (invalidResponses.includes(scenario)) {
      await expect(result).rejects.toThrow(/ANABOX/);
    } else {
      const schedule = await result;
      expect(schedule.anaboxEventsAvailable).toBe(scenario !== 'calendar-confirmed');
      expect(schedule.entries).toHaveLength(1);
      const removals: Record<string, string> = {
        sensor: '2026-09-12T05:30:03.000Z',
        both: '2026-09-12T05:30:03.000Z',
        physical: '2026-09-12T05:30:05.000Z',
        'reinserted-with-alarm': '2026-09-12T05:30:05.000Z',
        'calendar-confirmed': '2026-09-12T05:30:07.000Z',
      };
      expect(schedule.entries[0].cupRemovedAt).toBe(removals[scenario] ?? null);
      const filters = fetchMock.mock.calls.map(([input]) => new URL(String(input)))
        .filter(url => url.pathname.includes('/devices/events/')).map(url => url.searchParams.get('TypeFilter'));
      expect(filters).toEqual([null]);
    }
  });

  it('keeps the plan after 24 hours of silence and accepts the next real removal', async () => {
    const { encryptAnaboxApiKey } = await import('../../src/apps/anabox.crypto.js');
    appsService.getAnaboxConnection.mockResolvedValue({ anabox: {
      externalPatientId: patientId, ...encryptAnaboxApiKey(apiKey),
    } });
    const device = { id: deviceId, kind: 'anabox-smart' };
    const scheduledAt = '2026-10-16T05:30:00.000Z';
    const removedAt = '2026-10-16T05:35:23.618Z';
    const lastHeartbeat = Date.parse('2026-10-15T05:29:59.000Z');
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/calendars')) return jsonResponse({ results: [
        { id: 'dose', name: 'Med A', date: scheduledAt, timeCategory: 'morning', bake: false },
      ] });
      if (url.pathname.endsWith('/devices')) return jsonResponse({ results: [device] });
      if (url.pathname.includes('/users/')) return jsonResponse({ timezone: 'Europe/Berlin' });
      if (url.pathname.includes('/devices/events/')) {
        const events = [
          { EventType: 'shadowdata', EventTimestamp: lastHeartbeat },
          { EventType: 'CaseTrigger', CaseStatus: 0, CaseNumber: 5, EventTimestamp: Date.parse(removedAt) },
        ].filter(event => event.EventTimestamp >= Date.parse(url.searchParams.get('DateStart')!) &&
          event.EventTimestamp <= Date.parse(url.searchParams.get('DateEnd')!));
        return jsonResponse(events.length ? { device, success: true, message: events } : { device });
      }
      throw new Error('Unexpected endpoint');
    }));

    const before = await getIntakeSchedule('local-patient', new Date('2026-10-16T05:29:58Z'));
    const silent = await getIntakeSchedule('local-patient', new Date(scheduledAt));
    expect(silent).toMatchObject({
      connected: true, anaboxEventsAvailable: false, timeZone: 'Europe/Berlin',
      medicationPlan: [{ name: 'Med A' }],
      entries: [{ key: before.entries[0].key, scheduledAt, cupRemovedAt: null }],
    });
    const resumed = await getIntakeSchedule('local-patient', new Date('2026-10-16T05:36:03Z'));
    expect(resumed.anaboxEventsAvailable).toBe(true);
    expect(resumed.entries[0]).toMatchObject({ key: silent.entries[0].key, cupRemovedAt: removedAt });
  });

  it('keeps the 07:30 schedule available before a sensor-only removal and then matches cup 5', async () => {
    const { encryptAnaboxApiKey } = await import('../../src/apps/anabox.crypto.js');
    appsService.getAnaboxConnection.mockResolvedValue({ anabox: {
      externalPatientId: patientId, ...encryptAnaboxApiKey(apiKey),
    } });
    const removedAt = '2026-10-16T05:35:23.618Z';
    vi.stubGlobal('fetch', vi.fn(async (input: URL | RequestInfo) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/calendars')) return jsonResponse({ results: [
        { id: 'dose', bake: true, date: '2026-10-16T05:30:00Z', timeCategory: 'morning' },
      ] });
      if (url.pathname.endsWith('/devices')) return jsonResponse({ results: [{ id: deviceId, kind: 'anabox-smart' }] });
      if (url.pathname.includes('/users/')) return jsonResponse({ timezone: 'Europe/Berlin' });
      if (url.pathname.includes('/devices/events/')) {
        const events = [
          { EventType: 'shadowdata', EventTimestamp: Date.parse('2026-10-16T04:35:20Z') },
          { EventType: 'CaseTrigger', CaseStatus: 0, CaseNumber: 5, EventTimestamp: Date.parse(removedAt) },
          { EventType: 'CaseTrigger', CaseStatus: 1, CaseNumber: 5, EventTimestamp: Date.parse('2026-10-16T05:35:56.440Z') },
        ].filter(event => event.EventTimestamp <= Date.parse(url.searchParams.get('DateEnd')!));
        const filter = url.searchParams.get('TypeFilter');
        const selected = filter ? events.filter(event => event.EventType === filter) : events;
        return jsonResponse(selected.length ? { success: true, message: selected } : null);
      }
      throw new Error('Unexpected endpoint');
    }));

    const due = await getIntakeSchedule('local-patient', new Date('2026-10-16T05:30:00Z'));
    expect(due.entries).toHaveLength(1);
    expect(due.entries[0]).toMatchObject({ scheduledAt: '2026-10-16T05:30:00.000Z', cupRemovedAt: null });
    const received = await getIntakeSchedule('local-patient', new Date('2026-10-16T05:36:03Z'));
    expect(received.entries).toHaveLength(1);
    expect(received.entries[0]).toMatchObject({ key: due.entries[0].key, cupRemovedAt: removedAt });
  });

  it('loads the unchanged schedule without device or event access when the trigger is bypassed', async () => {
    const { encryptAnaboxApiKey } = await import('../../src/apps/anabox.crypto.js');
    appsService.getAnaboxConnection.mockResolvedValue({ intakeDetection: { withoutAnaboxTrigger: true }, anabox: {
      externalPatientId: patientId, ...encryptAnaboxApiKey(apiKey),
    } });
    const fetchMock = vi.fn(async (input: URL | RequestInfo) => {
      const path = new URL(String(input)).pathname;
      if (path.endsWith('/calendars')) return jsonResponse({ results: [
        { id: 'dose', bake: true, date: '2026-09-12T05:30:00Z', name: 'Med A', intake: { time: '2026-09-12T05:31:00Z' } },
      ] });
      if (path.includes('/users/')) return jsonResponse({ timezone: 'Europe/Berlin' });
      throw new Error('Broken ANABOX device/event endpoint must not be called');
    });
    vi.stubGlobal('fetch', fetchMock);
    const schedule = await getIntakeSchedule('local-patient', new Date('2026-09-12T05:31:00Z'));
    expect(schedule).not.toHaveProperty('anaboxEventsAvailable');
    expect(schedule).toMatchObject({ connected: true, timeZone: 'Europe/Berlin', entries: [
      { key: expect.stringMatching(/^[a-f0-9]{64}$/), names: ['Med A'], scheduledAt: '2026-09-12T05:30:00.000Z', cupRemovedAt: null },
    ] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

});
