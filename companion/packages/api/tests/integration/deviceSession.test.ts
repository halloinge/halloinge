import { checkIdentity } from './identity.js';
import { once } from 'node:events';
import { expect, it } from 'vitest';
import WebSocket from 'ws';
import mongoose from 'mongoose';
import { config, Device, User } from '@internetderdinge/api';
import app from '../../src/app.js';
import DeviceCredential from '../../src/devices/deviceCredential.model.js';
import { createDeviceApiKey, hashSecret } from '../../src/devices/devicePairing.crypto.js';

// Run only on a fresh, isolated Mongo instance. Never clear an existing DB.
it.runIf(process.env.RUN_LOCAL_SESSION_TESTS === '1')(
  'checks local and OIDC login, migration, FHIR, MFA, HTTP and WebSocket scope against MongoDB',
  async () => {
    expect(config.env).toBe('test');
    expect(config.mongoose.url).toMatch(/^mongodb:\/\/127\.0\.0\.1:\d+\/inge-e2e-[a-f0-9]{16}-test$/);
    await mongoose.connect(config.mongoose.url, { serverSelectionTimeoutMS: 3000 });
    const server = app.listen(0, '127.0.0.1');
    const clients: WebSocket[] = [];
    try {
      await once(server, 'listening');
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Missing local server');
      const base = '127.0.0.1:' + address.port + '/v1/';
      process.env.BETTER_AUTH_URL = 'http://127.0.0.1:' + address.port;
      await checkIdentity('http://' + base, config.mongoose.url);
      const organization = new mongoose.Types.ObjectId();
      const patient = new mongoose.Types.ObjectId();
      const foreign = new mongoose.Types.ObjectId();
      await User.collection.insertOne({ _id: patient, organization, role: 'patient' });
      await User.collection.insertOne({ _id: foreign, organization: new mongoose.Types.ObjectId(), role: 'patient' });
      const register = async () => {
        const record = new mongoose.Types.ObjectId();
        const deviceToken = createDeviceApiKey();
        await Device.collection.insertOne({ _id: record, patient, organization, kind: 'avatarmediki' });
        await DeviceCredential.create({ device: record, keyHash: hashSecret(deviceToken) });
        return { deviceId: String(record), deviceToken };
      };
      const first = await register();
      const second = await register();
      const check = () =>
        fetch('http://' + base + 'devices/session', {
          headers: { 'x-device-key': first.deviceToken },
        });
      const response = await check();
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        id: first.deviceId,
        organization: String(organization),
        patient: String(patient),
      });
      const connect = async (path: string, credential: typeof first) => {
        const ws = new WebSocket('ws://' + base + path + '?userId=untrusted');
        clients.push(ws);
        await once(ws, 'open');
        ws.send(JSON.stringify({ type: 'authenticate', ...credential }));
        const [message] = await once(ws, 'message');
        expect(JSON.parse(String(message))).toEqual({ type: 'ready', userId: 'device.' + credential.deviceId });
        return ws;
      };
      const a = await connect('calls', first);
      const b = await connect('companion/ws/calls', second);
      const call = { type: 'call', to: 'device.' + second.deviceId, callId: 'local-example' };
      a.send(JSON.stringify(call));
      expect(JSON.parse(String((await once(b, 'message'))[0]))).toEqual({ ...call, from: 'device.' + first.deviceId });
      await Device.collection.updateOne(
        { _id: new mongoose.Types.ObjectId(first.deviceId) },
        { $set: { patient: foreign } }
      );
      expect((await check()).status).toBe(403);
      a.send(JSON.stringify(call));
      expect((await once(a, 'close'))[0]).toBe(1008);
      await DeviceCredential.updateMany(
        { device: { $in: [first.deviceId, second.deviceId] } },
        { $set: { revokedAt: new Date() } }
      );
      expect((await check()).status).toBe(401);
      b.send(JSON.stringify({ type: 'hangup', to: 'device.' + first.deviceId, callId: 'local-example' }));
      expect((await once(b, 'close'))[0]).toBe(1008);
    } finally {
      clients.forEach((client) => client.terminate());
      server.close();
      await mongoose.disconnect();
    }
  },
  30_000
);
