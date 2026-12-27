// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { fireEvent, screen } from '@testing-library/dom';
import { beforeEach, afterEach, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ entry: null as any, start: vi.fn(), cancel: vi.fn(), refetch: vi.fn() }));
vi.mock('ducks/devices', () => ({ devicesApi: { useSearchDevicesQuery: () => ({ data: [{ id: 'device', kind: 'avatarmediki', name: 'Kamera' }] }) } }));
vi.mock('ducks/appsApi', () => ({ appsApi: {
  useGetIntakeBackgroundQuery: () => ({ currentData: mocks.entry, refetch: mocks.refetch }),
  useGetIntakeBackgroundImageQuery: () => ({}),
  useStartIntakeBackgroundMutation: () => [mocks.start, {}], useCancelIntakeBackgroundMutation: () => [mocks.cancel, {}],
} }));
import IntakeBackgroundCapture from '../../src/components/SettingsApps/components/MedicationIntakeDetection/IntakeBackgroundCapture';
let root: Root;
beforeEach(() => {
  vi.clearAllMocks(); mocks.entry = null;
  mocks.start.mockReturnValue({ unwrap: async () => ({}) }); mocks.cancel.mockReturnValue({ unwrap: async () => ({}) });
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  const element = document.createElement('div'); document.body.append(element); root = createRoot(element);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ''; });
async function render() { await act(async () => root.render(<IntakeBackgroundCapture patientId="patient" />)); }
test('starts the selected camera with the 150-second/30-frame defaults and no medication test', async () => {
  await render();
  expect(screen.getByText(/ein Bild alle 5 Sekunden/)).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Hintergrund aufnehmen' })));
  expect(mocks.start).toHaveBeenCalledWith(expect.objectContaining({ patientId: 'patient', deviceId: 'device', durationSeconds: 150, targetFrames: 30 }));
});
test('shows running progress, disables another start and allows explicit cancellation', async () => {
  mocks.entry = { requestId: 'request', status: 'recording', durationSeconds: 150, targetFrames: 30, frameCount: 12, startedAt: new Date().toISOString() };
  await render();
  expect((screen.getByRole('button', { name: 'Hintergrund aufnehmen' }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText(/12 \/ 30 Frames/)).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Aufnahme abbrechen' })));
  expect(mocks.cancel).toHaveBeenCalledWith({ patientId: 'patient', deviceId: 'device', requestId: 'request' });
});
test('submits edited exposure and frame count and rejects an excessive sampling rate', async () => {
  await render();
  await act(async () => fireEvent.change(screen.getByLabelText('Belichtungsdauer (Sekunden)'), { target: { value: '60' } }));
  await act(async () => fireEvent.change(screen.getByLabelText('Anzahl Frames'), { target: { value: '12' } }));
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Hintergrund aufnehmen' })));
  expect(mocks.start).toHaveBeenCalledWith(expect.objectContaining({ durationSeconds: 60, targetFrames: 12 }));
  await act(async () => fireEvent.change(screen.getByLabelText('Anzahl Frames'), { target: { value: '100' } }));
  expect((screen.getByRole('button', { name: 'Hintergrund aufnehmen' }) as HTMLButtonElement).disabled).toBe(true);
});
