import { bindSessionSocket } from '../../auth/sockets.js';
import type { IncomingMessage } from 'node:http';
import type { NextFunction, Request, Response } from 'express';
import { auth, isAdmin, usersService } from '@internetderdinge/api';
import * as devicePairingService from '../../devices/devicePairing.service.js';

type SyncSocket = {
  readyState: number;
  send: (data: string, callback?: (error?: Error) => void) => void;
  close: (code?: number, reason?: string) => void;
  on: (event: string, listener: (...args: any[]) => void) => void;
};

type DeviceClient = {
  role: 'device';
  socket: SyncSocket;
  deviceId: string;
  hardwareDeviceId: string;
  organization: string;
  patientId: string | null;
};

type CompanionClient = {
  role: 'companion';
  socket: SyncSocket;
  organization: string;
  ownerId: string;
  patientScope: string | null;
};

type SyncClient = DeviceClient | CompanionClient;

type SettingsChangedEvent = {
  type: 'settings.changed';
  patientId: string;
  changedAt: string;
  desiredState?: Record<string, unknown>;
};

const OPEN = 1;
const MAX_MESSAGE_BYTES = 128 * 1024;
const AUTHENTICATION_TIMEOUT_MS = 10_000;
const OBJECT_ID = /^[a-f\d]{24}$/i;
const DEVICE_KEY = /^avmk_[a-f\d]{64}$/i;
const COMMAND_TYPES = new Set([
  'gait.open',
  'gait.prepare',
  'gait.start',
  'gait.stop',
  'gait.cancel',
  'gait.marker',
  'volume.set',
  'volume.mute',
  'brightness.set',
  'wifi.scan',
  'wifi.mode',
  'wifi.connect',
  'camera.list',
  'camera.select',
  'audio.devices.list',
  'audio.input.select',
  'audio.speaker.select',
  'bluetooth.scan',
  'bluetooth.manage',
  'audio.output.scan',
  'audio.output.select',
  'audio.output.disconnect',
  'radio.play',
  'radio.pause',
  'radio.stop',
  'weather.location.update',
  'settings.patch',
  'basePrompt.update',
  'navigation.open',
  'maintenance.open',
  'screen.blank',
  'app.reload',
  'photos.refresh',
  'scenario.start',
  'scenario.intake.confirm',
]);

const clients = new Map<SyncSocket, SyncClient>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function send(socket: SyncSocket, message: Record<string, unknown>): boolean {
  if (socket.readyState !== OPEN) return false;
  try {
    socket.send(JSON.stringify(message));
    return true;
  } catch {
    return false;
  }
}

function closePolicyViolation(socket: SyncSocket, reason: string): void {
  socket.close(1008, reason.slice(0, 120));
}

function clientsForOrganization(organization: string): CompanionClient[] {
  return Array.from(clients.values()).filter(
    (client): client is CompanionClient => client.role === 'companion' && client.organization === organization
  );
}

function companionCanAccessPatient(client: CompanionClient, patientId: string | null): boolean {
  return client.patientScope === null || (patientId !== null && client.patientScope === patientId);
}

function companionsForPatient(organization: string, patientId: string | null): CompanionClient[] {
  return clientsForOrganization(organization).filter((client) => companionCanAccessPatient(client, patientId));
}

function devicesForPatient(organization: string, patientId: string): DeviceClient[] {
  return Array.from(clients.values()).filter(
    (client): client is DeviceClient =>
      client.role === 'device' && client.organization === organization && client.patientId === patientId
  );
}

function devicesForOrganization(organization: string): DeviceClient[] {
  return Array.from(clients.values()).filter(
    (client): client is DeviceClient => client.role === 'device' && client.organization === organization
  );
}

function onlineDevicesForOrganization(
  organization: string,
  patientScope: string | null
): Array<{ deviceId: string; online: true }> {
  const seen = new Set<string>();
  return Array.from(clients.values()).flatMap((client) => {
    if (
      client.role !== 'device' ||
      client.organization !== organization ||
      (patientScope !== null && client.patientId !== patientScope) ||
      seen.has(client.deviceId)
    ) {
      return [];
    }
    seen.add(client.deviceId);
    return [{ deviceId: client.deviceId, online: true as const }];
  });
}

