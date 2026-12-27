import { describe, expect, it } from "vitest";
import { bluetoothDeviceName, isSuggestedAudioDevice, sortBluetoothDevices } from "../../src/components/SettingsApps/components/DevicesSettings/bluetoothDisplay";

const unknown = { address: "AA:BB:CC:DD:EE:FF", name: "AA-BB-CC-DD-EE-FF", audioCapable: false, paired: false, connected: false, active: false };
describe("Bluetooth device identification", () => {
  it("keeps real names and gives unnamed devices an honest label", () => {
    expect(bluetoothDeviceName({ ...unknown, name: "Sonos Roam 2" })).toBe("Sonos Roam 2");
    for (const name of [unknown.address, unknown.name, ""]) {
      expect(bluetoothDeviceName({ ...unknown, name })).toBe("Unbekanntes Bluetooth-Gerät");
    }
    expect(bluetoothDeviceName({ ...unknown, audioCapable: true })).toBe("Lautsprecher ohne Gerätenamen");
  });
  it("keeps selected, paired and connected devices visible even before audio discovery", () => {
    expect(isSuggestedAudioDevice(unknown, null)).toBe(false);
    expect(isSuggestedAudioDevice(unknown, unknown.address)).toBe(true);
    for (const flag of ["audioCapable", "paired", "connected", "active"]) {
      expect(isSuggestedAudioDevice({ ...unknown, [flag]: true }, null)).toBe(true);
    }
  });
  it("orders names consistently and distinguishes duplicates by address without mutating input", () => {
    const devices = [{ ...unknown, name: "Sonos", address: "BB:BB:CC:DD:EE:FF" }, { ...unknown, name: "Sonos" }, { ...unknown, name: "Bose" }];
    expect(sortBluetoothDevices(devices)).toEqual([devices[2], devices[1], devices[0]]);
    expect(devices[0].address).toBe("BB:BB:CC:DD:EE:FF");
  });
});
