// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, test, vi } from 'vitest';
vi.mock('../../../../../deviceapp/node_modules/react', async () => await import('react'));
const mocks = vi.hoisted(() => ({ prepare: vi.fn(), capture: vi.fn(() => 'jpeg'), camera: vi.fn(), ensure: vi.fn(async () => {}) }));
vi.mock('../../../../../deviceapp/src/components/Wrapper/GlobalProvider', () => ({ useGlobal: () => ({ patientId: 'patient' }) }));
vi.mock('../../../../../deviceapp/src/lib/devicePairing', () => ({ pairedDeviceHeaders: (h = {}) => h }));
vi.mock('../../../../../deviceapp/src/components/MedicationIntake/generateIntakePreviews', () => ({ prepareIntakeBackground: mocks.prepare }));
import { useIntakeBackground } from '../../../../../deviceapp/src/components/MedicationIntake/useIntakeBackground';
let root: Root, status: any, saved: any;
const requestId = 'ccbdd41c-27d6-4aa4-9482-e2a84dd0b286';
const writes: any[] = [];
function Harness() { saved = useIntakeBackground({ disabled: false, setCameraOwned: mocks.camera, ensureCamera: mocks.ensure, captureFrame: mocks.capture }); return null; }
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(0); vi.clearAllMocks(); writes.length = 0;
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  status = { requestId, status: 'queued', durationSeconds: 150, targetFrames: 30, frameCount: 0, expiresAt: new Date(600000).toISOString() };
  mocks.prepare.mockResolvedValue({ jpeg: 'small-jpeg', width: 500, height: 300, sourceWidth: 500, sourceHeight: 300, frameCount: 30, durationMs: 145000,
    firstFrameAt: new Date(5000).toISOString(), lastFrameAt: new Date(150000).toISOString() });
  vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
    if (init.method === 'POST') { const body = JSON.parse(init.body); writes.push(body); status = { ...status, ...body }; }
    return { ok: true, json: async () => status };
  }));
  root = createRoot(document.createElement('div'));
});
afterEach(async () => { await act(async () => root.unmount()); vi.useRealTimers(); vi.unstubAllGlobals(); });
const advance = async (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
test('captures tiny frames at the requested cadence and uploads one reusable JPEG, without any analysis endpoint', async () => {
  await act(async () => root.render(React.createElement(Harness)));
  await advance(151000);
  expect(mocks.capture).toHaveBeenCalledTimes(30);
  expect(mocks.prepare.mock.calls[0][0]).toHaveLength(30);
  const complete = writes.find(w => w.status === 'ready');
  expect(complete.background).toMatchObject({ captureId: requestId, requestedDurationMs: 150000, requestedFrameCount: 30 });
  expect(saved.current.jpeg).toBe('small-jpeg');
  expect(mocks.camera).toHaveBeenLastCalledWith(false);
  expect(vi.mocked(fetch).mock.calls.every(([url]) => String(url).includes('/intake-background'))).toBe(true);
});
test('cancellation stops sampling and does not overwrite a saved background', async () => {
  await act(async () => root.render(React.createElement(Harness)));
  await advance(11000); const count = mocks.capture.mock.calls.length;
  status.status = 'cancelled'; await advance(160000);
  expect(mocks.capture.mock.calls.length).toBe(count);
  expect(mocks.prepare).not.toHaveBeenCalled(); expect(writes.some(w => w.status === 'ready')).toBe(false);
  expect(mocks.camera).toHaveBeenLastCalledWith(false);
});
test('no readable camera frame yields a failed status instead of an empty background', async () => {
  mocks.capture.mockReturnValue(null as any); mocks.prepare.mockResolvedValue(undefined);
  status.durationSeconds = 5; status.targetFrames = 1;
  await act(async () => root.render(React.createElement(Harness))); await advance(7000);
  expect(writes).toContainEqual(expect.objectContaining({ status: 'failed', problem: 'camera_unavailable' }));
  expect(writes.some(w => w.status === 'ready')).toBe(false);
});
