import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getDeviceByApiKey: vi.fn(),
  getUserByOwner: vi.fn(),
  authByToken: new Map<string, Record<string, unknown>>(),
}));

vi.mock('../../src/devices/devicePairing.service.js', () => ({
  getDeviceByApiKey: mocks.getDeviceByApiKey,
}));

vi.mock('@internetderdinge/api', () => ({
  auth: vi.fn(() => (request: any, _response: any, next: (error?: unknown) => void) => {
    const token = String(request.headers.authorization || '').replace(/^Bearer /, '');
    request.auth = mocks.authByToken.get(token) || { sub: 'auth0|owner' };
    next();
  }),
  isAdmin: vi.fn((authInfo: Record<string, unknown>) => authInfo?.isAdmin === true),
  usersService: {
    getUserByOwner: mocks.getUserByOwner,
  },
}));

import {
  broadcastSettingsChanged,
  companionSyncWebSocket,
  resetCompanionSyncForTests,
} from '../../src/routes/v1/companionSync.ws.js';

type Listener = (...args: any[]) => void;

function socket() {
  const listeners = new Map<string, Listener>();
  const messages: Array<Record<string, any>> = [];
  return {
    readyState: 1,
    send(data: string) {
      messages.push(JSON.parse(data));
    },
    close() {
      listeners.get('close')?.();
    },
    on(event: string, listener: Listener) {
      listeners.set(event, listener);
    },
    receive(value: unknown) {
      listeners.get('message')?.(Buffer.from(JSON.stringify(value)), false);
    },
    messages,
  };
}

const organization = '65a63cfdc48687aa35b8a97e';
const patientId = '6767d9f20ccade51599aaaa3';
const otherPatientId = '6767d9f20ccade51599aaaa4';
const deviceId = '65973c52227c5879de7fa281';
const otherDeviceId = '65973c52227c5879de7fa282';
const deviceToken = `avmk_${'c'.repeat(64)}`;
const otherDeviceToken = `avmk_${'d'.repeat(64)}`;

