import { normalizeSmsInbox, type SmsInbox } from "./smsInbox";
import { normalizeMobileHardware, type MobileHardware } from "./mobileHardware";
export type RemoteBatteryDiagnostics = {
  available: boolean;
  percent: number | null;
  charging: boolean | null;
};

export type RemoteNetworkDiagnostics = {
  available: boolean;
  online: boolean;
  type: "wifi" | "cellular" | "ethernet" | "vpn" | "unknown" | "offline";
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

export type RemoteDeviceDiagnostics = {
  battery: RemoteBatteryDiagnostics;
  network: RemoteNetworkDiagnostics;
};

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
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

export function remoteDeviceDiagnostics(
  state: Record<string, unknown> | null | undefined,
): RemoteDeviceDiagnostics {
  const battery = record(state?.battery);
  const network = record(state?.network);
  const cellular = record(network?.cellular);
  const percent = boundedNumber(battery?.percent, 0, 100);
  const type =
    network?.type === "wifi" ||
    network?.type === "cellular" ||
    network?.type === "ethernet" ||
    network?.type === "vpn" ||
    network?.type === "offline"
      ? network.type
      : "unknown";

  return {
    battery: {
      available: battery?.available === true && percent !== null,
      percent:
        battery?.available === true && percent !== null
          ? Math.round(percent)
          : null,
      charging:
        typeof battery?.charging === "boolean" ? battery.charging : null,
    },
    network: {
      available: network !== null,
      online: network?.online === true,
      type,
      wifiSsid: type === "wifi" ? nullableString(network?.wifiSsid) : null,
      wifiSignalPercent:
        type === "wifi"
          ? boundedNumber(network?.wifiSignalPercent, 0, 100)
          : null,
      estimatedDownlinkMbps: boundedNumber(
        network?.estimatedDownlinkMbps,
        0,
        1_000_000,
      ),
      estimatedUplinkMbps: boundedNumber(
        network?.estimatedUplinkMbps,
        0,
        1_000_000,
      ),
      effectiveType: nullableString(network?.effectiveType),
      rttMs: boundedNumber(network?.rttMs, 0, 60_000),
      ...(cellular && typeof cellular.connected === "boolean" ? {
        cellular: {
          connected: cellular.connected,
          internet: typeof cellular.internet === "boolean" && cellular.connected ? cellular.internet : null,
          checkedAt: typeof cellular.checkedAt === "string" && Number.isFinite(Date.parse(cellular.checkedAt)) ? cellular.checkedAt : null,
        },
      } : {}),
      ...(network?.sms ? { sms: normalizeSmsInbox(network.sms) } : {}),
      ...(network?.mobileHardware ? { mobileHardware: normalizeMobileHardware(network.mobileHardware) } : {}),
      modemPresent: typeof network?.modemPresent === "boolean" ? network?.modemPresent : null,
      simInUse:
        type === "cellular"
          ? true
          : typeof network?.simInUse === "boolean"
            ? network.simInUse
            : null,
    },
  };
}

export function cellularDisplay(network: RemoteNetworkDiagnostics, online: boolean, now = Date.now()) {
  if (!online) return { title: "Gerät offline", detail: "Der Mobilfunkstatus kann gerade nicht geprüft werden." };
  if (!network.available) return { title: "Nicht verfügbar", detail: "Das Gerät meldet noch keine Mobilfunkdaten." };
  const cellular = network.cellular;
  if (!cellular) return {
    title: network.simInUse ? "Aktiv genutzt" : "Ersatzstatus unbekannt",
    detail: network.simInUse ? "Die Hauptverbindung läuft über Mobilfunk. Ein separater Internettest liegt nicht vor."
      : "Das Gerät meldet noch nicht, ob Mobilfunk als Ersatz bereitsteht. Dafür ist ein Geräte-Update erforderlich.",
  };
  if (!cellular.connected) return { title: "Nicht verbunden", detail: "Es besteht keine Mobilfunkverbindung. Ob eine SIM eingelegt ist, lässt sich daraus nicht erkennen." };
  const timestamp = cellular.checkedAt ? Date.parse(cellular.checkedAt) : NaN;
  const fresh = Number.isFinite(timestamp) && now - timestamp >= -60_000 && now - timestamp < 360_000;
  if (!fresh || cellular.internet === null) return { title: "Mobilfunk verbunden", detail: "Die Verbindung besteht, aber der Internetzugang ist noch nicht bestätigt." };
  if (!cellular.internet) return { title: "Internet nicht bestätigt", detail: "Mobilfunk ist verbunden, aber die Device-App war darüber bei der letzten Prüfung nicht erreichbar." };
  return network.simInUse ? { title: "Aktiv genutzt", detail: "Die Internetverbindung läuft über Mobilfunk. Der Internettest war erfolgreich." }
    : { title: "Als Ersatz bereit", detail: network.type === "wifi"
      ? "Mobilfunk ist verbunden und geprüft. Aktuell wird WLAN bevorzugt."
      : "Mobilfunk ist verbunden und geprüft. Aktuell wird eine andere Hauptverbindung verwendet." };
}

export function modemDisplay(network: RemoteNetworkDiagnostics) {
  if (network.modemPresent === true || network.type === "cellular" || network.cellular?.connected) {
    return { title: "Vorhanden", detail: "Mobilfunkmodem erkannt. Ob eine SIM eingelegt und nutzbar ist, wird damit nicht geprüft." };
  }
  if (network.modemPresent === false) {
    return { title: "Nicht erkannt", detail: "Das Betriebssystem meldet kein Mobilfunkmodem." };
  }
  return { title: "Unbekannt", detail: "Das Gerät meldet noch keine Modem-Erkennung. Gegebenenfalls ist ein Geräte-Update erforderlich." };
}
