import { normalizeSmsInbox, type SmsInbox } from "./smsInbox";
import { normalizeMobileHardware, type MobileHardware } from "./mobileHardware";
import { normalizeMemoryHistory, type MemoryHistory } from "./memoryHistory";
import { normalizePerformance, type DevicePerformanceDiagnostics } from "./devicePerformance";
import { loadWifiNetworks } from "./wifiControl";

export type DeviceBatteryDiagnostics = {
  available: boolean;
  percent: number | null;
  charging: boolean | null;
};

export type DeviceNetworkType =
  | "wifi"
  | "cellular"
  | "ethernet"
  | "vpn"
  | "unknown"
  | "offline";

export type DeviceNetworkDiagnostics = {
  online: boolean;
  type: DeviceNetworkType;
  wifiSsid: string | null;
  wifiSignalPercent: number | null;
  estimatedDownlinkMbps: number | null;
  estimatedUplinkMbps: number | null;
  effectiveType: string | null;
  rttMs: number | null;
  simInUse: boolean | null;
  modemPresent?: boolean | null;
  mobileHardware?: MobileHardware | null;
  sms?: SmsInbox | null;
  cellular?: { connected: boolean; internet: boolean | null; checkedAt: string | null };
};

export type DeviceDiagnostics = {
  memoryHistory?: MemoryHistory | null;
  performance?: DevicePerformanceDiagnostics | null;
  battery: DeviceBatteryDiagnostics;
  network: DeviceNetworkDiagnostics;
};

type BrowserBatteryManager = EventTarget & {
  charging: boolean;
  level: number;
};

type BrowserNetworkInformation = EventTarget & {
  type?: string;
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
};

type NavigatorWithDiagnostics = Navigator & {
  getBattery?: () => Promise<BrowserBatteryManager>;
  connection?: BrowserNetworkInformation;
  mozConnection?: BrowserNetworkInformation;
  webkitConnection?: BrowserNetworkInformation;
};

