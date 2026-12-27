/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import {
  getHardwareDeviceId,
  pairedDeviceHeaders,
  saveDeviceCredential,
  verifyDeviceCredential,
} from "./devicePairing";

test("releases every heartbeat response stream while preserving auth results", async (t) => {
  const credential = { deviceApiKey: "test-key", deviceId: "test-device", pairedAt: "2026-09-13" };
  const statuses = [200, 401, 403, 503];
  let cancelled = 0;
  let calls = 0;
  const responses: Response[] = [];
  t.mock.method(globalThis, "fetch", async () => {
    const response = new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"settings":{}}'));
      },
      cancel() { cancelled += 1; },
    }), { status: statuses[calls++ % statuses.length] });
    responses.push(response);
    return response;
  });
  for (let i = 0; i < 12; i++) {
    assert.equal(await verifyDeviceCredential(credential),
      ["valid", "invalid", "invalid", "unavailable"][i % statuses.length]);
    assert.equal(cancelled, i + 1, "no heartbeat body should remain open");
    assert.equal(responses[i].bodyUsed, true);
  }
});

test("heartbeat tolerates empty bodies and cancellation failures", async (t) => {
  const credential = { deviceApiKey: "test-key", deviceId: "test-device", pairedAt: "2026-09-13" };
  const responses = [
    new Response(null, { status: 204 }),
    new Response(new ReadableStream({ cancel() { throw new Error("transport closed"); } }), { status: 401 }),
  ];
  t.mock.method(globalThis, "fetch", async () => responses.shift()!);
  assert.equal(await verifyDeviceCredential(credential), "valid");
  assert.equal(await verifyDeviceCredential(credential), "invalid");
});

class MemoryStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

function installBrowserProfile(storage: MemoryStorage, uuid: string): void {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: storage,
  });
  Object.defineProperty(globalThis, "crypto", {
    configurable: true,
    value: { randomUUID: () => uuid },
  });
}

test("keeps a stable pairing identity in one browser profile", () => {
  const storage = new MemoryStorage();
  installBrowserProfile(storage, "6b13f5c4-0ec1-4a95-9db6-7215bf32b935");

  const first = getHardwareDeviceId();
  const second = getHardwareDeviceId();

  assert.equal(first, "avatarmediki-6b13f5c4-0ec1-4a95-9db6-7215bf32b935");
  assert.equal(second, first);
});

test("gives separate browser profiles separate pairing identities", () => {
  installBrowserProfile(
    new MemoryStorage(),
    "13f63283-e8be-4af0-b34d-aeeb46249106",
  );
  const regularChromeId = getHardwareDeviceId();

  installBrowserProfile(
    new MemoryStorage(),
    "a7a6116d-7a42-4796-b49f-71f85283d28f",
  );
  const kioskChromeId = getHardwareDeviceId();

  assert.notEqual(regularChromeId, kioskChromeId);
  assert.match(regularChromeId, /^avatarmediki-[a-f0-9-]{36}$/);
  assert.match(kioskChromeId, /^avatarmediki-[a-f0-9-]{36}$/);
});

test("adds the paired device credential to companion proxy requests", () => {
  const storage = new MemoryStorage();
  installBrowserProfile(storage, "6b13f5c4-0ec1-4a95-9db6-7215bf32b935");
  const deviceApiKey = `avmk_${"c".repeat(64)}`;
  saveDeviceCredential({
    deviceApiKey,
    deviceId: "device-id",
    pairedAt: "2026-07-16T12:00:00.000Z",
  });

  const headers = pairedDeviceHeaders({ accept: "application/json" });

  assert.equal(headers.get("accept"), "application/json");
  assert.equal(headers.get("x-device-key"), deviceApiKey);
});