function broadcastToCompanionsForPatient(
  organization: string,
  patientId: string | null,
  message: Record<string, unknown>
): void {
  companionsForPatient(organization, patientId).forEach((client) => send(client.socket, message));
}

function broadcastDevicePresence(client: DeviceClient, online: boolean): void {
  broadcastToCompanionsForPatient(client.organization, client.patientId, {
    type: 'device.presence',
    deviceId: client.deviceId,
    online,
    changedAt: new Date().toISOString(),
  });
}

/** Notify active clients that their authoritative REST settings changed. */
export function broadcastSettingsChanged(input: {
  patientId: string;
  organization: string;
  desiredState?: Record<string, unknown>;
}): void {
  const companionEvent: SettingsChangedEvent = {
    type: 'settings.changed',
    patientId: input.patientId,
    changedAt: new Date().toISOString(),
  };
  const deviceEvent: SettingsChangedEvent = {
    ...companionEvent,
    ...(input.desiredState ? { desiredState: input.desiredState } : {}),
  };
  companionsForPatient(input.organization, input.patientId).forEach((client) => send(client.socket, companionEvent));
  devicesForPatient(input.organization, input.patientId).forEach((client) => send(client.socket, deviceEvent));
}

export async function runCompanionAuth(request: Request, token: string): Promise<Record<string, any>> {
  const authRequest = request as Request & { auth?: Record<string, any> };
  // Only authenticate the bearer credential supplied in the first frame.
  delete request.headers['x-api-key'];
  delete request.auth;
  const previousAuthorization = request.headers.authorization;
  request.headers.authorization = `Bearer ${token}`;

  try {
    await new Promise<void>((resolve, reject) => {
      const response = {
        status: (statusCode: number) => ({
          send: () => reject(new Error(`Authentication failed (${statusCode})`)),
        }),
      } as Response;
      const next: NextFunction = (error?: unknown) => (error ? reject(error) : resolve());
      void auth('getUsers')(request, response, next);
    });
  } finally {
    if (previousAuthorization === undefined) delete request.headers.authorization;
    else request.headers.authorization = previousAuthorization;
  }

  if (!authRequest.auth || typeof authRequest.auth.sub !== 'string') throw new Error('Authenticated subject missing');
  return authRequest.auth;
}

async function authenticateDevice(
  socket: SyncSocket,
  message: Record<string, unknown>
): Promise<{ client: DeviceClient; desiredState: Record<string, unknown> }> {
  const token = typeof message.token === 'string' ? message.token.trim() : '';
  const claimedDeviceId = typeof message.deviceId === 'string' ? message.deviceId.trim() : '';
  if (!DEVICE_KEY.test(token)) throw new Error('Invalid device credential');

  const result = await devicePairingService.getDeviceByApiKey(token);
  const device = result.device as any;
  const deviceId = String(device.id || device._id || '');
  const hardwareDeviceId = String(device.deviceId || '');
  const organization = String(device.organization || '');
  if (
    !OBJECT_ID.test(deviceId) ||
    !OBJECT_ID.test(organization) ||
    (claimedDeviceId && claimedDeviceId !== deviceId && claimedDeviceId !== hardwareDeviceId)
  ) {
    throw new Error('Device identity does not match credential');
  }

  return {
    client: {
      role: 'device',
      socket,
      deviceId,
      hardwareDeviceId,
      organization,
      patientId: device.patient ? String(device.patient) : null,
    },
    desiredState: result.deviceSettings as Record<string, unknown>,
  };
}

