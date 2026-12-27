function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function mediaStatus(available: unknown, devices: unknown, selected: unknown) {
  if (available === false) return "Zugriff nicht möglich";
  if (!Array.isArray(devices)) return "Nicht gemeldet";
  const ids = new Set(devices.map(item => record(item).deviceId)
    .filter(id => typeof id === "string" && id.trim()));
  if (typeof selected === "string" && selected && !ids.has(selected)) return "Auswahl nicht verfügbar";
  return ids.size ? ids.size + " erkannt" : "Nicht gemeldet";
}

function controllerStatus(controller: Record<string, unknown>) {
  const bridge = record(controller.bridge);
  const last = record(controller.lastInput);
  const input = typeof last.control === "string" &&
    ["topLeft", "topRight", "rotateClockwise", "rotateCounterClockwise", "knobPress"].includes(last.control) &&
    typeof last.timestamp === "number" && Number.isFinite(last.timestamp);
  if (input && (last.source === "keyboard" || last.source === "gamepad")) return "Eingabe empfangen";
  if (bridge.detection === "absent") return "Nicht angeschlossen";
  if (bridge.permission === "required") return "Freigabe erforderlich";
  if (input && last.source === "native") return "Eingabe empfangen";
  if (bridge.devicePresent === true) return "Gerät erkannt";
  return controller.available === true ? "Eingabe noch nicht geprüft" : "Nicht gemeldet";
}

export function capabilityReport(input: unknown) {
  const state = record(input);
  const camera = record(state.camera);
  const audio = record(state.audioDevices);
  const controller = record(state.controller);
  return {
    Kamera: mediaStatus(camera.available, camera.devices, camera.selectedDeviceId),
    Mikrofon: mediaStatus(audio.available, audio.inputs, audio.selectedInputId),
    Lautsprecher: mediaStatus(audio.available, audio.outputs, audio.selectedOutputId),
    "Externe Tasten": controllerStatus(controller),
  };
}
