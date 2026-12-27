const assert = require("node:assert/strict");
const test = require("node:test");
const { createNativeDiagnosticsController } = require("./nativeDiagnostics.cjs");

test("ignores peripheral batteries and falls back to charge counters on Linux", async () => {
  const files = new Map([
    ["/power/000-mouse/type", "Battery"], ["/power/000-mouse/scope", "Device"],
    ["/power/000-mouse/capacity", "10"], ["/power/BAT0/type", "Battery"],
    ["/power/BAT0/charge_now", "4000"], ["/power/BAT0/charge_full", "5000"],
    ["/power/BAT0/status", "Charging"],
  ]);
  const controller = createNativeDiagnosticsController({
    platform: "linux", powerSupplyDirectory: "/power",
    readdir: async () => ["000-mouse", "BAT0"],
    readFile: async (file) => {
      if (!files.has(file)) throw new Error("missing");
      return files.get(file);
    },
    run: async () => ({ stdout: "" }),
  });
  assert.deepEqual((await controller.get()).battery, { available: true, percent: 80, charging: true });
});

test("a Raspberry Pi without a battery reports unavailable instead of zero percent", async () => {
  const controller = createNativeDiagnosticsController({
    platform: "linux", readdir: async () => [], run: async () => ({ stdout: "" }),
  });
  assert.deepEqual((await controller.get()).battery, { available: false, percent: null, charging: null });
});

test("reads Linux battery, active Wi-Fi and link rate", async () => {
  const files = new Map([
    ["/power/BAT0/type", "Battery\n"],
    ["/power/BAT0/capacity", "73\n"],
    ["/power/BAT0/status", "Discharging\n"],
  ]);
  const controller = createNativeDiagnosticsController({
    platform: "linux",
    now: () => 0,
    powerSupplyDirectory: "/power",
    readdir: async () => ["BAT0"],
    readFile: async (file) => {
      if (!files.has(file)) throw new Error("missing test file");
      return files.get(file);
    },
    run: async (file, args) => {
      if (file === "ip") return { stdout: "default via 10.0.0.1 dev wlan0\n" };
      if (args.includes("--active")) {
        return { stdout: "Pflege-WLAN:802-11-wireless:wlan0\n" };
      }
      return { stdout: "yes:Pflege-WLAN:82:270 Mbit/s\n" };
    },
  });

  const { battery, network } = await controller.get();
  assert.deepEqual({ battery, network }, {
    battery: { available: true, percent: 73, charging: false },
    network: {
      online: true,
      type: "wifi",
      wifiSsid: "Pflege-WLAN",
      wifiSignalPercent: 82,
      estimatedDownlinkMbps: 270,
      estimatedUplinkMbps: null,
      effectiveType: null,
      rttMs: null,
      simInUse: false,
      modemPresent: false,
      mobileHardware: { status: "error", checkedAt: new Date(0).toISOString(), modems: [] },
      cellular: { connected: false, internet: null, checkedAt: null },
    },
  });
});

test("reads macOS battery and current Wi-Fi", async () => {
  const controller = createNativeDiagnosticsController({
    platform: "darwin",
    run: async (file, args) => {
      if (file.endsWith("pmset")) {
        return { stdout: "InternalBattery-0 58%; charging; 1:20 remaining" };
      }
      if (file.endsWith("route")) return { stdout: "interface: en0\n" };
      if (args[0] === "-listallhardwareports") {
        return { stdout: "Hardware Port: Wi-Fi\nDevice: en0\nEthernet Address: aa:bb\n" };
      }
      return { stdout: "Current Wi-Fi Network: Zuhause" };
    },
  });

  const result = await controller.get();
  assert.deepEqual(result.battery, {
    available: true,
    percent: 58,
    charging: true,
  });
  assert.deepEqual(result.network, {
    online: true,
    type: "wifi",
    wifiSsid: "Zuhause",
    wifiSignalPercent: null,
    estimatedDownlinkMbps: null,
    estimatedUplinkMbps: null,
    effectiveType: null,
    rttMs: null,
    simInUse: false,
    modemPresent: null,
  });
});

