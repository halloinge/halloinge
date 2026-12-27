import { pairedDeviceHeaders } from "./devicePairing";
import { normalizeNetworks, type WifiNetwork } from "./wifiNetworks";

const LOCAL_WIFI_HELPER_BASE_URL = "http://127.0.0.1:17837/v1";
const LOCAL_WIFI_HELPER_TIMEOUT_MS = 12_000;

export type WifiConnectInput = {
  ssid: string;
  identity?: string;
  passphrase?: string;
  security?: string;
  authentication?: string;
  encryption?: string;
};

export type WifiNetworksResult = {
  networks: WifiNetwork[];
  mock: boolean;
  controller: "electron-windows" | "electron-linux" | "network-manager" | "windows-helper";
};

export type WifiConnectResult = {
  mock: boolean;
  controller: "electron-windows" | "electron-linux" | "network-manager" | "windows-helper";
};

type FetchWithLocalAddressSpace = RequestInit & {
  targetAddressSpace?: "local";
};

class LocalWifiHelperResponseError extends Error {}

function isWindowsBrowser(): boolean {
  const userAgentData = navigator as Navigator & {
    userAgentData?: { platform?: string };
  };
  return /windows/i.test(
    userAgentData.userAgentData?.platform || navigator.userAgent,
  );
}

async function readPayload(response: Response): Promise<Record<string, unknown>> {
  const payload: unknown = await response.json().catch(() => ({}));
  return payload && typeof payload === "object"
    ? (payload as Record<string, unknown>)
    : {};
}

function responseError(
  payload: Record<string, unknown>,
  fallback: string,
): Error {
  const message = payload.message || payload.error;
  return new Error(typeof message === "string" && message ? message : fallback);
}

async function localHelperFetch(
  pathname: string,
  init: RequestInit = {},
): Promise<Response> {
  const controller = new AbortController();
  const timeout = window.setTimeout(
    () => controller.abort(),
    LOCAL_WIFI_HELPER_TIMEOUT_MS,
  );
  try {
    const options: FetchWithLocalAddressSpace = {
      ...init,
      cache: "no-store",
      signal: controller.signal,
      targetAddressSpace: "local",
    };
    return await fetch(`${LOCAL_WIFI_HELPER_BASE_URL}${pathname}`, options);
  } finally {
    window.clearTimeout(timeout);
  }
}

async function sameOriginNetworks(): Promise<WifiNetworksResult> {
  const response = await fetch("/api/wifi/networks", { cache: "no-store", headers: pairedDeviceHeaders() });
  const payload = await readPayload(response);
  if (!response.ok) {
    throw responseError(payload, "Netzwerksuche fehlgeschlagen");
  }
  return {
    networks: normalizeNetworks(payload),
    mock: payload.mock === true,
    controller: "network-manager",
  };
}

async function localWindowsNetworks(): Promise<WifiNetworksResult> {
  const response = await localHelperFetch("/networks");
  const payload = await readPayload(response);
  if (!response.ok) {
    const error = responseError(payload, "Windows-Netzwerksuche fehlgeschlagen");
    throw new LocalWifiHelperResponseError(error.message);
  }
  return {
    networks: normalizeNetworks(payload),
    mock: false,
    controller: "windows-helper",
  };
}

export async function loadWifiNetworks(): Promise<WifiNetworksResult> {
  if (window.avatarmedikiShell?.wifi) {
    const payload = await window.avatarmedikiShell.wifi.scan();
    return {
      networks: normalizeNetworks(payload),
      mock: false,
      controller: window.avatarmedikiShell.platform === "linux" ? "electron-linux" : "electron-windows",
    };
  }
  if (!isWindowsBrowser()) return sameOriginNetworks();

  try {
    return await localWindowsNetworks();
  } catch (helperError) {
    if (helperError instanceof LocalWifiHelperResponseError) {
      throw helperError;
    }
    try {
      return await sameOriginNetworks();
    } catch {
      const detail =
        helperError instanceof Error && helperError.name !== "AbortError"
          ? ` (${helperError.message})`
          : "";
      throw new Error(
        `Der lokale Windows-WLAN-Helfer ist nicht erreichbar. Bitte Hallo Inge mit Start-OMAT-Kiosk.cmd starten${detail}`,
      );
    }
  }
}

async function sameOriginConnect(
  input: WifiConnectInput,
): Promise<WifiConnectResult> {
  const response = await fetch("/api/wifi/connect", {
    method: "POST",
    headers: pairedDeviceHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(input),
  });
  const payload = await readPayload(response);
  if (!response.ok) {
    throw responseError(payload, "Verbindung fehlgeschlagen");
  }
  return {
    mock: payload.mock === true,
    controller: "network-manager",
  };
}

async function localWindowsConnect(
  input: WifiConnectInput,
): Promise<WifiConnectResult> {
  const response = await localHelperFetch("/connect", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = await readPayload(response);
  if (!response.ok) {
    const error = responseError(payload, "Windows-Verbindung fehlgeschlagen");
    throw new LocalWifiHelperResponseError(error.message);
  }
  return { mock: false, controller: "windows-helper" };
}

export async function connectWifi(
  input: WifiConnectInput,
): Promise<WifiConnectResult> {
  if (window.avatarmedikiShell?.wifi) {
    await window.avatarmedikiShell.wifi.connect(input);
    return {
      mock: false,
      controller: window.avatarmedikiShell.platform === "linux" ? "electron-linux" : "electron-windows",
    };
  }
  if (!isWindowsBrowser()) return sameOriginConnect(input);

  try {
    return await localWindowsConnect(input);
  } catch (helperError) {
    if (helperError instanceof LocalWifiHelperResponseError) {
      throw helperError;
    }
    try {
      return await sameOriginConnect(input);
    } catch {
      const detail =
        helperError instanceof Error && helperError.name !== "AbortError"
          ? ` (${helperError.message})`
          : "";
      throw new Error(
        `Der lokale Windows-WLAN-Helfer ist nicht erreichbar. Bitte Hallo Inge mit Start-OMAT-Kiosk.cmd starten${detail}`,
      );
    }
  }
}
