export type BluetoothAudioDevice = {
  address: string;
  name: string;
  paired: boolean;
  trusted: boolean;
  connected: boolean;
  audioCapable: boolean;
  active: boolean;
};

export type AudioOutputState = {
  available: boolean;
  controller: "electron-linux-bluez-pulseaudio" | "unsupported";
  selectedDeviceAddress: string | null;
  activeDeviceAddress: string | null;
  devices: BluetoothAudioDevice[];
  message?: string;
};

const BLUETOOTH_ADDRESS = /^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function address(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toUpperCase();
  return BLUETOOTH_ADDRESS.test(normalized) ? normalized : null;
}

function normalizeDevice(value: unknown): BluetoothAudioDevice | null {
  if (!isRecord(value)) return null;
  const normalizedAddress = address(value.address);
  if (!normalizedAddress) return null;
  const name =
    typeof value.name === "string" && value.name.trim()
      ? value.name.trim().slice(0, 120)
      : normalizedAddress;
  return {
    address: normalizedAddress,
    name,
    paired: value.paired === true,
    trusted: value.trusted === true,
    connected: value.connected === true,
    audioCapable: value.audioCapable === true,
    active: value.active === true,
  };
}

function unavailable(message: string): AudioOutputState {
  return {
    available: false,
    controller: "unsupported",
    selectedDeviceAddress: null,
    activeDeviceAddress: null,
    devices: [],
    message,
  };
}

export function normalizeAudioOutputState(value: unknown): AudioOutputState {
  if (!isRecord(value)) {
    return unavailable(
      "Die native Audioausgabesteuerung lieferte keine gültige Antwort.",
    );
  }
  const selectedDeviceAddress = address(value.selectedDeviceAddress);
  const activeDeviceAddress = address(value.activeDeviceAddress);
  const devices = Array.isArray(value.devices)
    ? value.devices
        .map(normalizeDevice)
        .filter((device): device is BluetoothAudioDevice => device !== null)
        .slice(0, 40)
    : [];
  return {
    available: value.available === true,
    controller:
      value.controller === "linux-bluez-pulseaudio"
        ? "electron-linux-bluez-pulseaudio"
        : "unsupported",
    selectedDeviceAddress,
    activeDeviceAddress,
    devices,
    ...(typeof value.message === "string" && value.message.trim()
      ? { message: value.message.trim().slice(0, 240) }
      : {}),
  };
}

export async function getAudioOutputState(): Promise<AudioOutputState> {
  if (!window.avatarmedikiShell?.audioOutput) {
    return unavailable(
      "Bluetooth-Audioausgänge sind nur auf dem Raspberry Pi in der Device App verfügbar.",
    );
  }
  return normalizeAudioOutputState(
    await window.avatarmedikiShell.audioOutput.get(),
  );
}

export async function scanAudioOutputs(): Promise<AudioOutputState> {
  if (!window.avatarmedikiShell?.audioOutput) {
    throw new Error("Die Bluetooth-Suche ist auf diesem Gerät nicht verfügbar.");
  }
  return normalizeAudioOutputState(
    await window.avatarmedikiShell.audioOutput.scan(),
  );
}

export async function selectAudioOutput(
  target: "internal" | string,
): Promise<AudioOutputState> {
  if (!window.avatarmedikiShell?.audioOutput) {
    throw new Error("Die Audioauswahl ist auf diesem Gerät nicht verfügbar.");
  }
  return normalizeAudioOutputState(
    await window.avatarmedikiShell.audioOutput.select(target),
  );
}

export async function disconnectAudioOutput(
  bluetoothAddress: string,
): Promise<AudioOutputState> {
  if (!window.avatarmedikiShell?.audioOutput) {
    throw new Error(
      "Die Bluetooth-Verbindung ist auf diesem Gerät nicht verfügbar.",
    );
  }
  return normalizeAudioOutputState(
    await window.avatarmedikiShell.audioOutput.disconnect(bluetoothAddress),
  );
}
