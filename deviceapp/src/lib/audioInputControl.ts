export type MicrophoneBoost = {
  id: string;
  label: string;
  currentDb: number | null;
  optionsDb: number[];
};
export type AudioInputState = {
  supported: boolean;
  controls: MicrophoneBoost[];
  message: string | null;
};

export function normalizeAudioInputState(value: unknown): AudioInputState {
  if (!value || typeof value !== "object")
    throw new Error("Ungültige Mikrofonantwort.");
  const state = value as Record<string, unknown>;
  if (typeof state.supported !== "boolean" || !Array.isArray(state.controls))
    throw new Error("Ungültige Mikrofonantwort.");
  const controls: MicrophoneBoost[] = [];
  for (const entry of state.controls.slice(0, 32)) {
    if (!entry || typeof entry !== "object") continue;
    const control = entry as Record<string, unknown>;
    if (
      typeof control.id !== "string" ||
      !control.id ||
      control.id.length > 512 ||
      typeof control.label !== "string" ||
      !Array.isArray(control.optionsDb)
    )
      continue;
    const optionsDb = [
      ...new Set(
        control.optionsDb.filter(
          (db): db is number =>
            typeof db === "number" && Number.isFinite(db) && db >= 0 && db <= 30
        )
      ),
    ].sort((a, b) => a - b);
    if (!optionsDb.length) continue;
    controls.push({
      id: control.id,
      label: control.label.slice(0, 160),
      optionsDb,
      currentDb:
        typeof control.currentDb === "number" &&
        Number.isFinite(control.currentDb)
          ? control.currentDb
          : null,
    });
  }
  return {
    supported: state.supported && controls.length > 0,
    controls,
    message: typeof state.message === "string" ? state.message : null,
  };
}

export async function getAudioInputState(): Promise<AudioInputState> {
  if (!window.avatarmedikiShell?.audioInput)
    return {
      supported: false,
      controls: [],
      message:
        "Hardwareverstärkung ist nur in einer unterstützten, aktuellen Geräte-App verfügbar. Die Sprachwerte oben funktionieren auch im Browser.",
    };
  return normalizeAudioInputState(
    await window.avatarmedikiShell.audioInput.get()
  );
}

export async function setMicrophoneBoost(
  id: string,
  db: number
): Promise<AudioInputState> {
  const bridge = window.avatarmedikiShell?.audioInput;
  if (!bridge)
    throw new Error(
      "Hardwareverstärkung ist auf diesem Gerät nicht verfügbar."
    );
  return normalizeAudioInputState(await bridge.setBoost({ id, db }));
}
