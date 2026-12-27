export type DeviceCommand = {
  id: string;
  type:
    | "gait.open"
    | "gait.prepare"
    | "gait.start"
    | "gait.stop"
    | "gait.cancel"
    | "gait.marker"
    | "scenario.start"
    | "scenario.intake.confirm"
    | "maintenance.open"
    | "screen.blank"
    | "volume.set"
    | "volume.mute"
    | "brightness.set"
    | "wifi.scan"
    | "wifi.mode"
    | "wifi.connect"
    | "camera.list"
    | "camera.select"
    | "audio.devices.list"
    | "audio.input.select"
    | "audio.speaker.select"
    | "bluetooth.scan"
    | "bluetooth.manage"
    | "audio.output.scan"
    | "audio.output.select"
    | "audio.output.disconnect";
  payload?: unknown;
};

export type DeviceCommandResult = {
  deviceId: string;
  commandId: string;
  status: "applied" | "failed";
  error?: string;
};

type CommandEnvelope = {
  type: "command";
  deviceId: string;
  command: DeviceCommand;
};

type PendingCommand = {
  deviceId: string;
  resolve: (result: DeviceCommandResult) => void;
  reject: (error: Error) => void;
  timeout: number;
};

const COMMAND_TIMEOUT_MS = 15_000;
const AUDIO_OUTPUT_COMMAND_TIMEOUT_MS = 120_000;
const pendingCommands = new Map<string, PendingCommand>();
let activeSender: ((message: CommandEnvelope) => boolean) | null = null;

function commandId(): string {
  const randomPart =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2);
  return `companion-${Date.now()}-${randomPart}`;
}

function rejectPendingCommand(id: string, message: string): void {
  const pending = pendingCommands.get(id);
  if (!pending) return;
  window.clearTimeout(pending.timeout);
  pendingCommands.delete(id);
  pending.reject(new Error(message));
}

function rejectPendingForDevice(deviceId: string, message: string): void {
  Array.from(pendingCommands.entries()).forEach(([id, pending]) => {
    if (pending.deviceId === deviceId) rejectPendingCommand(id, message);
  });
}

function rejectAllPending(message: string): void {
  Array.from(pendingCommands.keys()).forEach((id) =>
    rejectPendingCommand(id, message)
  );
}

export function registerDeviceCommandSender(
  sender: (message: CommandEnvelope) => boolean
): () => void {
  activeSender = sender;
  return () => {
    if (activeSender !== sender) return;
    activeSender = null;
    rejectAllPending("Die Verbindung zum Gerät wurde getrennt.");
  };
}

export function handleDeviceCommandMessage(
  message: Record<string, unknown>
): boolean {
  if (
    message.type === "device.command.result" &&
    typeof message.deviceId === "string" &&
    typeof message.commandId === "string"
  ) {
    const pending = pendingCommands.get(message.commandId);
    if (!pending) return true;
    if (pending.deviceId !== message.deviceId) return true;
    window.clearTimeout(pending.timeout);
    pendingCommands.delete(message.commandId);
    const result: DeviceCommandResult = {
      deviceId: message.deviceId,
      commandId: message.commandId,
      status: message.status === "applied" ? "applied" : "failed",
      ...(typeof message.error === "string" ? { error: message.error } : {}),
    };
    if (result.status === "applied") pending.resolve(result);
    else
      pending.reject(
        new Error(result.error || "Der Befehl konnte nicht ausgeführt werden.")
      );
    return true;
  }

  if (
    message.type === "device.unavailable" &&
    typeof message.deviceId === "string"
  ) {
    rejectPendingForDevice(
      message.deviceId,
      "Das Gerät ist derzeit nicht erreichbar."
    );
    return true;
  }

  return false;
}

export function sendDeviceCommand(input: {
  deviceId: string;
  type: DeviceCommand["type"];
  payload?: unknown;
}): Promise<DeviceCommandResult> {
  if (!activeSender) {
    return Promise.reject(
      new Error("Die Live-Verbindung zum Gerät ist nicht bereit.")
    );
  }

  const id = commandId();
  return new Promise((resolve, reject) => {
    const timeoutMs = (input.type === "wifi.connect" || input.type === "wifi.mode") ? 180_000 : (input.type.startsWith("wifi.") || input.type.startsWith("audio.output.") || input.type.startsWith("bluetooth.") || input.type === "gait.prepare")
      ? AUDIO_OUTPUT_COMMAND_TIMEOUT_MS
      : COMMAND_TIMEOUT_MS;
    const timeout = window.setTimeout(() => {
      rejectPendingCommand(
        id,
        (input.type === "wifi.connect" || input.type === "wifi.mode")
          ? "Keine Bestätigung erhalten. Bitte warte, bis das Gerät wieder online ist, und prüfe das angezeigte WLAN, bevor du erneut verbindest."
          : "Das Gerät hat nicht rechtzeitig geantwortet."
      );
    }, timeoutMs);
    pendingCommands.set(id, {
      deviceId: input.deviceId,
      resolve,
      reject,
      timeout,
    });

    const sent = activeSender?.({
      type: "command",
      deviceId: input.deviceId,
      command: {
        id,
        type: input.type,
        ...(input.payload === undefined ? {} : { payload: input.payload }),
      },
    });
    if (!sent) {
      rejectPendingCommand(
        id,
        "Der Befehl konnte nicht an das Gerät gesendet werden."
      );
    }
  });
}
