import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { getDeviceDiagnostics } from "./deviceDiagnostics";

const originalFetch = globalThis.fetch;
const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  "navigator",
);
const originalWindowDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  "window",
);

function setBrowser(input: {
  navigator?: Record<string, unknown>;
  window?: Record<string, unknown>;
}) {
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      onLine: true,
      userAgent: "Linux",
      ...input.navigator,
    },
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), {
      setTimeout,
      clearTimeout,
      ...input.window,
    }),
  });
}

afterEach(() => {
  globalThis.fetch = originalFetch;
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

test("reads and normalizes Android device diagnostics", async () => {
  setBrowser({
    window: {
      AvatarMediKiAndroid: {
        getDeviceDiagnostics: () =>
          JSON.stringify({
            battery: { available: true, percent: 63.7, charging: false },
            network: {
              online: true,
              type: "cellular",
              estimatedDownlinkMbps: 41.5,
              estimatedUplinkMbps: 8.2,
              simInUse: true,
            },
          }),
      },
    },
  });

  assert.deepEqual(await getDeviceDiagnostics(), {
    battery: { available: true, percent: 64, charging: false },
    network: {
      online: true,
      type: "cellular",
      wifiSsid: null,
      wifiSignalPercent: null,
      estimatedDownlinkMbps: 41.5,
      estimatedUplinkMbps: 8.2,
      effectiveType: null,
      rttMs: null,
      simInUse: true,
      modemPresent: null,
    },
  });
});

test("combines browser battery, connection estimate and active Wi-Fi", async () => {
  const connection = Object.assign(new EventTarget(), {
    type: "wifi",
    effectiveType: "4g",
    downlink: 18.4,
    rtt: 55,
  });
  setBrowser({
    navigator: {
      connection,
      getBattery: async () =>
        Object.assign(new EventTarget(), { level: 0.82, charging: true }),
    },
  });
  globalThis.fetch = async () =>
    Response.json({
      networks: [
        { ssid: "Pflege-WLAN", signal: 74, security: "wpa", active: true },
      ],
    });

  assert.deepEqual(await getDeviceDiagnostics(), {
    battery: { available: true, percent: 82, charging: true },
    network: {
      online: true,
      type: "wifi",
      wifiSsid: "Pflege-WLAN",
      wifiSignalPercent: 74,
      estimatedDownlinkMbps: 18.4,
      estimatedUplinkMbps: null,
      effectiveType: "4g",
      rttMs: 55,
      simInUse: false,
    },
  });
});

test("combines Electron desktop details with the browser connection estimate", async () => {
  setBrowser({
    navigator: {
      connection: Object.assign(new EventTarget(), {
        type: "wifi",
        effectiveType: "4g",
        downlink: 24.5,
        rtt: 38,
      }),
    },
    window: {
      avatarmedikiShell: {
        diagnostics: {
          get: async () => ({
            battery: { available: true, percent: 47, charging: false },
            network: {
              online: true,
              type: "wifi",
              wifiSsid: "Büro",
              wifiSignalPercent: 68,
              estimatedDownlinkMbps: 866.7,
              estimatedUplinkMbps: null,
              effectiveType: null,
              rttMs: null,
              simInUse: false,
            },
          }),
        },
      },
    },
  });

  assert.deepEqual(await getDeviceDiagnostics(), {
    battery: { available: true, percent: 47, charging: false },
    network: {
      online: true,
      type: "wifi",
      wifiSsid: "Büro",
      wifiSignalPercent: 68,
      estimatedDownlinkMbps: 24.5,
      estimatedUplinkMbps: null,
      effectiveType: "4g",
      rttMs: 38,
      simInUse: false,
      modemPresent: null,
    },
  });
});

test("prefers host Wi-Fi details over a Linux container Ethernet interface", async () => {
  setBrowser({
    navigator: {
      connection: Object.assign(new EventTarget(), {
        type: "ethernet",
        downlink: 12,
      }),
    },
    window: {
      avatarmedikiShell: {
        diagnostics: {
          get: async () => ({
            battery: { available: false, percent: null, charging: null },
            network: {
              online: true,
              type: "ethernet",
              wifiSsid: null,
              wifiSignalPercent: null,
              estimatedDownlinkMbps: 1000,
              estimatedUplinkMbps: null,
              effectiveType: null,
              rttMs: null,
              simInUse: false,
            },
          }),
        },
      },
    },
  });
  globalThis.fetch = async () =>
    Response.json({
      networks: [
        { ssid: "Host-WLAN", signal: 64, security: "wpa", active: true },
      ],
    });

  const result = await getDeviceDiagnostics();
  assert.equal(result.network.type, "wifi");
  assert.equal(result.network.wifiSsid, "Host-WLAN");
  assert.equal(result.network.wifiSignalPercent, 64);
  assert.equal(result.network.estimatedDownlinkMbps, 12);
});

test("does not replace a missing Linux battery with Chromium's synthetic 100 percent", async () => {
  setBrowser({
    navigator: { getBattery: async () => ({ level: 1, charging: true }) },
    window: {
      avatarmedikiShell: {
        platform: "linux",
        diagnostics: {
          get: async () => ({
            battery: { available: false, percent: null, charging: null },
            network: { online: true, type: "ethernet" },
          }),
        },
      },
    },
  });
  globalThis.fetch = async () => Response.json({ networks: [] });
  assert.deepEqual((await getDeviceDiagnostics()).battery, {
    available: false, percent: null, charging: null,
  });
});


test("passes native Balena performance through to the live diagnostics", async () => {
  const performance = {
    source: "balena", sampledAt: "2026-09-10T00:00:00.000Z",
    cpuUsagePercent: 25, cpuCores: 4, cpuModel: "Cortex-A76", cpuArchitecture: "arm64",
    memoryTotalBytes: 1000, memoryAvailableBytes: 600,
    diskTotalBytes: 4000, diskAvailableBytes: 2000, diskPath: "/data",
    temperatureCelsius: 52, uptimeSeconds: 3600,
  };
  setBrowser({
    navigator: {},
    window: { avatarmedikiShell: { diagnostics: { get: async () => ({ performance }) } } },
  });
  assert.deepEqual((await getDeviceDiagnostics()).performance, performance);
});

test("carries bounded memory history from native IPC through browser diagnostics", async () => {
  const sample = { at: 1_800_000_000_000, session: "measurement-session", shmUsed: 100,
    shmTotal: 1000, ramUsed: 2000, ramTotal: 8000, rss: 300, processes: 5,
    vramUsed: 100, vramTotal: 1000, cmaUsed: 200, cmaTotal: 500 };
  setBrowser({ window: { avatarmedikiShell: { platform: "linux", diagnostics: {
    get: async () => ({ battery: { available: false }, network: { online: true, type: "ethernet" },
      memoryHistory: { version: 1, samples: [{ ...sample, privateField: "must-not-leave-device" }] } }),
  } } } });
  globalThis.fetch = async () => Response.json({ networks: [] });
  const result = await getDeviceDiagnostics();
  assert.deepEqual(result.memoryHistory, { version: 1, error: null, samples: [sample] });
});

test("preserves verified cellular standby when the main connection is Wi-Fi", async () => {
  const cellular = { connected: true, internet: true, checkedAt: "2026-09-14T12:00:00Z" };
  setBrowser({ window: { avatarmedikiShell: { diagnostics: { get: async () => ({
    battery: { available: false }, network: { online: true, type: "wifi", wifiSsid: "Home", simInUse: false, cellular },
  }) } } } });
  const result = await getDeviceDiagnostics();
  assert.equal(result.network.type, "wifi");
  assert.equal(result.network.simInUse, false);
  assert.deepEqual(result.network.cellular, cellular);
});

for (const modemPresent of [true, false, null]) test(`passes native modem presence ${modemPresent} through Wi-Fi diagnostics`, async () => {
  setBrowser({ window: { avatarmedikiShell: { diagnostics: { get: async () => ({
    network: { online: true, type: "wifi", wifiSsid: "Home", modemPresent },
  }) } } } });
  assert.equal((await getDeviceDiagnostics()).network.modemPresent, modemPresent);
});

test("preserves extended hardware diagnostics independently of the preferred network", async () => {
  const mobileHardware = { status: "available", checkedAt: "2026-10-12T10:00:00Z", manufacturer: "Dell Inc.",
    product: "Latitude 7320 Detachable", serviceTag: "TEST123", radioEnabled: false,
    modems: [{ manufacturer: "Dell", model: "DW5821e", port: "cdc-wdm0", drivers: ["qmi_wwan"],
      state: 3, lock: 1, registration: 0, slotsKnown: true,
      slots: [{ index: 1, active: true, present: true, type: "physical", removable: true, readable: true, operator: "PENNY" }] }] };
  setBrowser({ window: { avatarmedikiShell: { platform: "linux", diagnostics: { get: async () => ({
    battery: { available: false }, network: { online: true, type: "wifi", mobileHardware },
  }) } } } });
  const result = await getDeviceDiagnostics();
  assert.deepEqual(result.network.mobileHardware, mobileHardware);
  assert.equal(result.network.type, "wifi");
});

test("carries received SMS through the native and browser diagnostics merge", async () => {
  const sms = { status: "available", checkedAt: "2026-11-16T12:00:00Z", total: 1, messages: [
    { id: "a".repeat(64), sender: "PENNY MOBIL", text: "Code: 123456", receivedAt: null, truncated: false },
  ] };
  setBrowser({ window: { avatarmedikiShell: { platform: "linux", diagnostics: { get: async () => ({
    battery: { available: false }, network: { online: true, type: "wifi", sms },
  }) } } } });
  assert.deepEqual((await getDeviceDiagnostics()).network.sms, sms);
});
