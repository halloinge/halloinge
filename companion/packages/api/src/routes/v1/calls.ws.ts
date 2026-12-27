import { allowedProgramme } from '../../apps/programme.js';
import { bindSessionSocket } from '../../auth/sockets.js';
import type { Request } from 'express';
import { authenticateCall, type CallIdentity } from './callIdentity.js';

type CallSocket = {
  readyState: number;
  send: (data: string, callback?: (error?: Error) => void) => void;
  close: (code?: number, reason?: string) => void;
  on: (event: string, listener: (...args: any[]) => void) => void;
};

const OPEN = 1;
const MAX_MESSAGE_BYTES = 64 * 1024;
const CALL_AFFINITY_MS = 2 * 60 * 60 * 1000;
const MAX_ROOM_PARTICIPANTS = 8;
const USER_ID = /^[A-Za-z0-9][A-Za-z0-9._:@+-]{0,79}$/;
const RELAY_TYPES = new Set(['call', 'accept', 'reject', 'offer', 'answer', 'ice', 'hangup', 'busy']);
const ROOM_TYPES = new Set(['room-join', 'room-leave']);
const clients = new Map<string, Set<CallSocket>>();
const callOwners = new Map<string, { socket: CallSocket; expiresAt: number }>();
const rooms = new Map<string, Map<string, { socket: CallSocket; name: string }>>();

function callOwnerKey(localUserId: string, callId: string): string {
  return JSON.stringify([localUserId, callId]);
}

function pruneExpiredCallOwners(): void {
  const now = Date.now();
  callOwners.forEach((owner, key) => {
    if (owner.expiresAt <= now) callOwners.delete(key);
  });
}

function callOwner(localUserId: string, callId: string): CallSocket | null {
  const key = callOwnerKey(localUserId, callId);
  const owner = callOwners.get(key);
  if (!owner) return null;
  if (owner.expiresAt <= Date.now()) {
    callOwners.delete(key);
    return null;
  }
  return owner.socket;
}

function rememberCallOwner(localUserId: string, callId: string, socket: CallSocket): void {
  callOwners.set(callOwnerKey(localUserId, callId), {
    socket,
    expiresAt: Date.now() + CALL_AFFINITY_MS,
  });
}

function releaseCall(localUserId: string, targetId: string, callId: string): void {
  callOwners.delete(callOwnerKey(localUserId, callId));
  callOwners.delete(callOwnerKey(targetId, callId));
}

function newestOpenClient(localUserId: string): CallSocket | null {
  const sockets = clients.get(localUserId);
  if (!sockets) return null;
  const candidates = [...sockets];
  for (let index = candidates.length - 1; index >= 0; index -= 1) {
    const candidate = candidates[index];
    if (candidate.readyState === OPEN) return candidate;
    sockets.delete(candidate);
  }
  if (sockets.size === 0) clients.delete(localUserId);
  return null;
}

const identities = new WeakMap<CallSocket, CallIdentity>();

async function active(socket: CallSocket): Promise<boolean> {
  const identity = identities.get(socket);
  if (!identity || socket.readyState !== OPEN) return false;
  try {
    if (await identity.valid()) return identities.get(socket) === identity && socket.readyState === OPEN;
  } catch {
    // A revoked credential and a failed lookup both terminate this session.
  }
  socket.close(1008, 'Authentication required');
  return false;
}

function allowed(identity: CallIdentity, other: CallSocket): boolean {
  const peer = identities.get(other);
  if (!peer || identity.organization !== peer.organization) return false;
  if (identity.patient && peer.patient && identity.patient !== peer.patient) return false;
  if (identity.allowsContact && !peer.allowsContact) return identity.allowsContact(peer.userId);
  if (peer.allowsContact && !identity.allowsContact) return peer.allowsContact(identity.userId);
  return true;
}

function send(socket: CallSocket, message: Record<string, unknown>): boolean {
  if (socket.readyState !== OPEN) return false;
  try {
    socket.send(JSON.stringify(message));
    return true;
  } catch {
    return false;
  }
}