async function authenticateCompanion(
  socket: SyncSocket,
  request: Request,
  message: Record<string, unknown>
): Promise<CompanionClient> {
  const token = typeof message.token === 'string' ? message.token.trim() : '';
  const organization = typeof message.organization === 'string' ? message.organization.trim() : '';
  if (!token || !OBJECT_ID.test(organization)) throw new Error('Invalid companion authentication');

  const authInfo = await runCompanionAuth(request, token);
  if (authInfo.sessionId) bindSessionSocket(socket, authInfo.sessionId, authInfo.exp * 1000);
  let patientScope: string | null = null;
  if (!isAdmin(authInfo)) {
    const currentUser = await usersService.getUserByOwner(authInfo.sub, organization);
    if (!currentUser || ['invited', 'disabled', 'revoked'].includes(currentUser.status ?? '')) {
      throw new Error('Companion user is outside this organization');
    }
    if (currentUser.role === 'onlyself') {
      patientScope = String(currentUser.id || currentUser._id || '');
      if (!OBJECT_ID.test(patientScope)) throw new Error('Self-service patient scope is invalid');
    }
  }

  return {
    role: 'companion',
    socket,
    organization,
    ownerId: authInfo.sub,
    patientScope,
  };
}

function validCommandEnvelope(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  const id = typeof value.id === 'string' ? value.id.trim() : '';
  const type = typeof value.type === 'string' ? value.type : '';
  if (type === 'wifi.mode') {
    const p = value.payload;
    if (!isRecord(p) || Object.keys(p).some(key => key !== 'mode') ||
        !['wifi-preferred', 'wifi-only', 'sim-only'].includes(String(p.mode))) return false;
  }
  if (type === 'wifi.scan') {
    if (value.payload != null && (!isRecord(value.payload) || Object.keys(value.payload).length)) return false;
  }
  if (type === 'wifi.connect') {
    const p = value.payload;
    if (!isRecord(p) || Object.keys(p).some(key => !['ssid', 'passphrase', 'security', 'hidden'].includes(key)) ||
        typeof p.ssid !== 'string' || !p.ssid.trim() || Buffer.byteLength(p.ssid) > 32 || p.ssid.includes('\0') ||
        typeof p.passphrase !== 'string' || p.passphrase.includes('\0') || typeof p.hidden !== 'boolean' ||
        !['wpa', 'wpa3', 'none', 'owe'].includes(String(p.security))) return false;
    const bytes = Buffer.byteLength(p.passphrase);
    if ((p.security === 'wpa' && !/^[a-fA-F0-9]{64}$/.test(p.passphrase) && (bytes < 8 || bytes > 63)) ||
        (p.security === 'wpa3' && (bytes < 1 || bytes > 63)) ||
        (['none', 'owe'].includes(String(p.security)) && bytes !== 0)) return false;
  }
  return Boolean(id && id.length <= 128 && COMMAND_TYPES.has(type));
}

function handleDeviceMessage(client: DeviceClient, message: Record<string, unknown>): void {
  if (message.type === 'heartbeat') return;

  if (message.type === 'state' && isRecord(message.state)) {
    broadcastToCompanionsForPatient(client.organization, client.patientId, {
      type: 'device.state',
      deviceId: client.deviceId,
      state: message.state,
      receivedAt: new Date().toISOString(),
    });
    return;
  }

  if (message.type === 'ack' && typeof message.commandId === 'string') {
    broadcastToCompanionsForPatient(client.organization, client.patientId, {
      type: 'device.command.result',
      deviceId: client.deviceId,
      commandId: message.commandId.slice(0, 128),
      status: message.status === 'applied' ? 'applied' : 'failed',
      ...(typeof message.error === 'string' ? { error: message.error.slice(0, 240) } : {}),
    });
    return;
  }

  send(client.socket, { type: 'error', code: 'invalid-message' });
}

