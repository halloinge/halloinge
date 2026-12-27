import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import {
  connectWifi,
  loadWifiNetworks,
  type WifiConnectInput,
} from "./wifiControl";

const originalFetch = globalThis.fetch;
const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  "navigator",
);
const originalWindowDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  "window",
);

function setPlatform(userAgent: string) {
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { userAgent },
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: globalThis,
  });
}

beforeEach(() => {
  setPlatform("Windows NT 10.0");
  Reflect.deleteProperty(globalThis, "avatarmedikiShell");
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  Reflect.deleteProperty(globalThis, "avatarmedikiShell");
  if (originalNavigatorDescriptor) {
    Object.defineProperty(globalThis, "navigator", originalNavigatorDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, "navigator");
  }
  if (originalWindowDescriptor) {
    Object.defineProperty(globalThis, "window", originalWindowDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, "window");
  }
});

test("prefers the Electron Wi-Fi bridge over browser networking", async () => {
  const requests: WifiConnectInput[] = [];
  Object.defineProperty(globalThis, "avatarmedikiShell", {
    configurable: true,
    value: {
      wifi: {
        scan: async () => ({
          networks: [{ ssid: "Electron WLAN", security: "wpa", signal: 88 }],
        }),
        connect: async (input: WifiConnectInput) => {
          requests.push(input);
          return { ok: true };
        },
      },
    },
  });
  globalThis.fetch = async () => {
    throw new Error("fetch should not be called");
  };

  const networks = await loadWifiNetworks();
  const connected = await connectWifi({
    ssid: "Electron WLAN",
    security: "wpa",
    passphrase: "secret",
  });

  assert.equal(networks.controller, "electron-windows");
  assert.equal(networks.networks[0]?.ssid, "Electron WLAN");
  assert.equal(connected.controller, "electron-windows");
  assert.equal(requests[0]?.ssid, "Electron WLAN");
});

test("uses the local Wi-Fi helper on Windows", async () => {
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  globalThis.fetch = async (input, init) => {
    requests.push({ url: String(input), init });
    return Response.json({
      networks: [
        {
          ssid: "Praxis",
          security: "wpa",
          authentication: "WPA3-Personal",
          encryption: "AES",
          signal: 91,
        },
      ],
    });
  };

  const result = await loadWifiNetworks();

  assert.equal(result.controller, "windows-helper");
  assert.equal(result.networks[0]?.authentication, "WPA3-Personal");
  assert.equal(result.networks[0]?.encryption, "AES");
  assert.equal(requests[0]?.url, "http://127.0.0.1:17837/v1/networks");
  assert.equal(
    (requests[0]?.init as RequestInit & { targetAddressSpace?: string })
      .targetAddressSpace,
    "local",
  );
});

test("falls back to the same-origin API when no Windows helper is running", async () => {
  const requests: string[] = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    requests.push(url);
    if (url.startsWith("http://127.0.0.1")) {
      throw new TypeError("fetch failed");
    }
    return Response.json({ networks: [{ ssid: "Demo", security: "none" }] });
  };

  const result = await loadWifiNetworks();

  assert.equal(result.controller, "network-manager");
  assert.deepEqual(requests, [
    "http://127.0.0.1:17837/v1/networks",
    "/api/wifi/networks",
  ]);
});

test("preserves a Windows helper connection error without retrying elsewhere", async () => {
  const requests: string[] = [];
  globalThis.fetch = async (input) => {
    requests.push(String(input));
    return Response.json(
      { message: "Das WLAN-Passwort ist falsch." },
      { status: 503 },
    );
  };

  await assert.rejects(
    () =>
      connectWifi({
        ssid: "Praxis",
        passphrase: "wrong-password",
        security: "wpa",
      }),
    /WLAN-Passwort ist falsch/,
  );
  assert.deepEqual(requests, ["http://127.0.0.1:17837/v1/connect"]);
});

test("uses NetworkManager directly outside Windows", async () => {
  setPlatform("X11; Linux aarch64");
  const requests: string[] = [];
  globalThis.fetch = async (input) => {
    requests.push(String(input));
    return Response.json({ networks: [] });
  };

  const result = await loadWifiNetworks();

  assert.equal(result.controller, "network-manager");
  assert.deepEqual(requests, ["/api/wifi/networks"]);
});

test("Linux Electron keeps Wi-Fi credentials on the device instead of the hosted API", async () => {
  setPlatform("X11; Linux aarch64");
  const calls: WifiConnectInput[] = [];
  Object.defineProperty(globalThis, "avatarmedikiShell", {
    configurable: true,
    value: {
      platform: "linux",
      wifi: {
        scan: async () => ({ networks: [{ ssid: "Host-WLAN", security: "wpa" }] }),
        connect: async (input: WifiConnectInput) => { calls.push(input); },
      },
    },
  });
  globalThis.fetch = async () => { throw new Error("Must not contact the hosted server"); };
  const result = await loadWifiNetworks();
  assert.equal(result.controller, "electron-linux");
  assert.equal(result.networks[0].ssid, "Host-WLAN");
  const input = { ssid: "Host-WLAN", security: "wpa", passphrase: "local-secret" };
  assert.equal((await connectWifi(input)).controller, "electron-linux");
  assert.deepEqual(calls, [input]);
});
