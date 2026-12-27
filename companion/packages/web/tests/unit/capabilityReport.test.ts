import { expect, test } from "vitest";
import { capabilityReport } from "components/SettingsApps/components/DeviceDiagnostics/capabilityReport";

test("device diagnostics distinguish reported hardware and actual external input", () => {
  expect(capabilityReport(null).Kamera).toBe("Nicht gemeldet");
  expect(capabilityReport({ controller: { available: true } })["Externe Tasten"]).toBe("Eingabe noch nicht geprüft");
  expect(capabilityReport({
    controller: { lastInput: { action: "select", control: "topRight", timestamp: 100, source: "gamepad" } },
    audioDevices: { available: true, inputs: [{ deviceId: "mic" }], outputs: [] },
    camera: { available: true, devices: [{ deviceId: "front" }, { deviceId: "rear" }] },
  })).toEqual({ Kamera: "2 erkannt", Mikrofon: "1 erkannt", Lautsprecher: "Nicht gemeldet",
    "Externe Tasten": "Eingabe empfangen" });
});

test("a missing selected device or disconnected controller is not reported as working", () => {
  expect(capabilityReport({
    camera: { available: false, devices: [] },
    audioDevices: { available: true, inputs: [{ deviceId: "new" }], selectedInputId: "old",
      outputs: [null, {}, { deviceId: "speaker" }, { deviceId: "speaker" }] },
    controller: { available: true, bridge: { detection: "absent" },
      lastInput: { source: "native", control: "knobPress", timestamp: 100 } },
  })).toEqual({ Kamera: "Zugriff nicht möglich", Mikrofon: "Auswahl nicht verfügbar",
    Lautsprecher: "1 erkannt", "Externe Tasten": "Nicht angeschlossen" });
});

test("availability reflects a reported controller, permission or a valid input event", () => {
  const input = (bridge: unknown, lastInput?: unknown) =>
    capabilityReport({ controller: { bridge, lastInput } })["Externe Tasten"];
  expect(input({ devicePresent: true })).toBe("Gerät erkannt");
  expect(input({ devicePresent: true, permission: "required" })).toBe("Freigabe erforderlich");
  expect(input({}, { control: "topLeft", source: "native", timestamp: 10 })).toBe("Eingabe empfangen");
  expect(input({}, { control: "unknown", source: "keyboard", timestamp: 10 })).toBe("Nicht gemeldet");
});
