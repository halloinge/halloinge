import { beforeEach, afterEach, expect, it, vi } from 'vitest';
const { state, lifecycle } = vi.hoisted(() => ({ state: {} as any, lifecycle: { cleanup: null as any } }));
vi.mock('../../../../../deviceapp/node_modules/react', () => ({
  useRef: (current: any) => ({ current }),
  useEffect: (effect: any) => {
    lifecycle.cleanup = effect();
  },
}));
vi.mock('../../../../../deviceapp/src/components/Wrapper/GlobalProvider', () => ({ useGlobal: () => state }));
vi.mock('../../../../../deviceapp/src/lib/useAppTimeZone', () => ({ useAppTimeZone: () => ({ timeZone: 'Europe/Berlin' }) }));
vi.mock('../../../../../deviceapp/src/lib/devicePairing', () => ({ pairedDeviceHeaders: (initial: any) => { const headers = new Headers(initial); headers.set('x-device-key', 'test-device-key'); return headers; } }));
import { useMedicationIntake } from '../../../../../deviceapp/src/components/MedicationIntake/useMedicationIntake';
import { IntakeObservationError } from '../../../../../deviceapp/src/components/MedicationIntake/intakeObservation';
let data: any;
let writes: any[];
const key = 'a'.repeat(64);
const baseline = Date.parse('2026-09-05T08:00:00Z');
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(baseline);
  const storage = new Map();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key),
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  writes = [];
  data = {
    enabled: true,
    connected: true,
    timeoutMinutes: 60,
    records: [],
    entries: [{ key, scheduledAt: new Date(baseline).toISOString(), names: ['Med A'], cupRemovedAt: null }],
  };
  Object.assign(state, {
    patientId: 'patient',
    voiceChatController: { conversationHistory: [] },
    globalInfo: {},
    setGlobalInfo: (info: any) => {
      state.globalInfo = info;
    },
    setActiveIntakeTime: vi.fn(),
    setIntakeDisplay: vi.fn(),
    setGlobalSettings: vi.fn(),
    setVoiceChatController: (update: any) => {
      state.voiceChatController = update(state.voiceChatController);
    },
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url, options: any) => {
      if (options.method === 'POST') {
        writes.push(JSON.parse(options.body));
        return { ok: true };
      }
      return { ok: true, json: async () => structuredClone(data) };
    })
  );
});
afterEach(() => {
  lifecycle.cleanup?.();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
async function mount(analyze: any, observePoses = vi.fn(async (frames: any[]) => frames.map(() => ({ detections: [] })))) {
  useMedicationIntake({
    disabled: false,
    sampleIntervalMs: 100,
    setCameraOwned: vi.fn(),
    ensureCamera: async () => {},
    captureFrame: () => 'frame',
    canAnalyze: () => true,
    observePoses,
    personTracking: true,
    analyze,
  });
  await vi.advanceTimersByTimeAsync(0);
}
async function advance(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
}
it('observes the full timeframe without an ANABOX trigger and reserves exactly one verification', async () => {
  data.withoutAnaboxTrigger = true;
  data.timeoutMinutes = 1;
  const analyze = vi.fn(async () => ({ runId: 'continuous', tookMedication: true }));
  const observePoses = vi.fn(async (frames: any[]) => frames.map(() => ({ detections: [] })));
  await mount(analyze, observePoses);
  await advance(20_000);
  data.entries[0].cupRemovedAt = new Date(baseline + 20_000).toISOString();
  await advance(39_000);
  expect(observePoses.mock.calls.length).toBeGreaterThan(10);
  expect(analyze).not.toHaveBeenCalled();
  await advance(3_000);
  expect(analyze).toHaveBeenCalledTimes(1);
  expect(analyze.mock.calls[0][1]).toMatchObject({ withoutAnaboxTrigger: true, cupRemovedAt: null });
  expect(writes.filter(write => write.verificationStartedAt)).toHaveLength(1);
  await advance(10_000);
  expect(analyze).toHaveBeenCalledTimes(1);
});
it.each([
  ['2026-09-13T05:30:00Z', 'Europe/Berlin', '07:30:00'],
  ['2026-01-13T06:30:00Z', 'Europe/Berlin', '07:30:00'],
  ['2026-09-13T05:30:00Z', 'America/New_York', '01:30:00'],
  ['2026-09-13T05:30:00Z', undefined, '07:30:00'],
  ['2026-09-13T05:30:00Z', 'invalid/timezone', '07:30:00'],
])('uses the ANABOX timezone or Berlin fallback in the actual chat context (%s, %s)', async (scheduledAt, timeZone, expectedTime) => {
  vi.setSystemTime(new Date(scheduledAt));
  data.entries[0].scheduledAt = scheduledAt;
  data.timeZone = timeZone;
  data.timeoutMinutes = 1;
  await mount(vi.fn());
  await advance(60100);
  state.globalInfo.onAction();
  expect(state.voiceChatController.contextHint).toContain(`, ${expectedTime}: Med A.`);
});
it('retains preparation and quick intake despite an eighteen-second delayed removal signal', async () => {
  const analyze = vi.fn(async () => ({ runId: 'run', tookMedication: true }));
  await mount(analyze);
  await advance(60_000);
  expect(state.globalInfo.title).toBe('Ihre nächste Einnahmezeit: 10:00 Uhr');
  data.entries[0].cupRemovedAt = new Date(baseline + 44000).toISOString();
  await advance(2000);
  expect(state.globalInfo.title).not.toBe('Bitte nehmen Sie Ihre Medikamente jetzt ein');
  await advance(51000);
  expect(analyze).toHaveBeenCalledTimes(1);
  const frames = analyze.mock.calls[0][0];
  expect(Date.parse(frames[0].capturedAt)).toBeGreaterThanOrEqual(baseline + 32000);
  expect(Date.parse(frames[0].capturedAt)).toBeLessThan(baseline + 44000);
  expect(Date.parse(frames.at(-1).capturedAt) - Date.parse(frames[0].capturedAt)).toBeLessThanOrEqual(80000);
  expect(analyze.mock.calls[0][1].cupRemovedAt).toBe(data.entries[0].cupRemovedAt);
  expect(writes.some((body) => body.analysis?.runId === 'run')).toBe(true);
  await advance(4000);
  expect(analyze).toHaveBeenCalledTimes(1);
});
it('asks after timeout and stores the completed voice transcript against that occurrence', async () => {
  data.timeoutMinutes = 5;
  data.medicationPlan = [{ name: 'Abendmedikament', amount: 2, unit: 'St', date: '2026-09-05T17:45:00Z', timeCategory: 'evening', emptyStomach: false, instruction: 'Zum Essen', recurrence: { freq: 'DAILY' } }];
  await mount(vi.fn());
  await advance(300100);
  expect(state.globalInfo.actionLabel).toBe('Beantworten');
  state.globalInfo.onAction();
  expect(state.voiceChatController.contextHint).toContain('Abendmedikament');
  expect(state.voiceChatController.contextHint).toContain('19:45:00');
  expect(state.voiceChatController.contextHint).toContain('Zum Essen');
  state.voiceChatController = {
    ...state.voiceChatController,
    conclusion: 'Einnahme berichtet EINNAHMESTATUS: taken',
    conversationHistory: [{ role: 'user', text: 'Ja.' }],
  };
  await advance(1000);
  expect(writes.some((body) => body.feedback?.status === 'completed' && body.feedback.transcript[0].text === 'Ja.')).toBe(
    true
  );
  expect(writes.some((body) => body.problem === 'no_cup')).toBe(true);
  expect(writes.findLast((body) => body.feedback?.status === 'completed')?.feedback).toMatchObject({
    reportedIntake: 'taken', conclusion: 'Einnahme berichtet',
  });
});

it('does not repeat completed observations after reload', async () => {
  data.records = [{ key, analysis: { tookMedication: true } }];
  data.entries[0].cupRemovedAt = new Date(baseline - 1000).toISOString();
  const analyze = vi.fn();
  await mount(analyze);
  await advance(70000);
  expect(analyze).not.toHaveBeenCalled();
  expect(writes).toHaveLength(0);
  expect(state.globalInfo.actionLabel).toBeUndefined();
});

it('asks for feedback when analysis fails instead of marking intake as successful', async () => {
  const analyze = vi.fn(async () => {
    throw new Error('YOLO unavailable');
  });
  await mount(analyze);
  await advance(12000);
  data.entries[0].cupRemovedAt = new Date().toISOString();
  await advance(53000);
  expect(analyze).toHaveBeenCalledTimes(1);
  expect(state.globalInfo.actionLabel).toBe('Beantworten');
  expect(writes.some((body) => body.problem === 'analysis_failed')).toBe(true);
  expect(writes.some((body) => body.analysis?.tookMedication)).toBe(false);
});

it('persists missing-person detection as an observation problem, never as negative intake', async () => {
  await mount(vi.fn(async () => { throw new IntakeObservationError('person_not_detected'); }));
  await advance(12000);
  data.entries[0].cupRemovedAt = new Date().toISOString();
  await advance(53000);
  expect(writes.some(body => body.problem === 'person_not_detected')).toBe(true);
  expect(writes.some(body => body.analysis)).toBe(false);
  expect(state.globalInfo.actionLabel).toBe('Beantworten');
});

it('disabling detection clears the prebuffer and prevents later recording', async () => {
  const analyze = vi.fn();
  await mount(analyze);
  await advance(12000);
  data.enabled = false;
  data.entries[0].cupRemovedAt = new Date().toISOString();
  await advance(60000);
  expect(analyze).not.toHaveBeenCalled();
  expect(state.globalInfo.title).toBeUndefined();
});

it('runs a labelled camera test without enabling regular monitoring and reports progress', async () => {
  data.monitoringEnabled = false;
  data.connected = false;
  data.entries[0].isTest = true;
  const analyze = vi.fn(async () => ({ runId: 'test-run', tookMedication: true }));
  await mount(analyze);
  await advance(12000);
  expect(state.globalInfo.title).toMatch(/^Test:/);
  expect(writes.some((body) => body.progress?.phase === 'waiting' && body.progress.frameCount > 0)).toBe(true);
  data.entries[0].cupRemovedAt = new Date().toISOString();
  await advance(53000);
  expect(analyze).toHaveBeenCalledWith(expect.any(Array), expect.objectContaining({ isTest: true, onDiagnostics: expect.any(Function) }));
  expect(writes.some((body) => body.progress?.phase === 'done')).toBe(true);
  const settingsUpdate = state.setGlobalSettings.mock.calls.at(-1)[0];
  expect(settingsUpdate({}).intakeDetectionEnabled).toBe(false);
});
it('simulates a negative result without calling AI and marks the voice conversation as a test', async () => {
  data.entries[0].isTest = true;
  const analyze = vi.fn();
  await mount(analyze);
  await advance(2000);
  data.entries[0].testControl = 'not_detected';
  await advance(3000);
  expect(analyze).not.toHaveBeenCalled();
  expect(writes.some((body) => body.analysis?.reason.includes('Simuliertes'))).toBe(true);
  state.globalInfo.onAction();
  expect(state.voiceChatController.medicationTest).toBe(true);
  expect(state.voiceChatController.contextHint).toContain('keine Medikamente');
});
it('stores diagnostics even when verification fails', async () => {
  const diagnostics = { runId: 'failed-run', logs: [{ message: 'YOLO unavailable' }] };
  await mount(async (_frames: any, context: any) => {
    context.onDiagnostics(diagnostics);
    throw new Error('YOLO unavailable');
  });
  await advance(12000);
  data.entries[0].cupRemovedAt = new Date().toISOString();
  await advance(53000);
  expect(writes.some(body => body.diagnostics?.runId === 'failed-run')).toBe(true);
  expect(writes.some(body => body.problem === 'analysis_failed')).toBe(true);
});
it('retains all earlier conversation turns when an interrupted question resumes', async () => {
  const earlier = [{ role: 'assistant', text: 'Haben Sie die Medikamente genommen?' }, { role: 'user', text: 'Einen Moment bitte.' }];
  data.records = [{ key, startedAt: new Date(baseline).toISOString(), problem: 'no_cup', feedback: { status: 'interrupted', transcript: earlier } }];
  await mount(vi.fn());
  await advance(1000);
  state.globalInfo.onAction();
  state.voiceChatController.isRecording = true;
  state.voiceChatController.conversationHistory = [{ role: 'user', text: 'Ja, ich habe sie genommen.' }];
  await advance(200);
  state.voiceChatController.conclusion = 'Einnahme mündlich bestätigt';
  await advance(200);
  expect(writes.findLast(body => body.feedback?.status === 'completed')?.feedback.transcript).toEqual([...earlier, { role: 'user', text: 'Ja, ich habe sie genommen.' }]);
});
it('cancels a test during capture without evaluating its frames', async () => {
  data.entries[0].isTest = true;
  const analyze = vi.fn();
  await mount(analyze);
  await advance(12000);
  data.entries[0].cupRemovedAt = new Date().toISOString();
  await advance(3000);
  data.entries[0].testControl = 'cancel';
  await advance(60000);
  expect(analyze).not.toHaveBeenCalled();
  expect(state.globalInfo.title).toBeUndefined();
});
it('the missing-cup shortcut works only on tests', async () => {
  data.entries[0].testControl = 'no_cup';
  await mount(vi.fn());
  await advance(3000);
  expect(state.globalInfo.actionLabel).toBeUndefined();
  data.entries[0].isTest = true;
  await advance(3000);
  expect(state.globalInfo.actionLabel).toBe('Beantworten');
  expect(writes.some((body) => body.problem === 'no_cup')).toBe(true);
});

it('preserves the device credential when posting JSON results', async () => {
  await mount(vi.fn());
  await advance(1000);
  const call = vi.mocked(fetch).mock.calls.find(([, options]) => options?.method === 'POST');
  expect(call).toBeDefined();
  const headers = new Headers(call![1]!.headers);
  expect(headers.get('x-device-key')).toBe('test-device-key');
  expect(headers.get('content-type')).toBe('application/json');
});
it('does not start historic unobserved doses or restore ones first observed after their deadline', async () => {
  data.entries[0].scheduledAt = new Date(baseline - 2 * 3600000).toISOString();
  data.records = [{ key, startedAt: new Date(baseline - 1000).toISOString(), problem: 'no_cup' }];
  await mount(vi.fn());
  await advance(2000);
  expect(state.globalInfo.title).toBeUndefined();
  expect(writes).toHaveLength(0);
});
it('restores a timely observation awaiting feedback after a reload', async () => {
  data.entries[0].scheduledAt = new Date(baseline - 2 * 3600000).toISOString();
  data.records = [{ key, startedAt: new Date(baseline - 2 * 3600000 + 1000).toISOString(), problem: 'no_cup' }];
  await mount(vi.fn());
  await advance(2000);
  expect(state.globalInfo.actionLabel).toBe('Beantworten');
});
it('clears a question when a fresh connected schedule removes its occurrence', async () => {
  data.timeoutMinutes = 0.01;
  await mount(vi.fn());
  await advance(1000);
  expect(state.globalInfo.actionLabel).toBe('Beantworten');
  data.entries = [];
  await advance(3000);
  expect(state.globalInfo.title).toBeUndefined();
});

it('retains an unavailable occurrence without blocking another queued transcript', async () => {
  const feedback = { status: 'completed', transcript: [{ role: 'user', text: 'Ja.' }] };
  localStorage.setItem('avatarmediki.intake-outbox.patient', JSON.stringify([
    { key: 'missing', body: { problem: 'no_cup' } }, { key: 'known', body: { feedback } },
  ]));
  data.entries = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, options: any) => {
    if (options.method === 'POST') {
      if (url.endsWith('/missing')) return { ok: false, status: 404 };
      writes.push(JSON.parse(options.body));
      return { ok: true };
    }
    return { ok: true, json: async () => structuredClone(data) };
  }));
  await mount(vi.fn());
  await advance(1000);
  expect(writes).toContainEqual({ feedback });
  expect(JSON.parse(localStorage.getItem('avatarmediki.intake-outbox.patient')!)).toEqual([
    { key: 'missing', body: { problem: 'no_cup' } },
  ]);
});