describe('companion synchronization WebSocket', () => {
  beforeEach(() => {
    resetCompanionSyncForTests();
    mocks.authByToken.clear();
    mocks.getDeviceByApiKey.mockReset().mockResolvedValue({
      device: {
        id: deviceId,
        deviceId: 'avatarmediki-kiosk-1',
        organization,
        patient: patientId,
      },
      deviceSettings: { weather: { location: 'Dresden' } },
    });
    mocks.getUserByOwner.mockReset().mockResolvedValue({ id: patientId, role: 'user' });
  });

  it('authenticates both roles and relays state, invalidations, and commands', async () => {
    const device = socket();
    companionSyncWebSocket(device, { headers: {} } as any);
    device.receive({
      type: 'hello',
      role: 'device',
      deviceId,
      token: deviceToken,
    });

    await vi.waitFor(() => {
      expect(device.messages).toContainEqual({
        type: 'welcome',
        role: 'device',
        deviceId,
        desiredState: { weather: { location: 'Dresden' } },
      });
    });

    const companion = socket();
    companionSyncWebSocket(companion, { headers: {} } as any);
    companion.receive({
      type: 'hello',
      role: 'companion',
      token: 'companion-jwt',
      organization,
    });

    await vi.waitFor(() => {
      expect(companion.messages).toContainEqual({
        type: 'welcome',
        role: 'companion',
        devices: [{ deviceId, online: true }],
      });
      expect(device.messages).toContainEqual({ type: 'state.request' });
    });

    device.receive({
      type: 'state',
      state: { view: 'weather', muted: false, brightness: { available: true, percent: 72 } },
    });
    await vi.waitFor(() => {
      expect(companion.messages).toContainEqual(
        expect.objectContaining({
          type: 'device.state',
          deviceId,
          state: { view: 'weather', muted: false, brightness: { available: true, percent: 72 } },
        })
      );
    });

    const memoryHistory = { version: 1, error: null, samples: Array.from({ length: 289 }, (_, i) => ({
      at: 1_800_000_000_000 + i * 600_000, session: 'memory-test-session',
      shmUsed: 300_000_000, shmTotal: 3_200_000_000, ramUsed: 1_000_000_000,
      ramTotal: 16_000_000_000, rss: 500_000_000, processes: 6,
    })) };
    expect(Buffer.byteLength(JSON.stringify({ type: 'state', state: { memoryHistory } }))).toBeLessThan(96 * 1024);
    device.receive({ type: 'state', state: { memoryHistory } });
    await vi.waitFor(() => expect(companion.messages).toContainEqual(expect.objectContaining({
      type: 'device.state', deviceId, state: { memoryHistory },
    })));

    for (const action of ['gait.open', 'gait.prepare', 'gait.start', 'gait.marker', 'gait.stop', 'gait.cancel']) {
      const command = { id: action, type: action, ...(action === 'gait.prepare' ? { payload: { durationSeconds: 45, view: 'side', distanceMeters: 4 } } : {}) };
      companion.receive({ type: 'command', deviceId, command });
      await vi.waitFor(() => expect(device.messages).toContainEqual({ type: 'command', command }));
      device.receive({ type: 'ack', commandId: action, status: 'applied' });
      await vi.waitFor(() => expect(companion.messages).toContainEqual(expect.objectContaining({ type: 'device.command.result', deviceId, commandId: action, status: 'applied' })));
    }

    for (const command of [
      { id: 'audio-list', type: 'audio.devices.list' },
      { id: 'audio-mic', type: 'audio.input.select', payload: { deviceId: 'mic-usb' } },
      { id: 'audio-speaker', type: 'audio.speaker.select', payload: { deviceId: 'speaker-usb' } },
      { id: 'audio-default', type: 'audio.input.select', payload: { deviceId: null } },
      { id: 'camera-list', type: 'camera.list' },
      { id: 'camera-usb', type: 'camera.select', payload: { deviceId: 'usb-camera' } },
      { id: 'camera-auto', type: 'camera.select', payload: { deviceId: null } },
    ]) {
      companion.receive({ type: 'command', deviceId, command });
      await vi.waitFor(() => expect(device.messages).toContainEqual({ type: 'command', command }));
      device.receive({ type: 'ack', commandId: command.id, status: 'applied' });
      await vi.waitFor(() => expect(companion.messages).toContainEqual(expect.objectContaining({
        type: 'device.command.result', deviceId, commandId: command.id, status: 'applied',
      })));
    }

    const desiredState = {
      weather: { location: 'Leipzig' },
      spotify: { playlists: [{ playlistId: '37i9dQZF1DXaIrEwuQ3hyy', name: 'Mix' }] },
      youtube: { playlists: [{ playlistId: 'PL1234567890', name: 'Videos' }] },
    };
    broadcastSettingsChanged({ organization, patientId, desiredState });
    expect(device.messages).toContainEqual(expect.objectContaining({ type: 'settings.changed', patientId, desiredState }));
    expect(companion.messages).toContainEqual(expect.objectContaining({ type: 'settings.changed', patientId }));
    expect(companion.messages.find((message) => message.type === 'settings.changed')).not.toHaveProperty('desiredState');

    companion.receive({
      type: 'command',
      deviceId,
      command: { id: 'command-1', type: 'navigation.open', view: 'weather' },
    });
    await vi.waitFor(() => {
      expect(device.messages).toContainEqual({
        type: 'command',
        command: { id: 'command-1', type: 'navigation.open', view: 'weather' },
      });
    });

    companion.receive({
      type: 'command',
      deviceId,
      command: {
        id: 'select-audio-command',
        type: 'audio.output.select',
        payload: { address: 'AA:BB:CC:DD:EE:FF' },
      },
    });
    await vi.waitFor(() => {
      expect(device.messages).toContainEqual({
        type: 'command',
        command: {
          id: 'select-audio-command',
          type: 'audio.output.select',
          payload: { address: 'AA:BB:CC:DD:EE:FF' },
        },
      });
    });

    companion.receive({
      type: 'command',
      deviceId,
      command: {
        id: 'brightness-command',
        type: 'brightness.set',
        payload: { percent: 65 },
      },
    });
    await vi.waitFor(() => {
      expect(device.messages).toContainEqual({
        type: 'command',
        command: {
          id: 'brightness-command',
          type: 'brightness.set',
          payload: { percent: 65 },
        },
      });
    });

    companion.receive({
      type: 'command',
      deviceId,
      command: {
        id: 'scenario-command',
        type: 'scenario.start',
        payload: { scenarioId: 'scenario1', delayed: false },
      },
    });
    await vi.waitFor(() => {
      expect(device.messages).toContainEqual({
        type: 'command',
        command: {
          id: 'scenario-command',
          type: 'scenario.start',
          payload: { scenarioId: 'scenario1', delayed: false },
        },
      });
    });

    device.receive({
      type: 'ack',
      commandId: 'scenario-command',
      status: 'applied',
    });
    await vi.waitFor(() => {
      expect(companion.messages).toContainEqual({
        type: 'device.command.result',
        deviceId,
        commandId: 'scenario-command',
        status: 'applied',
      });
    });

    companion.receive({
      type: 'command',
      deviceId,
      command: {
        id: 'maintenance-command',
        type: 'maintenance.open',
        payload: { durationMinutes: 10 },
      },
    });
    await vi.waitFor(() => {
      expect(device.messages).toContainEqual({
        type: 'command',
        command: {
          id: 'maintenance-command',
          type: 'maintenance.open',
          payload: { durationMinutes: 10 },
        },
      });
    });

    device.receive({
      type: 'ack',
      commandId: 'maintenance-command',
      status: 'applied',
    });
    await vi.waitFor(() => {
      expect(companion.messages).toContainEqual({
        type: 'device.command.result',
        deviceId,
        commandId: 'maintenance-command',
        status: 'applied',
      });
    });

    companion.receive({
      type: 'command',
      deviceId,
      command: {
        id: 'confirm-intake-command',
        type: 'scenario.intake.confirm',
      },
    });
    await vi.waitFor(() => {
      expect(device.messages).toContainEqual({
        type: 'command',
        command: {
          id: 'confirm-intake-command',
          type: 'scenario.intake.confirm',
        },
      });
    });

    device.receive({
      type: 'ack',
      commandId: 'confirm-intake-command',
      status: 'applied',
    });
    await vi.waitFor(() => {
      expect(companion.messages).toContainEqual({
        type: 'device.command.result',
        deviceId,
        commandId: 'confirm-intake-command',
        status: 'applied',
      });
    });

    companion.receive({
      type: 'command',
      deviceId,
      command: {
        id: 'blank-screen-command',
        type: 'screen.blank',
      },
    });
    await vi.waitFor(() => {
      expect(device.messages).toContainEqual({
        type: 'command',
        command: {
          id: 'blank-screen-command',
          type: 'screen.blank',
        },
      });
    });

    device.receive({
      type: 'ack',
      commandId: 'blank-screen-command',
      status: 'applied',
    });
    await vi.waitFor(() => {
      expect(companion.messages).toContainEqual({
        type: 'device.command.result',
        deviceId,
        commandId: 'blank-screen-command',
        status: 'applied',
      });
    });

    companion.close();
    device.close();
  });

  it('isolates onlyself clients to their own patient while regular users and admins retain organization access', async () => {
    mocks.authByToken.set('self-a-jwt', { sub: 'auth0|self-a' });
    mocks.authByToken.set('regular-jwt', { sub: 'auth0|regular' });
    mocks.authByToken.set('admin-jwt', { sub: 'auth0|admin', isAdmin: true });
    mocks.getUserByOwner.mockImplementation(async (owner: string) => {
      if (owner === 'auth0|self-a') return { id: patientId, role: 'onlyself' };
      if (owner === 'auth0|regular') return { id: '6767d9f20ccade51599aaaa5', role: 'user' };
      return null;
    });
    mocks.getDeviceByApiKey.mockImplementation(async (token: string) => {
      if (token === deviceToken) {
        return {
          device: {
            id: deviceId,
            deviceId: 'avatarmediki-kiosk-1',
            organization,
            patient: patientId,
          },
          deviceSettings: { weather: { location: 'Dresden' } },
        };
      }
      if (token === otherDeviceToken) {
        return {
          device: {
            id: otherDeviceId,
            deviceId: 'avatarmediki-kiosk-2',
            organization,
            patient: otherPatientId,
          },
          deviceSettings: { weather: { location: 'Leipzig' } },
        };
      }
      throw new Error('unknown device');
    });

    const ownDevice = socket();
    companionSyncWebSocket(ownDevice, { headers: {} } as any);
    ownDevice.receive({ type: 'hello', role: 'device', deviceId, token: deviceToken });
    const foreignDevice = socket();
    companionSyncWebSocket(foreignDevice, { headers: {} } as any);
    foreignDevice.receive({ type: 'hello', role: 'device', deviceId: otherDeviceId, token: otherDeviceToken });
    await vi.waitFor(() => {
      expect(ownDevice.messages).toContainEqual(expect.objectContaining({ type: 'welcome', deviceId }));
      expect(foreignDevice.messages).toContainEqual(expect.objectContaining({ type: 'welcome', deviceId: otherDeviceId }));
    });

    const selfCompanion = socket();
    companionSyncWebSocket(selfCompanion, { headers: {} } as any);
    selfCompanion.receive({
      type: 'hello',
      role: 'companion',
      token: 'self-a-jwt',
      organization,
    });
    await vi.waitFor(() => {
      expect(selfCompanion.messages).toContainEqual({
        type: 'welcome',
        role: 'companion',
        devices: [{ deviceId, online: true }],
      });
      expect(ownDevice.messages).toContainEqual({ type: 'state.request' });
    });
    expect(foreignDevice.messages).not.toContainEqual({ type: 'state.request' });

    const regularCompanion = socket();
    companionSyncWebSocket(regularCompanion, { headers: {} } as any);
    regularCompanion.receive({
      type: 'hello',
      role: 'companion',
      token: 'regular-jwt',
      organization,
    });
    await vi.waitFor(() => {
      expect(regularCompanion.messages).toContainEqual({
        type: 'welcome',
        role: 'companion',
        devices: [
          { deviceId, online: true },
          { deviceId: otherDeviceId, online: true },
        ],
      });
    });

    foreignDevice.receive({ type: 'state', state: { view: 'calendar' } });
    foreignDevice.receive({ type: 'ack', commandId: 'foreign-command', status: 'applied' });
    await vi.waitFor(() => {
      expect(regularCompanion.messages).toContainEqual(
        expect.objectContaining({ type: 'device.state', deviceId: otherDeviceId })
      );
      expect(regularCompanion.messages).toContainEqual(
        expect.objectContaining({ type: 'device.command.result', deviceId: otherDeviceId })
      );
    });
    expect(selfCompanion.messages).not.toContainEqual(
      expect.objectContaining({ type: 'device.state', deviceId: otherDeviceId })
    );
    expect(selfCompanion.messages).not.toContainEqual(
      expect.objectContaining({ type: 'device.command.result', deviceId: otherDeviceId })
    );

    selfCompanion.receive({ type: 'command', deviceId: otherDeviceId, command: { id: 'blocked-gait-command', type: 'gait.start' } });
    await vi.waitFor(() => expect(selfCompanion.messages).toContainEqual(expect.objectContaining({ type: 'device.unavailable', deviceId: otherDeviceId })));
    expect(foreignDevice.messages).not.toContainEqual(expect.objectContaining({ type: 'command', command: expect.objectContaining({ id: 'blocked-gait-command' }) }));

    const ownDesiredState = { calendar: { entries: [{ id: 'own-entry' }] } };
    const foreignDesiredState = { calendar: { entries: [{ id: 'foreign-entry' }] } };
    broadcastSettingsChanged({ organization, patientId: otherPatientId, desiredState: foreignDesiredState });
    expect(foreignDevice.messages).toContainEqual(
      expect.objectContaining({ type: 'settings.changed', patientId: otherPatientId, desiredState: foreignDesiredState })
    );
    expect(selfCompanion.messages).not.toContainEqual(
      expect.objectContaining({ type: 'settings.changed', patientId: otherPatientId })
    );
    expect(regularCompanion.messages).toContainEqual(
      expect.objectContaining({ type: 'settings.changed', patientId: otherPatientId })
    );
    expect(
      regularCompanion.messages.find(
        (message) => message.type === 'settings.changed' && message.patientId === otherPatientId
      )
    ).not.toHaveProperty('desiredState');

    broadcastSettingsChanged({ organization, patientId, desiredState: ownDesiredState });
    expect(ownDevice.messages).toContainEqual(
      expect.objectContaining({ type: 'settings.changed', patientId, desiredState: ownDesiredState })
    );
    expect(selfCompanion.messages).toContainEqual(expect.objectContaining({ type: 'settings.changed', patientId }));
    expect(
      selfCompanion.messages.find((message) => message.type === 'settings.changed' && message.patientId === patientId)
    ).not.toHaveProperty('desiredState');

    selfCompanion.receive({
      type: 'command',
      deviceId: otherDeviceId,
      command: { id: 'blocked-foreign-command', type: 'navigation.open', view: 'calendar' },
    });
    await vi.waitFor(() => {
      expect(selfCompanion.messages).toContainEqual({ type: 'device.unavailable', deviceId: otherDeviceId });
    });
    expect(foreignDevice.messages).not.toContainEqual(
      expect.objectContaining({
        type: 'command',
        command: expect.objectContaining({ id: 'blocked-foreign-command' }),
      })
    );

    selfCompanion.receive({
      type: 'command',
      deviceId,
      command: { id: 'allowed-own-command', type: 'navigation.open', view: 'calendar' },
    });
    regularCompanion.receive({
      type: 'command',
      deviceId: otherDeviceId,
      command: { id: 'allowed-regular-command', type: 'navigation.open', view: 'calendar' },
    });
    await vi.waitFor(() => {
      expect(ownDevice.messages).toContainEqual(
        expect.objectContaining({ type: 'command', command: expect.objectContaining({ id: 'allowed-own-command' }) })
      );
      expect(foreignDevice.messages).toContainEqual(
        expect.objectContaining({ type: 'command', command: expect.objectContaining({ id: 'allowed-regular-command' }) })
      );
    });

    const adminCompanion = socket();
    companionSyncWebSocket(adminCompanion, { headers: {} } as any);
    adminCompanion.receive({ type: 'hello', role: 'companion', token: 'admin-jwt', organization });
    await vi.waitFor(() => {
      expect(adminCompanion.messages).toContainEqual({
        type: 'welcome',
        role: 'companion',
        devices: [
          { deviceId, online: true },
          { deviceId: otherDeviceId, online: true },
        ],
      });
    });
    adminCompanion.receive({
      type: 'command',
      deviceId: otherDeviceId,
      command: { id: 'allowed-admin-command', type: 'navigation.open', view: 'calendar' },
    });
    await vi.waitFor(() => {
      expect(foreignDevice.messages).toContainEqual(
        expect.objectContaining({ type: 'command', command: expect.objectContaining({ id: 'allowed-admin-command' }) })
      );
    });

    foreignDevice.close();
    expect(regularCompanion.messages).toContainEqual(
      expect.objectContaining({ type: 'device.presence', deviceId: otherDeviceId, online: false })
    );
    expect(selfCompanion.messages).not.toContainEqual(
      expect.objectContaining({ type: 'device.presence', deviceId: otherDeviceId })
    );

    adminCompanion.close();
    regularCompanion.close();
    selfCompanion.close();
    ownDevice.close();
  });
  it('relays valid Wi-Fi credentials only to the scoped device and rejects malformed payloads', async () => {
    const device = socket();
    const companion = socket();
    const foreign = socket();
    companionSyncWebSocket(device, { headers: {} } as any);
    companionSyncWebSocket(companion, { headers: {} } as any);
    companionSyncWebSocket(foreign, { headers: {} } as any);
    device.receive({ type: 'hello', role: 'device', token: deviceToken });
    companion.receive({ type: 'hello', role: 'companion', token: 'owner', organization });
    foreign.receive({ type: 'hello', role: 'companion', token: 'owner', organization: otherPatientId });
    await vi.waitFor(() => expect(companion.messages.some(m => m.type === 'welcome')).toBe(true));
    await vi.waitFor(() => expect(foreign.messages.some(m => m.type === 'welcome')).toBe(true));
    const payload = { ssid: 'Home', passphrase: 'secret-word', security: 'wpa', hidden: false };
    const command = { id: 'wifi-ok', type: 'wifi.connect', payload };
    companion.receive({ type: 'command', deviceId, command });
    await vi.waitFor(() => expect(device.messages).toContainEqual({ type: 'command', command }));
    expect(JSON.stringify(companion.messages)).not.toContain('secret-word');
    expect(JSON.stringify(foreign.messages)).not.toContain('secret-word');
    for (const mode of ['wifi-preferred', 'wifi-only', 'sim-only']) {
      const modeCommand = { id: mode, type: 'wifi.mode', payload: { mode } };
      companion.receive({ type: 'command', deviceId, command: modeCommand });
      await vi.waitFor(() => expect(device.messages).toContainEqual({ type: 'command', command: modeCommand }));
    }
    for (const payload of [{ mode: 'auto' }, { mode: 'wifi-only', radio: 'anything' }, null]) {
      companion.receive({ type: 'command', deviceId, command: { id: 'bad-mode', type: 'wifi.mode', payload } });
    }
    foreign.receive({ type: 'command', deviceId, command: { ...command, id: 'foreign-wifi' } });
    companion.receive({ type: 'command', deviceId, command: { ...command, id: 'bad-wifi', payload: { ...payload, ssid: 'ä'.repeat(17) } } });
    await vi.waitFor(() => expect(companion.messages).toContainEqual({ type: 'error', code: 'invalid-command' }));
    expect(device.messages.some(m => ['foreign-wifi', 'bad-wifi'].includes(m.command?.id))).toBe(false);
    expect(device.messages.some(m => m.command?.id === 'bad-mode')).toBe(false);
    device.close(); companion.close(); foreign.close();
  });

});
