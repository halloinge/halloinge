import { expect, vi } from 'vitest';
import mongoose from 'mongoose';
import { database } from '../../src/auth/directory.js';
import Greeting from '../../src/apps/videoGreeting.model.js';

// Exercise the real routing, scope checks, database writes and device reads.
// Tiny synthetic byte sequences stand in for camera and microphone data.
export async function checkFamilyActions(base: string, token: string, patient: mongoose.Types.ObjectId,
  key: string, otherKey: string) {
  const apps = base + 'apps/' + patient + '/';
  const devices = base + 'devices/';
  const headers = { authorization: 'Bearer ' + token, 'content-type': 'application/json' };
  const write = (route: string, data: object, method = 'POST') =>
    fetch(apps + route, { headers, method, body: JSON.stringify(data) });
  const read = async (route: string) => (await fetch(apps + route, { headers })).json();
  const device = (route: string, data?: object, other = false) => fetch(devices + route, {
    headers: { 'x-device-key': other ? otherKey : key, 'content-type': 'application/json' },
    method: data ? 'POST' : 'GET', body: JSON.stringify(data),
  });
  const { callbackMessage, notifyContacts } = await import('../../src/notifications/mobilePush.js');
  const mobile = base + 'mobile/push';
  const registration = { platform: 'ios', token: 'test-device-token-1234567890' };
  const enabled = () => fetch(mobile, { method: 'PUT', headers, body: JSON.stringify(registration) });
  expect((await fetch(mobile)).status).toBe(401);
  expect((await fetch(mobile, { method: 'PUT', headers, body: JSON.stringify({ ...registration, owner: 'other' }) })).status).toBe(400);
  const original = process.env.FIREBASE_PROJECT_ID;
  try {
    process.env.FIREBASE_PROJECT_ID = '';
    expect((await enabled()).status).toBe(503);
    vi.stubEnv('FIREBASE_CLIENT_EMAIL', 'local@example.invalid');
    vi.stubEnv('FIREBASE_PRIVATE_KEY', 'synthetic-only');
    process.env.FIREBASE_PROJECT_ID = 'synthetic-only';
    expect((await enabled()).status).toBe(204);
    expect((await enabled()).status).toBe(204);
    expect(await (await fetch(mobile, { headers })).json()).toEqual({ available: true, enabled: true });
    const row = await database().collection('mobilePush').findOne({ token: registration.token });
    const send = vi.fn(async (_value: string) => {});
    await notifyContacts(['other'], send);
    expect(send).not.toHaveBeenCalled();
    await notifyContacts([row!.owner], send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(registration.token);
    expect(callbackMessage(registration.token).data).toEqual({ url: '/', type: 'callback' });
    await database().collection('mobilePush').updateOne({ token: registration.token }, { $set: { expiresAt: new Date(0) } });
    await notifyContacts([row!.owner], send);
    expect(send).toHaveBeenCalledTimes(1);
    expect((await fetch(mobile, { method: 'DELETE', headers })).status).toBe(204);
    expect((await (await fetch(mobile, { headers })).json()).enabled).toBe(false);
  } finally {
    vi.unstubAllEnvs();
    if (original === undefined) delete process.env.FIREBASE_PROJECT_ID;
    else process.env.FIREBASE_PROJECT_ID = original;
  }
  const photo = new mongoose.Types.ObjectId();
  const image = 'data:image/jpeg;base64,/9j/2Q==';
  const clip = Buffer.from('1a45dfa3000000000000000000000000', 'hex').toString('base64');
  await database().collection('apps').updateOne({ patient }, { $set: {
    'call.contacts.0.acceptsCallbacks': true, 'call.contacts.0.image': image,
    photos: [{ _id: photo, contentType: 'image/jpeg', createdAt: new Date(), size: 4 }],
  } });
  expect((await device('callback', { action: 'request', patientId: patient })).status).toBe(204);
  const { requestId } = (await read('callback')).request;
  expect((await write('callback', { action: 'claim', requestId })).status).toBe(204);
  expect((await (await device('callback')).json()).claimedBy).toBe('Testperson');
  expect((await write('callback', { action: 'complete', requestId })).status).toBe(204);
  expect((await read('callback')).request).toBeNull();

  const drink = { action: 'request', patientId: patient, need: 'drink' };
  expect((await device('callback', drink)).status).toBe(403);
  const scope = await database().collection('apps').findOne({ patient }, { projection: { organization: 1 } });
  const organization = String(scope?.organization);
  await database().collection('apps').updateOne({ patient }, { $set: { 'call.contacts.0.acceptsNeeds': true } });
  expect((await device('callback', drink)).status).toBe(204);
  const pending = (await read('callback')).request;
  expect(pending.need).toBe('drink');
  expect((await write('callback', { action: 'claim', requestId: pending.requestId })).status).toBe(204);
  expect((await (await device('callback')).json()).claimedBy).toBe('Testperson');
  expect((await device('callback', { action: 'cancel', patientId: patient, requestId: pending.requestId })).status).toBe(204);
  const upload = { organization, caption: 'Sommer', contentType: 'image/jpeg', data: '/9j/2Q==',
    uploadId: '00000000-0000-4000-8000-000000000001' };
  const uploads = await Promise.all([write('photos', upload), write('photos', upload)]);
  expect(uploads.map(result => result.status)).toEqual([201, 201]);
  const [a, b] = await Promise.all(uploads.map(result => result.json()));
  expect(a.id).toBe(b.id);
  expect((await read('photos')).results).toHaveLength(2);
  const gallery = { autoPlay: false, slideDurationSeconds: 8,
    albums: [{ id: '00000000-0000-4000-8000-000000000002', title: 'Ausflug', autoPlay: true, photoIds: [a.id, String(photo)] }],
    review: { time: '18:00', minutes: 5, calendar: true, greetings: true, photos: true } };
  const tv = { favorites: ['ard', 'zdf'], links: [] };
  const save = await write('', { organization, photoGallery: gallery, everyday: { tv } });
  expect(save.status).toBe(200);
  expect(await save.json()).toMatchObject({ photoGallery: gallery, everyday: { tv } });
  const missing = { ...gallery.albums[0], photoIds: [String(new mongoose.Types.ObjectId())] };
  expect((await write('', { organization, photoGallery: { ...gallery, albums: [missing] } })).status).toBe(409);
  expect((await fetch(apps + 'photos/' + a.id, { method: 'DELETE', headers })).ok).toBe(true);
  expect((await read('')).photoGallery.albums[0].photoIds).toEqual([String(photo)]);

  const issue = { pages: [{ headline: 'Test', text: 'Beispiel', photoId: String(photo) }] };
  expect((await write('family-paper', { action: 'save', revision: 0, issue }, 'PUT')).status).toBe(204);
  expect((await (await device('mailbox')).json()).paper).toBeUndefined();
  expect((await write('family-paper', { action: 'publish', revision: 1, issue }, 'PUT')).status).toBe(204);
  expect((await (await device('mailbox')).json()).paper).toEqual(issue);
  const reply = 'mailbox/media/' + photo + '/reply';
  expect((await device(reply, { heart: true }, true)).status).toBe(404);
  expect((await device(reply, { heart: true, patientId: String(new mongoose.Types.ObjectId()) })).status).toBe(403);
  expect((await device(reply, { heart: true, patientId: String(patient) })).status).toBe(204);
  expect((await device(reply, { heart: true })).status).toBe(204);
  expect((await device(reply, { contentType: 'audio/webm', data: clip })).status).toBe(204);
  expect((await fetch(apps + 'photos/' + photo + '/reply', { headers })).status).toBe(200);

  const story = { action: 'create', title: 'Ausflug', x: 0.4, y: 0.6, photo: image,
    voice: 'data:audio/webm;base64,' + clip, onDevice: false, viewers: [] };
  expect((await write('stories', story)).status).toBe(201);
  const storyId = (await read('stories')).results[0].id;
  expect((await device('stories/' + storyId)).status).toBe(404);
  expect((await write('stories', { action: 'share', id: storyId, onDevice: true, viewers: [] })).status).toBe(204);
  expect((await device('stories/' + storyId)).status).toBe(200);
  expect((await device('stories/' + storyId, undefined, true)).status).toBe(404);

  const sendAt = new Date(Date.now() + 3600000).toISOString();
  expect((await write('video-greetings', { action: 'schedule', sendAt, contentType: 'video/webm', data: clip })).status).toBe(201);
  const id = (await read('video-greetings')).results[0].id;
  const path = 'video-greetings/' + id;
  expect((await device(path)).status).toBe(404);
  await Greeting.updateOne({ _id: id, patient }, { $set: { sendAt: new Date(0) } });
  expect((await device(path)).status).toBe(200);
  expect((await device(path, undefined, true)).status).toBe(404);
  expect((await write('video-greetings', { action: 'move', id, sendAt })).status).toBe(409);
  expect((await write('video-greetings', { action: 'remove', id })).status).toBe(204);
  expect((await device(path)).status).toBe(404);
}