it('finishes a test recording early and evaluates the captured frames once', async () => {
  data.entries[0].isTest = true;
  const analyze = vi.fn(async () => ({ runId: 'short-test', tookMedication: true }));
  await mount(analyze);
  await advance(12000);
  data.entries[0].cupRemovedAt = new Date().toISOString();
  await advance(4000);
  data.entries[0].testControl = 'finish_recording';
  await advance(3000);
  expect(analyze).toHaveBeenCalledTimes(1);
  expect(analyze.mock.calls[0][0].length).toBeGreaterThan(0);
  expect(writes.some(body => body.analysis?.runId === 'short-test')).toBe(true);
  await advance(60000);
  expect(analyze).toHaveBeenCalledTimes(1);
});
it('does not shorten a regular recording through a test control', async () => {
  const analyze = vi.fn();
  await mount(analyze);
  await advance(12000);
  data.entries[0].cupRemovedAt = new Date().toISOString();
  await advance(4000);
  data.entries[0].testControl = 'finish_recording';
  await advance(3000);
  expect(analyze).not.toHaveBeenCalled();
});

it('keeps preview generation opt-in and saves late images after a positive result without blocking it', async () => {
  data.generatePreviews = true;
  let context: any;
  const analyze = vi.fn(async (_frames: any, options: any) => {
    context = options;
    options.onDiagnostics({ runId: 'run', algorithm: { generatePreviews: true } });
    return { runId: 'run', tookMedication: true };
  });
  await mount(analyze);
  await advance(1000);
  data.entries[0].cupRemovedAt = new Date(baseline + 1000).toISOString();
  await advance(53_000);
  expect(context.generatePreviews).toBe(true);
  expect(writes.some((body) => body.analysis?.runId === 'run')).toBe(true);
  expect(writes.some((body) => body.previews)).toBe(false);
  context.onPreviews({ runId: 'run', status: 'unavailable', frames: [] });
  await advance(0);
  expect(writes.some((body) => body.previews?.runId === 'run')).toBe(true);
});