const unavailableBattery: DeviceBatteryDiagnostics = {
  available: false,
  percent: null,
  charging: null,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function boundedNumber(
  value: unknown,
  minimum: number,
  maximum: number,
): number | null {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value >= minimum &&
    value <= maximum
    ? value
    : null;
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function networkType(value: unknown, online: boolean): DeviceNetworkType {
  if (!online) return "offline";
  return value === "wifi" ||
    value === "cellular" ||
    value === "ethernet" ||
    value === "vpn"
    ? value
    : "unknown";
}

function normalizeNativeDiagnostics(value: unknown): DeviceDiagnostics | null {
  if (!isRecord(value)) return null;
  const battery = isRecord(value.battery) ? value.battery : {};
  const network = isRecord(value.network) ? value.network : {};
  const batteryPercent = boundedNumber(battery.percent, 0, 100);
  const online = network.online === true;
  const type = networkType(network.type, online);
  const wifiSignalPercent = boundedNumber(network.wifiSignalPercent, 0, 100);
  const estimatedDownlinkMbps = boundedNumber(
    network.estimatedDownlinkMbps,
    0,
    1_000_000,
  );
  const estimatedUplinkMbps = boundedNumber(
    network.estimatedUplinkMbps,
    0,
    1_000_000,
  );
  const rttMs = boundedNumber(network.rttMs, 0, 60_000);

  return {
    ...(value.memoryHistory ? { memoryHistory: normalizeMemoryHistory(value.memoryHistory) } : {}),
    ...(value.performance ? { performance: normalizePerformance(value.performance) } : {}),
    battery: {
      available: battery.available === true && batteryPercent !== null,
      percent:
        battery.available === true && batteryPercent !== null
          ? Math.round(batteryPercent)
          : null,
      charging:
        typeof battery.charging === "boolean" ? battery.charging : null,
    },
    network: {
      online,
      type,
      wifiSsid: type === "wifi" ? nullableString(network.wifiSsid) : null,
      wifiSignalPercent:
        type === "wifi" && wifiSignalPercent !== null
          ? Math.round(wifiSignalPercent)
          : null,
      estimatedDownlinkMbps,
      estimatedUplinkMbps,
      effectiveType: nullableString(network.effectiveType),
      rttMs: rttMs === null ? null : Math.round(rttMs),
      ...(typeof network.cellular === "object" && network.cellular !== null && "connected" in network.cellular && typeof network.cellular.connected === "boolean" ? {
        cellular: {
          connected: network.cellular.connected,
          internet: "internet" in network.cellular && typeof network.cellular.internet === "boolean" && network.cellular.connected ? network.cellular.internet : null,
          checkedAt: "checkedAt" in network.cellular && typeof network.cellular.checkedAt === "string" && Number.isFinite(Date.parse(network.cellular.checkedAt)) ? network.cellular.checkedAt : null,
        },
      } : {}),
      ...(network.sms ? { sms: normalizeSmsInbox(network.sms) } : {}),
      ...(network.mobileHardware ? { mobileHardware: normalizeMobileHardware(network.mobileHardware) } : {}),
      modemPresent: typeof network.modemPresent === "boolean" ? network.modemPresent : null,
      simInUse:
        type === "cellular"
          ? true
          : typeof network.simInUse === "boolean"
            ? network.simInUse
            : null,
    },
  };
}

function readAndroidDiagnostics(value: string): DeviceDiagnostics | null {
  try {
    return normalizeNativeDiagnostics(JSON.parse(value) as unknown);
  } catch {
    return null;
  }
}

function browserConnection(): BrowserNetworkInformation | undefined {
  const browserNavigator = navigator as NavigatorWithDiagnostics;
  return (
    browserNavigator.connection ||
    browserNavigator.mozConnection ||
    browserNavigator.webkitConnection
  );
}

async function browserBattery(): Promise<DeviceBatteryDiagnostics> {
  const getBattery = (navigator as NavigatorWithDiagnostics).getBattery;
  if (typeof getBattery !== "function") return unavailableBattery;
  try {
    const battery = await getBattery.call(navigator);
    const level = boundedNumber(battery.level, 0, 1);
    if (level === null) return unavailableBattery;
    return {
      available: true,
      percent: Math.round(level * 100),
      charging: battery.charging,
    };
  } catch {
    return unavailableBattery;
  }
}

async function browserNetwork(
  includeWifiScan = true,
): Promise<DeviceNetworkDiagnostics> {
  const connection = browserConnection();
  const online = navigator.onLine !== false;
  let type = networkType(connection?.type, online);
  let wifiSsid: string | null = null;
  let wifiSignalPercent: number | null = null;

  if (includeWifiScan && online && type !== "cellular") {
    try {
      const activeWifi = (await loadWifiNetworks()).networks.find(
        (network) => network.active,
      );
      if (activeWifi) {
        type = "wifi";
        wifiSsid = activeWifi.ssid;
        wifiSignalPercent = boundedNumber(activeWifi.signal, 0, 100);
      }
    } catch {
      // Network details are optional. The browser connection estimate below
      // still provides useful diagnostics when native Wi-Fi access is absent.
    }
  }

  return {
    online,
    type,
    wifiSsid,
    wifiSignalPercent:
      wifiSignalPercent === null ? null : Math.round(wifiSignalPercent),
    estimatedDownlinkMbps: boundedNumber(
      connection?.downlink,
      0,
      1_000_000,
    ),
    estimatedUplinkMbps: null,
    effectiveType: nullableString(connection?.effectiveType),
    rttMs: boundedNumber(connection?.rtt, 0, 60_000),
    simInUse:
      type === "cellular"
        ? true
        : type === "wifi" || type === "ethernet" || type === "offline"
          ? false
          : null,
  };
}

export async function getDeviceDiagnostics(): Promise<DeviceDiagnostics> {
  let native: DeviceDiagnostics | null = null;
  if (window.AvatarMediKiAndroid?.getDeviceDiagnostics) {
    native = readAndroidDiagnostics(
      window.AvatarMediKiAndroid.getDeviceDiagnostics(),
    );
  } else if (window.avatarmedikiShell?.diagnostics) {
    try {
      native = normalizeNativeDiagnostics(
        await window.avatarmedikiShell.diagnostics.get(),
      );
    } catch {
      native = null;
    }
  }

  const [browserBatteryState, browserNetworkState] = await Promise.all([
    browserBattery(),
    browserNetwork(
      native === null ||
        (native.network.type !== "wifi" &&
          native.network.type !== "cellular"),
    ),
  ]);
  if (!native) {
    return { battery: browserBatteryState, network: browserNetworkState };
  }

  const nativeNetwork = native.network;
  const browserHasSpecificWifi =
    browserNetworkState.type === "wifi" &&
    browserNetworkState.wifiSsid !== null;
  const nativeTypeAvailable =
    nativeNetwork.online &&
    nativeNetwork.type !== "unknown" &&
    !browserHasSpecificWifi;
  const online = nativeNetwork.online || browserNetworkState.online;
  const type = !online
    ? "offline"
    : nativeTypeAvailable
      ? nativeNetwork.type
      : browserNetworkState.type;

  return {
    ...(native.memoryHistory ? { memoryHistory: native.memoryHistory } : {}),
    ...(native.performance ? { performance: native.performance } : {}),
    // Chromium can report a synthetic full battery when no power-supply
    // service is present. Linux Electron has already read the actual sysfs.
    battery: native.battery.available || window.avatarmedikiShell?.platform === "linux"
      ? native.battery
      : browserBatteryState,
    network: {
      online,
      type,
      wifiSsid:
        type === "wifi"
          ? browserNetworkState.wifiSsid || nativeNetwork.wifiSsid
          : null,
      wifiSignalPercent:
        type === "wifi"
          ? browserNetworkState.wifiSignalPercent ??
            nativeNetwork.wifiSignalPercent
          : null,
      estimatedDownlinkMbps:
        browserNetworkState.estimatedDownlinkMbps ??
        nativeNetwork.estimatedDownlinkMbps,
      estimatedUplinkMbps:
        nativeNetwork.estimatedUplinkMbps ??
        browserNetworkState.estimatedUplinkMbps,
      effectiveType:
        browserNetworkState.effectiveType || nativeNetwork.effectiveType,
      rttMs: browserNetworkState.rttMs ?? nativeNetwork.rttMs,
      ...(nativeNetwork.cellular ? { cellular: nativeNetwork.cellular } : {}),
      modemPresent: nativeNetwork.modemPresent,
      ...(nativeNetwork.sms ? { sms: nativeNetwork.sms } : {}),
      ...(nativeNetwork.mobileHardware ? { mobileHardware: nativeNetwork.mobileHardware } : {}),
      simInUse:
        nativeNetwork.simInUse ?? browserNetworkState.simInUse,
    },
  };
}

export function subscribeToNetworkDiagnostics(
  listener: () => void,
): () => void {
  const connection = browserConnection();
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  connection?.addEventListener("change", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
    connection?.removeEventListener("change", listener);
  };
}
