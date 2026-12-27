import assert from "node:assert/strict";
import test from "node:test";
import type { Device } from "@twilio/voice-sdk";
import { PhoneDeviceSession } from "./phoneDeviceSession";

function fixture(fetchToken = async () => ({ token: "first", expiresInSeconds: 3600 })) {
  const listeners = new Map<string, () => void>();
  let created = 0;
  let time = 0;
  const device = {
    state: "unregistered",
    registrations: 0,
    updates: [] as string[],
    destroyed: false,
    failRegistration: false,
    on(event: string, callback: () => void) { listeners.set(event, callback); },
    async register() {
      this.registrations++;
      if (this.failRegistration) throw new Error("offline");
      this.state = "registered";
    },
    updateToken(token: string) { this.updates.push(token); },
    destroy() { this.destroyed = true; },
  };
  const session = new PhoneDeviceSession(fetchToken, () => {
    created++;
    return device as unknown as Device;
  }, () => time);
  return { session, device, listeners, created: () => created, advance: (ms: number) => { time += ms; } };
}

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

test("startup and outgoing calls share one pending token and device", async () => {
  let requests = 0;
  const f = fixture(async () => { requests++; return { token: "first", expiresInSeconds: 3600 }; });
  const [first, second] = await Promise.all([f.session.get(), f.session.get()]);
  assert.equal(first, second);
  assert.equal(requests, 1);
  assert.equal(f.created(), 1);
  assert.equal(f.device.registrations, 1);
  await f.session.get();
  assert.equal(requests, 1);
});

test("failed initial token request is retried", async () => {
  let requests = 0;
  const f = fixture(async () => {
    if (++requests === 1) throw new Error("offline");
    return { token: "second", expiresInSeconds: 3600 };
  });
  await assert.rejects(f.session.get());
  await f.session.get();
  assert.equal(requests, 2);
  assert.equal(f.created(), 1);
});

test("failed registration leaves outgoing device usable and retries receiving", async () => {
  const f = fixture();
  f.device.failRegistration = true;
  assert.equal(await f.session.get(), f.device);
  await flush();
  f.device.failRegistration = false;
  await f.session.get();
  assert.equal(f.device.registrations, 2);
  assert.equal(f.device.state, "registered");
  f.device.state = "unregistered";
  await flush();
  await f.session.get();
  assert.equal(f.device.registrations, 3);
});

test("token refresh failure retries without destroying the current device", async () => {
  let requests = 0;
  const f = fixture(async () => {
    if (++requests === 2) throw new Error("offline");
    return { token: `token-${requests}`, expiresInSeconds: 3600 };
  });
  await f.session.get();
  f.listeners.get("tokenWillExpire")!();
  await flush();
  await f.session.get();
  assert.deepEqual(f.device.updates, ["token-3"]);
  assert.equal(f.created(), 1);
  assert.equal(f.device.destroyed, false);
  f.advance(3_550_000);
  await f.session.get();
  assert.deepEqual(f.device.updates, ["token-3", "token-4"]);
});

test("disposing during token fetch cannot resurrect an old registration", async () => {
  let resolve!: (token: { token: string; expiresInSeconds: number }) => void;
  const f = fixture(() => new Promise((done) => { resolve = done; }));
  const pending = f.session.get();
  f.session.dispose();
  resolve({ token: "late", expiresInSeconds: 3600 });
  await assert.rejects(pending, /closed/);
  assert.equal(f.created(), 0);
  await assert.rejects(f.session.get(), /closed/);
});

test("disposing destroys only its own device", async () => {
  const old = fixture();
  const replacement = fixture();
  await Promise.all([old.session.get(), replacement.session.get()]);
  old.session.dispose();
  assert.equal(old.device.destroyed, true);
  assert.equal(replacement.device.destroyed, false);
});

test("disposal while loading the SDK destroys the late device without registering", async () => {
  const { device } = fixture();
  let resolve!: (value: Device) => void;
  const loading = new Promise<Device>((done) => { resolve = done; });
  const session = new PhoneDeviceSession(
    async () => ({ token: "test", expiresInSeconds: 3600 }),
    () => loading,
  );
  const pending = session.get();
  await flush();
  session.dispose();
  resolve(device as unknown as Device);
  await assert.rejects(pending, /closed/);
  assert.equal(device.destroyed, true);
  assert.equal(device.registrations, 0);
});