function handleCompanionMessage(client: CompanionClient, message: Record<string, unknown>): void {
  if (message.type === 'heartbeat') return;

  if (message.type === 'command') {
    const deviceId = typeof message.deviceId === 'string' ? message.deviceId.trim() : '';
    if (!OBJECT_ID.test(deviceId) || !validCommandEnvelope(message.command)) {
      send(client.socket, { type: 'error', code: 'invalid-command' });
      return;
    }
    const targets = Array.from(clients.values()).filter(
      (candidate): candidate is DeviceClient =>
        candidate.role === 'device' &&
        candidate.deviceId === deviceId &&
        candidate.organization === client.organization &&
        companionCanAccessPatient(client, candidate.patientId)
    );
    if (!targets.length) {
      send(client.socket, { type: 'device.unavailable', deviceId });
      return;
    }
    targets.forEach((target) => send(target.socket, { type: 'command', command: message.command }));
    return;
  }

  send(client.socket, { type: 'error', code: 'invalid-message' });
}

/**
 * One authenticated synchronization channel for paired devices and companion
 * users. Durable state remains in REST/MongoDB; this endpoint only carries
 * invalidations, transient device state, and acknowledged device commands.
 */
export function companionSyncWebSocket(socket: SyncSocket, request: IncomingMessage): void {
  let client: SyncClient | null = null;
  let inboundQueue = Promise.resolve();
  const authenticationTimer = setTimeout(() => {
    if (!client) closePolicyViolation(socket, 'Authentication timeout');
  }, AUTHENTICATION_TIMEOUT_MS);

  const handleMessage = async (raw: Buffer | string, isBinary?: boolean) => {
    if (isBinary || Buffer.byteLength(raw) > MAX_MESSAGE_BYTES) {
      socket.close(1009, 'Invalid sync payload');
      return;
    }

    let message: Record<string, unknown>;
    try {
      const parsed = JSON.parse(String(raw)) as unknown;
      if (!isRecord(parsed) || typeof parsed.type !== 'string') throw new Error('Invalid message');
      message = parsed;
    } catch {
      send(socket, { type: 'error', code: 'invalid-message' });
      return;
    }

    if (!client) {
      if (message.type !== 'hello' || (message.role !== 'device' && message.role !== 'companion')) {
        closePolicyViolation(socket, 'Authenticate first');
        return;
      }
      try {
        if (message.role === 'device') {
          const authenticated = await authenticateDevice(socket, message);
          client = authenticated.client;
          clients.set(socket, client);
          clearTimeout(authenticationTimer);
          send(socket, {
            type: 'welcome',
            role: 'device',
            deviceId: client.deviceId,
            desiredState: authenticated.desiredState,
          });
          broadcastDevicePresence(client, true);
        } else {
          const companionClient = await authenticateCompanion(socket, request as Request, message);
          client = companionClient;
          clients.set(socket, companionClient);
          clearTimeout(authenticationTimer);
          send(socket, {
            type: 'welcome',
            role: 'companion',
            devices: onlineDevicesForOrganization(companionClient.organization, companionClient.patientScope),
          });
          devicesForOrganization(companionClient.organization)
            .filter((device) => companionCanAccessPatient(companionClient, device.patientId))
            .forEach((device) => send(device.socket, { type: 'state.request' }));
        }
      } catch {
        closePolicyViolation(socket, 'Authentication failed');
      }
      return;
    }

    if (client.role === 'device') handleDeviceMessage(client, message);
    else handleCompanionMessage(client, message);
  };

  socket.on('message', (raw: Buffer | string, isBinary?: boolean) => {
    inboundQueue = inboundQueue
      .then(() => handleMessage(raw, isBinary))
      .catch(() => {
        send(socket, { type: 'error', code: 'server-error' });
      });
  });

  const cleanUp = () => {
    clearTimeout(authenticationTimer);
    const registered = clients.get(socket);
    clients.delete(socket);
    if (registered?.role === 'device') {
      const stillOnline = Array.from(clients.values()).some(
        (candidate) => candidate.role === 'device' && candidate.deviceId === registered.deviceId
      );
      if (!stillOnline) broadcastDevicePresence(registered, false);
    }
  };
  socket.on('close', cleanUp);
  socket.on('error', cleanUp);
}

export function resetCompanionSyncForTests(): void {
  clients.clear();
}
