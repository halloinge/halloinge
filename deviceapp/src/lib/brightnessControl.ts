const LOCAL_DEVICE_HELPER_BASE_URL = "http://127.0.0.1:17837/v1";
const LOCAL_DEVICE_HELPER_TIMEOUT_MS = 12_000;

export const SCREEN_BRIGHTNESS_CHANGED_EVENT =
  "avatarmediki:screen-brightness-changed";

export type BrightnessController =
  | "electron-linux-backlight"
  | "electron-windows-wmi"
  | "electron-macos-brightness"
  | "android-window"
  | "windows-helper"
  | "unsupported";

export type BrightnessResult = {
  available: boolean;
  percent: number | null;
  controller: BrightnessController;
  message?: string;
};

type NativeBrightnessResult = {
  available: boolean;
  percent: number | null;
  controller:
    | "linux-backlight"
    | "windows-wmi"
    | "macos-brightness"
    | "android-window"
    | "unsupported";
  message?: string;
};

type FetchWithLocalAddressSpace = RequestInit & {
  targetAddressSpace?: "local";
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function normalizedPercent(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 100
    ? Math.round(value)
    : null;
}

function isWindowsBrowser(): boolean {
  const userAgentData = navigator as Navigator & {
    userAgentData?: { platform?: string };
  };
  return /windows/i.test(
    userAgentData.userAgentData?.platform || navigator.userAgent,
  );
}

function brightnessController(
  controller: NativeBrightnessResult["controller"],
): BrightnessController {
  if (controller === "linux-backlight") return "electron-linux-backlight";
  if (controller === "windows-wmi") return "electron-windows-wmi";
  if (controller === "macos-brightness") return "electron-macos-brightness";
  if (controller === "android-window") return "android-window";
  return "unsupported";
}

function normalizeNativeResult(value: unknown): BrightnessResult {
  if (!isRecord(value)) {
    return {
      available: false,
      percent: null,
      controller: "unsupported",
      message: "Die native Helligkeitssteuerung lieferte keine gültige Antwort.",
    };
  }
  const nativeController =
    value.controller === "linux-backlight" ||
    value.controller === "windows-wmi" ||
    value.controller === "macos-brightness" ||
    value.controller === "android-window"
      ? value.controller
      : "unsupported";
  const percent = normalizedPercent(value.percent);
  return {
    available: value.available === true && percent !== null,
    percent,
    controller: brightnessController(nativeController),
    ...(typeof value.message === "string" && value.message.trim()
      ? { message: value.message.trim() }
      : {}),
  };
}

function readAndroidBrightness(value: string): BrightnessResult {
  try {
    return normalizeNativeResult(JSON.parse(value) as unknown);
  } catch {
    return {
      available: false,
      percent: null,
      controller: "android-window",
      message: "Die Android-Helligkeitssteuerung lieferte keine gültige Antwort.",
    };
  }
}

async function readPayload(response: Response): Promise<Record<string, unknown>> {
  const payload: unknown = await response.json().catch(() => ({}));
  return isRecord(payload) ? payload : {};
}

function payloadError(payload: Record<string, unknown>, fallback: string): Error {
  const message = payload.message || payload.error;
  return new Error(typeof message === "string" && message ? message : fallback);
}

async function localDeviceHelperFetch(
  pathname: string,
  init: RequestInit = {},
): Promise<Response> {
  const controller = new AbortController();
  const timeout = window.setTimeout(
    () => controller.abort(),
    LOCAL_DEVICE_HELPER_TIMEOUT_MS,
  );
  try {
    const options: FetchWithLocalAddressSpace = {
      ...init,
      cache: "no-store",
      signal: controller.signal,
      targetAddressSpace: "local",
    };
    return await fetch(`${LOCAL_DEVICE_HELPER_BASE_URL}${pathname}`, options);
  } finally {
    window.clearTimeout(timeout);
  }
}

async function getWindowsBrightness(): Promise<BrightnessResult> {
  const response = await localDeviceHelperFetch("/brightness");
  const payload = await readPayload(response);
  if (!response.ok) {
    throw payloadError(
      payload,
      "Die Windows-Bildschirmhelligkeit ist nicht verfügbar.",
    );
  }
  const percent = normalizedPercent(payload.percent);
  if (percent === null) {
    throw new Error("Der Windows-Geräte-Helper lieferte keinen Helligkeitswert.");
  }
  return {
    available: true,
    percent,
    controller: "windows-helper",
  };
}

async function setWindowsBrightness(percent: number): Promise<BrightnessResult> {
  const response = await localDeviceHelperFetch("/brightness", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ percent }),
  });
  const payload = await readPayload(response);
  if (!response.ok) {
    throw payloadError(
      payload,
      "Die Windows-Bildschirmhelligkeit konnte nicht geändert werden.",
    );
  }
  const appliedPercent = normalizedPercent(payload.percent);
  if (appliedPercent === null) {
    throw new Error("Der Windows-Geräte-Helper bestätigte keinen Helligkeitswert.");
  }
  return {
    available: true,
    percent: appliedPercent,
    controller: "windows-helper",
  };
}