test("reads the active macOS Ethernet link rate", async () => {
  const controller = createNativeDiagnosticsController({
    platform: "darwin",
    run: async (file, args) => {
      if (file.endsWith("pmset")) return { stdout: "No batteries found" };
      if (file.endsWith("route")) return { stdout: "interface: en1\n" };
      if (args[0] === "-listallhardwareports") {
        return { stdout: "Hardware Port: Wi-Fi\nDevice: en0\n" };
      }
      if (file.endsWith("ifconfig")) {
        return { stdout: "media: autoselect (1000baseT <full-duplex>)" };
      }
      return { stdout: "" };
    },
  });

  const result = await controller.get();
  assert.deepEqual(result.battery, {
    available: false,
    percent: null,
    charging: null,
  });
  assert.deepEqual(result.network, {
    online: true,
    type: "ethernet",
    wifiSsid: null,
    wifiSignalPercent: null,
    estimatedDownlinkMbps: 1000,
    estimatedUplinkMbps: null,
    effectiveType: null,
    rttMs: null,
    simInUse: false,
    modemPresent: null,
  });
});

test("reads Windows battery, Wi-Fi and adapter speed", async () => {
  let powershellCall = 0;
  const controller = createNativeDiagnosticsController({
    platform: "win32",
    run: async () => {
      powershellCall += 1;
      return powershellCall === 1
        ? { stdout: '{"percent":91,"status":2}' }
        : {
            stdout:
              '{"Name":"Wi-Fi","InterfaceDescription":"Wireless Adapter","LinkSpeed":"866.7 Mbps","MediaType":"Native 802.11","NdisPhysicalMedium":"Native 802.11"}',
          };
    },
    windowsWifi: async () => ({
      networks: [{ ssid: "Praxis", signal: 76, active: true }],
    }),
  });

  const { battery, network } = await controller.get();
  assert.deepEqual({ battery, network }, {
    battery: { available: true, percent: 91, charging: true },
    network: {
      online: true,
      type: "wifi",
      wifiSsid: "Praxis",
      wifiSignalPercent: 76,
      estimatedDownlinkMbps: 866.7,
      estimatedUplinkMbps: null,
      effectiveType: null,
      rttMs: null,
      simInUse: false,
      modemPresent: null,
    },
  });
});


test("Balena measures CPU deltas, available host RAM and persistent disk", async () => {
  let ticks = 0;
  const controller = createNativeDiagnosticsController({
    platform: "linux", balena: true,
    system: {
      cpus: () => [{ times: { user: (ticks += 10), idle: ticks * 3 } }],
      totalmem: () => 999, uptime: () => 12345,
    },
    readdir: async (directory) => directory === "/sys/class/thermal" ? ["thermal_zone0"] : [],
    readFile: async (file) => {
      if (file === "/proc/meminfo") return "MemTotal: 1000 kB\nMemAvailable: 600 kB\nMemFree: 100 kB";
      if (file.endsWith("/type")) return "cpu-thermal";
      if (file.endsWith("/temp")) return "52500";
      throw new Error("missing");
    },
    statfs: async (mount) => {
      assert.equal(mount, "/data");
      return { blocks: 1000, bavail: 400, bsize: 4096 };
    },
    run: async () => ({ stdout: "" }),
  });
  const result = (await controller.get()).performance;
  assert.equal(result.cpuUsagePercent, 25);
  assert.equal(result.memoryTotalBytes, 1024000);
  assert.equal(result.memoryAvailableBytes, 614400);
  assert.equal(result.diskTotalBytes, 4096000);
  assert.equal(result.diskAvailableBytes, 1638400);
  assert.equal(result.temperatureCelsius, 52.5);
  assert.equal(result.uptimeSeconds, 12345);
  assert.equal(result.source, "balena");
  assert.ok(Number.isFinite(Date.parse(result.sampledAt)));
});

test("missing sensors and disk preserve other metrics; idle sampling is unknown", async () => {
  const controller = createNativeDiagnosticsController({
    platform: "linux", balena: true,
    system: { cpus: () => [{ times: { user: 10, idle: 20 } }], totalmem: () => 100, uptime: () => 42 },
    readFile: async () => { throw new Error("missing"); },
    readdir: async () => [],
    statfs: async () => { throw new Error("missing mount"); },
    run: async () => ({ stdout: "" }),
  });
  const result = (await controller.get()).performance;
  assert.equal(result.cpuUsagePercent, null);
  assert.equal(result.memoryAvailableBytes, null);
  assert.equal(result.temperatureCelsius, null);
  assert.equal(result.diskTotalBytes, null);
  assert.equal(result.uptimeSeconds, 42);
});