function parseMessage(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const message = value as Record<string, unknown>;
  if (typeof message.type !== 'string' || (!RELAY_TYPES.has(message.type) && !ROOM_TYPES.has(message.type))) return null;
  if (!ROOM_TYPES.has(message.type) && (typeof message.to !== 'string' || !USER_ID.test(message.to))) return null;
  if (
    message.callId !== undefined &&
    (typeof message.callId !== 'string' || !message.callId || message.callId.length > 128)
  ) {
    return null;
  }
  if (message.name !== undefined && (typeof message.name !== 'string' || message.name.length > 160)) return null;
  if (ROOM_TYPES.has(message.type) && typeof message.callId !== 'string') return null;
  return message;
}

/**
 * WebRTC signaling relay. A user may keep several tabs connected, but every
 * call ID is pinned to the tab that starts or receives it so media and call UI
 * remain active in exactly one tab on each side.
 */
export function callWebSocket(socket: CallSocket, request: Request): void {
  let localUserId = '';
  let closed = false;
  const joined = new Set<string>();
  const timeout = setTimeout(() => socket.close(1008, 'Authentication required'), 10_000);
  timeout.unref();
  const roomKey = (callId: string) => JSON.stringify([identities.get(socket)?.organization, callId]);

  const checks = new Map<string, ReturnType<typeof setInterval>>();
  const leaveRoom = (callId: string) => {
    clearInterval(checks.get(callId));
    checks.delete(callId);
    joined.delete(callId);
    const key = roomKey(callId);
    const room = rooms.get(key);
    if (!room || room.get(localUserId)?.socket !== socket) return;
    room.delete(localUserId);
    room.forEach((member) => {
      void active(member.socket).then(
        (ok) =>
          ok &&
          send(member.socket, {
            type: 'participant-left',
            callId,
            participant: { id: localUserId },
          })
      );
    });
    callOwners.delete(callOwnerKey(localUserId, callId));
    if (room.size === 0) rooms.delete(key);
  };

  const leaveAllRooms = () => {
    joined.forEach(leaveRoom);
  };

  const handle = async (raw: Buffer | string) => {
    if (closed || socket.readyState !== OPEN) return;
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = JSON.parse(String(raw));
    } catch {
      // Invalid JSON never reaches the relay.
    }
    const identity = identities.get(socket);
    if (!identity) {
      if (parsed?.type !== 'authenticate') throw new Error('Authentication required');
      const authenticated = await authenticateCall(request, parsed);
      if (closed || socket.readyState !== OPEN) return;
      clearTimeout(timeout);
      if (typeof request.auth?.sessionId === 'string' && request.auth.exp) {
        bindSessionSocket(socket, request.auth.sessionId, request.auth.exp * 1000);
      }
      localUserId = authenticated.userId;
      identities.set(socket, authenticated);
      pruneExpiredCallOwners();
      const userClients = clients.get(localUserId) || new Set<CallSocket>();
      userClients.add(socket);
      clients.set(localUserId, userClients);
      send(socket, { type: 'ready', userId: localUserId });
      return;
    }
    if (!(await active(socket))) return;
    const message = parseMessage(parsed);
    if (!message) {
      send(socket, { type: 'error', code: 'invalid-message' });
      return;
    }

    if (message.type === 'room-leave') {
      leaveRoom(message.callId as string);
      return;
    }

    if (message.type === 'room-join') {
      const callId = message.callId as string;
      const name = typeof message.name === 'string' && message.name.trim() ? message.name.trim() : 'Teilnehmer';
      const group = callId.startsWith('treff-');
      if (group && !(await allowedProgramme(callId, [identity]))) {
        send(socket, { type: 'error', code: 'unavailable', callId });
        return;
      }
      const key = roomKey(callId);
      const room = rooms.get(key) || new Map<string, { socket: CallSocket; name: string }>();
      rooms.set(key, room);
      const currentMembers = await Promise.all([...room.values()].map(({ socket }) => active(socket)));
      if (
        closed ||
        currentMembers.includes(false) ||
        rooms.get(key) !== room ||
        (group ? (room.has(localUserId) && room.get(localUserId)?.socket !== socket) ||
          [...room.values()].some(member => identity.patient &&
            identities.get(member.socket)?.patient === identity.patient && member.socket !== socket)
          : [...room.values()].some((member) => !allowed(identity, member.socket)))
      ) {
        send(socket, { type: 'error', code: 'unavailable', callId });
        return;
      }
      const existing = room.get(localUserId);
      if (!existing && room.size >= MAX_ROOM_PARTICIPANTS) {
        send(socket, { type: 'error', code: 'room-full', callId });
        return;
      }
      const participants = [...room.entries()]
        .filter(([participantId]) => participantId !== localUserId)
        .map(([id, member]) => ({ id, name: member.name }));
      room.set(localUserId, { socket, name });
      joined.add(callId);
      if (group && !checks.has(callId)) {
        const timer = setInterval(() => {
          void active(socket).then(ok => ok && allowedProgramme(callId, [identity])).catch(() => false).then(ok => {
            if (ok || checks.get(callId) !== timer) return;
            leaveRoom(callId);
            send(socket, { type: 'error', code: 'unavailable', callId });
          });
        }, 20000);
        timer.unref();
        checks.set(callId, timer);
      }
      rememberCallOwner(localUserId, callId, socket);
      send(socket, { type: 'room-participants', callId, participants });
      if (!existing) {
        room.forEach((member, participantId) => {
          if (participantId === localUserId) return;
          send(member.socket, {
            type: 'participant-joined',
            callId,
            participant: { id: localUserId, name },
          });
        });
      }
      return;
    }

    pruneExpiredCallOwners();
    const targetId = message.to as string;
    const callId = typeof message.callId === 'string' ? message.callId : null;
    if (callId?.startsWith('treff-')) {
      // Only offer/answer/ICE for two explicitly joined sockets. Never route a
      // direct call, control message or a signal to another tab via this path.
      const room = rooms.get(roomKey(callId));
      const target = room?.get(targetId)?.socket;
      const peer = target && identities.get(target);
      if (!room || !target || !peer || target === socket || room.get(localUserId)?.socket !== socket ||
          !['offer', 'answer', 'ice'].includes(String(message.type)) || !(await active(target)) ||
          !(await allowedProgramme(callId, [identity, peer])) ||
          room.get(localUserId)?.socket !== socket || room.get(targetId)?.socket !== target ||
          !send(target, { ...message, from: localUserId })) {
        send(socket, { type: 'unavailable', from: targetId, to: targetId, callId });
      }
      return;
    }
    if (callId) {
      const existingOwner = callOwner(localUserId, callId);
      if (existingOwner && existingOwner !== socket) {
        send(socket, { type: 'error', code: 'call-owned-by-another-tab', callId });
        return;
      }
      rememberCallOwner(localUserId, callId, socket);
    }

    const target = (callId && callOwner(targetId, callId)) || newestOpenClient(targetId);
    if (
      !target ||
      !(await active(target)) ||
      !allowed(identity, target) ||
      closed ||
      !send(target, { ...message, from: localUserId })
    ) {
      send(socket, {
        type: 'unavailable',
        from: targetId,
        to: targetId,
        ...(callId ? { callId } : {}),
      });
      if (callId) callOwners.delete(callOwnerKey(localUserId, callId));
      return;
    }

    if (callId) {
      rememberCallOwner(targetId, callId, target);
      if (message.type === 'hangup' || message.type === 'reject' || message.type === 'busy') {
        releaseCall(localUserId, targetId, callId);
      }
    }
  };

  // Process frames in order, including ICE candidates sent while auth is pending.
  let pending = Promise.resolve();
  let queued = 0;
  socket.on('message', (raw: Buffer | string, binary?: boolean) => {
    if (binary || Buffer.byteLength(raw) > MAX_MESSAGE_BYTES || queued >= 128) {
      socket.close(1009, 'Invalid signaling payload');
      return;
    }
    queued++;
    pending = pending
      .then(() => handle(raw))
      .catch(() => {
        socket.close(1008, 'Authentication required');
      })
      .finally(() => {
        queued--;
      });
    return pending;
  });

  const cleanUp = () => {
    closed = true;
    clearTimeout(timeout);
    leaveAllRooms();
    identities.delete(socket);
    callOwners.forEach((owner, key) => {
      if (owner.socket === socket) callOwners.delete(key);
    });
    const sockets = clients.get(localUserId);
    sockets?.delete(socket);
    if (sockets?.size === 0) clients.delete(localUserId);
  };
  socket.on('close', cleanUp);
  socket.on('error', cleanUp);
}
