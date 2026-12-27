export type AudioDevice = { deviceId: string; label: string };
export type AudioDevicesState = {
  available: boolean;
  outputSelectionAvailable: boolean;
  inputs: AudioDevice[];
  outputs: AudioDevice[];
  selectedInputId: string;
  selectedOutputId: string;
  message: string | null;
};

export async function getAudioDevices(
  selectedInputId = "",
  selectedOutputId = ""
): Promise<AudioDevicesState> {
  const state: AudioDevicesState = {
    available: false,
    outputSelectionAvailable:
      typeof HTMLMediaElement !== "undefined" &&
      "setSinkId" in HTMLMediaElement.prototype &&
      typeof AudioContext !== "undefined" &&
      "setSinkId" in AudioContext.prototype,
    inputs: [],
    outputs: [],
    selectedInputId,
    selectedOutputId,
    message: null,
  };
  try {
    if (!navigator.mediaDevices?.enumerateDevices)
      throw new Error("Kein Audiozugriff verfügbar.");
    const devices = await navigator.mediaDevices.enumerateDevices();
    const list = (kind: MediaDeviceKind, label: string) =>
      devices
        .filter((d) => d.kind === kind && d.deviceId)
        .slice(0, 32)
        .map((d, i) => ({
          deviceId: d.deviceId,
          label: d.label || `${label} ${i + 1}`,
        }));
    state.available = true;
    state.inputs = list("audioinput", "Mikrofon");
    state.outputs = list("audiooutput", "Lautsprecher");
    if (!state.inputs.length)
      state.message =
        "Keine Mikrofone gemeldet. Starte den Audiotest auf dem Gerät, um den Mikrofonzugriff zu erlauben.";
    else if (
      selectedInputId &&
      !state.inputs.some((d) => d.deviceId === selectedInputId)
    )
      state.message =
        "Das ausgewählte Mikrofon ist nicht verfügbar. Bitte wähle ein angeschlossenes Mikrofon.";
    else if (
      selectedOutputId &&
      !state.outputs.some((d) => d.deviceId === selectedOutputId)
    )
      state.message =
        "Der ausgewählte Lautsprecher ist nicht verfügbar. Bitte wähle einen angeschlossenen Lautsprecher.";
  } catch {
    state.message =
      "Audiogeräte können nicht gelesen werden. Bitte prüfe den Mikrofonzugriff auf dem Gerät.";
  }
  return state;
}

export async function validateAudioSelection(
  kind: "input" | "output",
  deviceId: string
) {
  const state = await getAudioDevices();
  if (
    !state.available ||
    (kind === "output" && !state.outputSelectionAvailable)
  )
    throw new Error("Diese Audioauswahl wird auf dem Gerät nicht unterstützt.");
  if (
    deviceId &&
    !(kind === "input" ? state.inputs : state.outputs).some(
      (d) => d.deviceId === deviceId
    )
  )
    throw new Error(
      "Dieses Audiogerät ist nicht mehr verfügbar. Bitte aktualisiere die Geräteliste."
    );
}

type AudioSink = { setSinkId?: (id: string) => Promise<void> };
export async function applyAudioOutput(
  target: AudioSink | AudioContext | HTMLMediaElement,
  deviceId = ""
) {
  const sink = target as AudioSink;
  if (sink.setSinkId) await sink.setSinkId(deviceId);
  else if (deviceId)
    throw new Error(
      "Die Lautsprecherauswahl wird in diesem Browser nicht unterstützt."
    );
}

// A perceptual display level, not a calibrated sound-pressure measurement.
export function audioLevel(samples: Float32Array): number {
  if (!samples.length) return 0;
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  const rms = Math.sqrt(sum / samples.length);
  return Math.min(1, Math.max(0, (20 * Math.log10(rms || 1e-6) + 60) / 60));
}