test("reports verified cellular standby separately from preferred Wi-Fi and caches the probe", async () => {
  let now = Date.parse("2026-09-14T12:00:00Z");
  let probes = 0;
  let active = "Home:802-11-wireless:wlan0\nSIM:gsm:cdc-wdm0\n";
  const controller = createNativeDiagnosticsController({
    platform: "linux", now: () => now, readdir: async () => [],
    probeCellular: async device => { assert.equal(device, "cdc-wdm0"); probes++; return true; },
    run: async (file, args) => ({ stdout: file === "ip"
      ? "default via 10.0.0.1 dev wwan0 metric 700\ndefault via 192.168.1.1 dev wlan0 metric 600"
      : args.includes("--active") ? active : "" }),
  });
  const result = (await controller.get()).network;
  assert.equal(result.type, "wifi");
  assert.equal(result.simInUse, false);
  assert.deepEqual(result.cellular, { connected: true, internet: true, checkedAt: new Date(now).toISOString() });
  await controller.get(); assert.equal(probes, 1);
  now += 300_000;
  await controller.get(); assert.equal(probes, 2);
  active = "Home:802-11-wireless:wlan0\n";
  assert.deepEqual((await controller.get()).network.cellular, { connected: false, internet: null, checkedAt: null });
  active += "SIM:gsm:cdc-wdm0\n";
  await controller.get(); assert.equal(probes, 3);
});

for (const internet of [false, null]) test(`cellular probe ${internet} does not claim standby readiness`, async () => {
  const controller = createNativeDiagnosticsController({
    platform: "linux", readdir: async () => [],
    probeCellular: async () => internet,
    run: async (_file, args) => ({ stdout: args.includes("--active") ? "SIM:gsm:cdc-wdm0" : "" }),
  });
  assert.equal((await controller.get()).network.cellular.internet, internet);
});

for (const [inventory, expected] of [
  ["wlan0:wifi\ncdc-wdm0:gsm\n", true],
  ["wwan0:cdma\n", true],
  ["wlan0:wifi\neth0:ethernet\n", false],
  [null, null],
]) test(`modem inventory is independent of active connections: ${inventory}`, async () => {
  const controller = createNativeDiagnosticsController({
    platform: "linux", readdir: async () => [],
    run: async (_file, args) => {
      if (args.includes("DEVICE,TYPE")) {
        if (inventory === null) throw new Error("D-Bus unavailable");
        return { stdout: inventory };
      }
      return { stdout: args.includes("--active") ? "Home:802-11-wireless:wlan0" : "" };
    },
  });
  const { network } = await controller.get();
  assert.equal(network.type, "wifi");
  assert.equal(network.cellular.connected, false);
  assert.equal(network.modemPresent, expected);
});

test("native CPU identity is reported alongside RAM without leaking unrelated system data", async () => {
  const controller = createNativeDiagnosticsController({
    platform: "linux", balena: true,
    system: {
      cpus: () => Array.from({ length: 4 }, () => ({ model: " Cortex-A76\n", times: { idle: 1 } })),
      arch: () => "arm64", totalmem: () => 8 * 1024 ** 3, uptime: () => 42,
    },
    readFile: async () => { throw new Error("missing"); }, readdir: async () => [],
    statfs: async () => { throw new Error("missing"); }, run: async () => ({ stdout: "" }),
  });
  const { performance } = await controller.get();
  assert.equal(performance.cpuModel, "Cortex-A76");
  assert.equal(performance.cpuArchitecture, "arm64");
  assert.equal(performance.cpuCores, 4);
  assert.equal(performance.memoryTotalBytes, 8 * 1024 ** 3);
});

for (const failure of [false, true]) test(`extended modem inventory handles helper failure: ${failure}`, async () => {
  const hardware = { status: "available", checkedAt: new Date(0).toISOString(), modems: [{ model: "DW5821e" }] };
  const controller = createNativeDiagnosticsController({
    platform: "linux", now: () => 0, readdir: async () => [], networkInterfaces: () => ({}),
    run: async (file, args) => {
      if (file === "python3" && args[0].endsWith("mobile-hardware.py")) {
        if (failure) throw new Error("unavailable");
        return { stdout: JSON.stringify(hardware) };
      }
      return { stdout: "" };
    },
  });
  const { network } = await controller.get();
  assert.equal(network.mobileHardware.status, failure ? "error" : "available");
  assert.equal(network.modemPresent, !failure);
  if (!failure) assert.deepEqual(network.mobileHardware, hardware);
});

test("includes the persisted SMS inbox even when network diagnostics are offline", async () => {
  const sms = { status: "available", checkedAt: "2026-11-16T12:00:00Z", total: 1,
    messages: [{ id: "a".repeat(64), sender: "PENNY MOBIL", text: "Code: 123456", receivedAt: null }] };
  const controller = createNativeDiagnosticsController({ platform: "linux", readdir: async () => [],
    run: async () => ({ stdout: "" }), sms: async () => sms });
  const value = await controller.get();
  assert.equal(value.network.online, false);
  assert.deepEqual(value.network.sms, sms);
});