it('MediaPipe opt-in also generates previews and reaches the analysis context', async () => {
  data.generatePreviews = false;
  data.enableMediaPipe = true;
  data.mediaPipeAllFrames = true;
  let context: any;
  const analyze = vi.fn(async (_frames: any, options: any) => {
    context = options;
    return { runId: 'details-run', tookMedication: true };
  });
  await mount(analyze);
  await advance(1000);
  data.entries[0].cupRemovedAt = new Date(baseline + 1000).toISOString();
  await advance(53_000);
  expect(context.enableMediaPipe).toBe(true);
  expect(context.mediaPipeAllFrames).toBe(true);
  expect(context.generatePreviews).toBe(true);
  expect(context.shouldContinuePreviews()).toBe(true);
});

it('all-frame opt-in generates previews without exposure or MediaPipe and reaches analysis', async () => {
  data.generatePreviews = false;
  data.enableMediaPipe = false;
  data.saveAllFrames = true;
  let context: any;
  await mount(vi.fn(async (_frames: any, options: any) => {
    context = options;
    return { runId: 'all-frames', tookMedication: true };
  }));
  await advance(1000);
  data.entries[0].cupRemovedAt = new Date(baseline + 1000).toISOString();
  await advance(53_000);
  expect(context.saveAllFrames).toBe(true);
  expect(context.generatePreviews).toBe(true);
  expect(context.enableMediaPipe).toBe(false);
});

