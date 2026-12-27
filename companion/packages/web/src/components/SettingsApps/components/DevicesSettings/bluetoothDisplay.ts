export type BluetoothDisplayDevice = {
  address: string;
  name: string;
  audioCapable: boolean;
  paired: boolean;
  connected: boolean;
  active: boolean;
};

export function bluetoothDeviceName(device: BluetoothDisplayDevice): string {
  const name = device.name.trim();
  return name && !/^(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i.test(name)
    ? name
    : device.audioCapable
      ? "Lautsprecher ohne Gerätenamen"
      : "Unbekanntes Bluetooth-Gerät";
}

export function isSuggestedAudioDevice(device: BluetoothDisplayDevice, selected: string | null): boolean {
  return device.audioCapable || device.paired || device.connected || device.active || device.address === selected;
}

export function sortBluetoothDevices<T extends BluetoothDisplayDevice>(devices: T[]): T[] {
  return [...devices].sort((a, b) =>
    bluetoothDeviceName(a).localeCompare(bluetoothDeviceName(b), "de") || a.address.localeCompare(b.address),
  );
}
