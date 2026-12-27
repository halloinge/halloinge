const CAMERA_STORAGE_KEY = "avatarmediki.camera.deviceId";
export const CAMERA_SELECTION_EVENT = "avatarmediki:camera-selection";

export type CameraState = {
  available: boolean;
  selectedDeviceId: string | null;
  devices: { deviceId: string; label: string }[];
  message: string | null;
};

export function readSelectedCamera(): string | null {
  try {
    return window.localStorage.getItem(CAMERA_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

// A missing configured camera must fail visibly instead of using another view.
export function preferredCameraConstraints(
  defaults: MediaTrackConstraints = {}
): MediaTrackConstraints {
  const deviceId = readSelectedCamera();
  if (!deviceId) return defaults;
  const constraints = { ...defaults, deviceId: { exact: deviceId } };
  delete constraints.facingMode;
  return constraints;
}

export async function getCameraState(): Promise<CameraState> {
  const selectedDeviceId = readSelectedCamera();
  try {
    if (!navigator.mediaDevices?.enumerateDevices) {
      throw new Error("Kamerazugriff ist auf diesem Gerät nicht verfügbar.");
    }
    const inputs = (await navigator.mediaDevices.enumerateDevices()).filter(
      (device) => device.kind === "videoinput" && device.deviceId
    );
    const devices = inputs.slice(0, 32).map((device, index) => ({
      deviceId: device.deviceId,
      label: device.label || `Kamera ${index + 1}`,
    }));
    return {
      available: true,
      selectedDeviceId,
      devices,
      message:
        devices.length === 0
          ? "Keine Kamera verfügbar. Prüfe den Anschluss und erlaube den Kamerazugriff auf dem Gerät."
          : selectedDeviceId &&
            !devices.some((device) => device.deviceId === selectedDeviceId)
          ? "Die ausgewählte Kamera ist derzeit nicht verfügbar. Schließe sie an oder wähle eine andere Kamera."
          : null,
    };
  } catch (error) {
    return {
      available: false,
      selectedDeviceId,
      devices: [],
      message:
        error instanceof Error
          ? error.message
          : "Die Kameras konnten nicht gelesen werden.",
    };
  }
}

export async function selectCamera(
  deviceId: string | null
): Promise<CameraState> {
  const state = await getCameraState();
  if (!state.available)
    throw new Error(state.message || "Kamerazugriff ist nicht verfügbar.");
  if (
    deviceId !== null &&
    !state.devices.some((device) => device.deviceId === deviceId)
  ) {
    throw new Error(
      "Diese Kamera ist nicht mehr verfügbar. Aktualisiere die Kameraliste."
    );
  }
  try {
    if (deviceId) window.localStorage.setItem(CAMERA_STORAGE_KEY, deviceId);
    else window.localStorage.removeItem(CAMERA_STORAGE_KEY);
  } catch {
    throw new Error(
      "Die Kameraauswahl konnte auf dem Gerät nicht gespeichert werden."
    );
  }
  window.dispatchEvent(new Event(CAMERA_SELECTION_EVENT));
  return getCameraState();
}