it('keeps result retries durable when optional images exceed local storage quota', async () => {
  data.saveAllFrames = true;
  let context: any;
  let stored = '';
  const originalSet = localStorage.setItem;
  localStorage.setItem = (key, value) => {
    if (value.includes('"previews"')) throw new Error('Quota exceeded');
    stored = value;
    return originalSet(key, value);
  };
  await mount(vi.fn(async (_frames: any, options: any) => {
    context = options;
    vi.mocked(fetch).mockImplementation(async (_url, init: any) => init.method === 'POST'
      ? { ok: false } as any : { ok: true, json: async () => structuredClone(data) } as any);
    return { runId: 'offline', tookMedication: true };
  }));
  await advance(1000);
  data.entries[0].cupRemovedAt = new Date(baseline + 1000).toISOString();
  await advance(53_000);
  context.onPreviews({ runId: 'offline', status: 'ready', frames: [] });
  await advance(0);
  expect(JSON.parse(stored).some((pending: any) => pending.body.analysis?.runId === 'offline')).toBe(true);
  expect(JSON.parse(stored).some((pending: any) => pending.body.previews)).toBe(false);
});

it('routes a native Puck signal only to the latest waiting dose, never marking it taken', async () => {
  let listener: any;
  const unsubscribe = vi.fn();
  (window as any).avatarmedikiShell = { bluetooth: { onSignal: (fn: any) => { listener = fn; return unsubscribe; } } };
  data.triggerSource = 'puck'; data.entries[0].triggerSource = 'puck'; data.puckAddress = 'AA:BB:CC:DD:EE:FF';
  const analyze = vi.fn();
  await mount(analyze);
  await vi.advanceTimersByTimeAsync(500);
  const signal = { id: '9d3d8f84-8ca8-4592-86de-02107d775ede:3', address: data.puckAddress, kind: 'motion', at: new Date().toISOString(), test: false };
  for (const invalid of [{ ...signal, test: true }, { ...signal, address: '11:22:33:44:55:66' }, { ...signal, at: new Date(baseline - 20_000).toISOString() }]) listener(invalid);
  expect(writes.filter(w => w.trigger)).toHaveLength(0);
  listener(signal);
  await vi.advanceTimersByTimeAsync(50);
  expect(writes.filter(w => w.trigger)).toEqual([{ trigger: signal }]);
  expect(analyze).not.toHaveBeenCalled();
  expect(writes.some(w => w.analysis?.tookMedication)).toBe(false);
  lifecycle.cleanup();
  expect(unsubscribe).toHaveBeenCalled();
  delete (window as any).avatarmedikiShell;
});