function notifyBrightnessChanged(result: BrightnessResult): void {
  window.dispatchEvent(
    new CustomEvent<BrightnessResult>(SCREEN_BRIGHTNESS_CHANGED_EVENT, {
      detail: result,
    }),
  );
}

export async function getScreenBrightness(): Promise<BrightnessResult> {
  if (window.avatarmedikiShell?.brightness) {
    return normalizeNativeResult(
      await window.avatarmedikiShell.brightness.get(),
    );
  }

  if (window.AvatarMediKiAndroid) {
    return readAndroidBrightness(window.AvatarMediKiAndroid.getBrightness());
  }

  if (isWindowsBrowser()) {
    try {
      return await getWindowsBrightness();
    } catch (error) {
      return {
        available: false,
        percent: null,
        controller: "windows-helper",
        message:
          error instanceof Error
            ? error.message
            : "Der lokale Windows-Geräte-Helper ist nicht erreichbar.",
      };
    }
  }

  return {
    available: false,
    percent: null,
    controller: "unsupported",
    message:
      "Native Helligkeitssteuerung ist nur in der Desktop-App, Android-App oder im Windows-Kiosk verfügbar.",
  };
}

export async function setScreenBrightness(
  value: number,
): Promise<BrightnessResult> {
  const percent = normalizedPercent(value);
  if (percent === null) {
    throw new Error("Die Bildschirmhelligkeit muss zwischen 0 und 100 liegen.");
  }

  let result: BrightnessResult;
  if (window.avatarmedikiShell?.brightness) {
    result = normalizeNativeResult(
      await window.avatarmedikiShell.brightness.set(percent),
    );
  } else if (window.AvatarMediKiAndroid) {
    result = readAndroidBrightness(
      window.AvatarMediKiAndroid.setBrightness(percent),
    );
  } else if (isWindowsBrowser()) {
    result = await setWindowsBrightness(percent);
  } else {
    throw new Error(
      "Native Helligkeitssteuerung ist auf diesem Gerät nicht verfügbar.",
    );
  }

  if (!result.available || result.percent === null) {
    throw new Error(
      result.message || "Die Bildschirmhelligkeit konnte nicht geändert werden.",
    );
  }
  notifyBrightnessChanged(result);
  return result;
}

export function subscribeToScreenBrightness(
  listener: (result: BrightnessResult) => void,
): () => void {
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<BrightnessResult>).detail;
    if (detail) listener(detail);
  };
  window.addEventListener(SCREEN_BRIGHTNESS_CHANGED_EVENT, handler);
  return () => window.removeEventListener(SCREEN_BRIGHTNESS_CHANGED_EVENT, handler);
}
