import { checkFamilyActions } from './familyActions.js';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { expect } from 'vitest';
import WebSocket from 'ws';
import { database } from '../../src/auth/directory.js';
import DeviceCredential from '../../src/devices/deviceCredential.model.js';
import { createDeviceApiKey, hashSecret } from '../../src/devices/devicePairing.crypto.js';

// Called only by the guarded, isolated MongoDB + API integration run.
export async function checkProgramme(base: string, token: string, organization: mongoose.Types.ObjectId,
  person: mongoose.Types.ObjectId, moderator: mongoose.Types.ObjectId) {
  const other = new mongoose.Types.ObjectId();
  await database().collection('users').insertOne({ _id: other, organization, category: 'patient', role: 'patient' });
  const register = async (patient: mongoose.Types.ObjectId) => {
    const device = new mongoose.Types.ObjectId();
    const deviceToken = createDeviceApiKey();
    await database().collection('devices').insertOne({
      _id: device, patient, organization, kind: 'avatarmediki', deviceId: randomUUID(),
    });
    await DeviceCredential.create({ device, keyHash: hashSecret(deviceToken) });
    await database().collection('apps').insertOne({ patient, organization,
      call: { contactsConfigured: true, contacts: [{ user: moderator, kind: 'memo', name: 'Testperson' }] } });
    return { deviceId: String(device), deviceToken };
  };
  const first = await register(person);
  const second = await register(other);
  const headers = { authorization: 'Bearer ' + token, 'content-type': 'application/json' };
  const url = base + 'apps/' + person + '/';
  const create = (body: object) => fetch(url + 'programme', { method: 'POST', headers, body: JSON.stringify(body) });
  const startAt = new Date().toISOString();
  const invite = { action: 'invite', title: 'Testrunde', patients: [person, other], startAt, moderator };
  expect((await create({ ...invite, patients: [person, new mongoose.Types.ObjectId()] })).status).toBe(403);
  const result = await create(invite);
  expect(result.status).toBe(201);
  const { id } = await result.json();
  const list = await (await fetch(url + 'programme', { headers })).json();
  expect(list.events).toMatchObject([{ id, hosting: true }]);
  const deviceHeaders = { 'x-device-key': first.deviceToken, 'content-type': 'application/json' };
  const calendar = async () => (await (await fetch(base + 'devices/me', { headers: deviceHeaders })).json()).settings.calendar;
  expect((await calendar()).entries).toMatchObject([{ id, groupMeeting: true, meetingGuests: [String(moderator)] }]);
  const acknowledgement = { id, startAt, reminderMinutesBefore: 5, acknowledgedAt: new Date().toISOString() };
  for (let n = 0; n < 2; n++) {
    const receipt = await fetch(base + 'devices/calendar-receipts', { method: 'POST', headers: deviceHeaders,
      body: JSON.stringify({ patientId: person, receipts: [acknowledgement] }) });
    expect(receipt.status).toBe(204);
  }
  expect((await (await fetch(url + 'calendar-receipts', { headers })).json()).receipts).toEqual([acknowledgement]);
  const sockets: WebSocket[] = [];
  const read = async (ws: WebSocket) => JSON.parse(String((await once(ws, 'message', { signal: AbortSignal.timeout(3500) }))[0]));
  const login = async (credentials: object) => {
    const ws = new WebSocket(base.replace('http:', 'ws:') + 'companion/ws/calls');
    sockets.push(ws);
    await once(ws, 'open');
    ws.send(JSON.stringify({ type: 'authenticate', ...credentials }));
    expect((await read(ws)).type).toBe('ready');
    return ws;
  };
  try {
    const host = await login({ token, organization });
    const a = await login(first);
    const b = await login(second);
    const callId = 'treff-' + id;
    const offer = { type: 'offer', callId, to: 'device.' + second.deviceId };
    a.send(JSON.stringify(offer));
    expect((await read(a)).type).toBe('unavailable');
    for (const ws of [host, a, b]) {
      ws.send(JSON.stringify({ type: 'room-join', callId }));
      expect((await read(ws)).type).toBe('room-participants');
    }
    const incoming = read(b);
    a.send(JSON.stringify(offer));
    expect(await incoming).toMatchObject({ type: 'offer', from: 'device.' + first.deviceId });
    expect((await create({ action: 'cancel', id })).status).toBe(204);
    expect((await calendar()).entries).toEqual([]);
    b.send(JSON.stringify({ ...offer, to: 'device.' + first.deviceId }));
    expect((await read(b)).type).toBe('unavailable');
  } finally {
    sockets.forEach(ws => ws.close());
  }
  const coffee = { id: randomUUID(), startAt: new Date(Date.now() + 3600000).toISOString(),
    title: 'Kaffee', meetingGuests: [String(moderator)], reminderMinutesBefore: 5 };
  const next = { ...coffee, id: randomUUID(), startAt: new Date(Date.now() + 8 * 86400000).toISOString() };
  const applications = database().collection('apps');
  await applications.updateOne({ patient: person }, { $set: { 'calendar.entries': [coffee, next] } });
  const reply = async (cancelled: boolean, start = coffee.startAt, key = first.deviceToken) =>
    (await fetch(base + 'devices/calendar-receipts', { method: 'POST',
      headers: { ...deviceHeaders, 'x-device-key': key },
      body: JSON.stringify({ patientId: person, receipts: [],
        meetingReply: { id: coffee.id, startAt: start, cancelled } }) })).status;
  const guestCalendar = async () => (await fetch(url + 'calendar', { headers })).json();
  expect((await guestCalendar()).invitationIds).toEqual([coffee.id, next.id]);
  expect(await reply(true, next.startAt)).toBe(409);
  expect(await reply(true, coffee.startAt, second.deviceToken)).toBe(403);
  expect(await reply(true)).toBe(204);
  expect(await reply(true)).toBe(204);
  expect((await calendar()).entries[0]).toMatchObject({ id: coffee.id, meetingCancelled: true });
  expect((await guestCalendar()).invitationIds).toEqual([next.id]);
  expect(await reply(false)).toBe(204);
  expect((await guestCalendar()).invitationIds).toEqual([coffee.id, next.id]);
  await applications.updateOne({ patient: person }, { $set: { 'calendar.entries': [] } });
  await checkFamilyActions(base, token, person, first.deviceToken, second.deviceToken);
}
