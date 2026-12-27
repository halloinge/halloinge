export type PuckConfig = {
  motionEnabled: boolean;
  buttonEnabled: boolean;
  sensitivity: "low" | "medium" | "high";
  cooldownSeconds: number;
};
export type PuckSignal = {
  id: string;
  address: string;
  kind: "motion" | "button";
  at: string;
  test: boolean;
};
export type BluetoothDevice = {
  address: string;
  name: string;
  kind: "puck" | "audio" | "unknown";
  paired?: boolean;
  remembered?: boolean;
  connected: boolean;
  config?: PuckConfig;
  motionAvailable?: boolean;
  message?: string | null;
  telemetry?: { battery?: number; temperature?: number; light?: number };
  sampledAt?: string;
  lastEvent?: PuckSignal;
  testingUntil?: string | null;
};
export type BluetoothState = {
  available: boolean;
  powered: boolean;
  devices: BluetoothDevice[];
  message?: string | null;
};

export function validPuckConfig(value: unknown): value is PuckConfig {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const p = value as Record<string, unknown>;
  return (
    Object.keys(p).length === 4 &&
    ["motionEnabled", "buttonEnabled", "sensitivity", "cooldownSeconds"].every(
      (k) => k in p
    ) &&
    typeof p.motionEnabled === "boolean" &&
    typeof p.buttonEnabled === "boolean" &&
    ["low", "medium", "high"].includes(String(p.sensitivity)) &&
    typeof p.cooldownSeconds === "number" &&
    Number.isInteger(p.cooldownSeconds) &&
    p.cooldownSeconds >= 10 &&
    p.cooldownSeconds <= 600
  );
}

export async function getBluetoothState(): Promise<BluetoothState> {
  if (!window.avatarmedikiShell?.bluetooth)
    return {
      available: false,
      powered: false,
      devices: [],
      message:
        "Für Puck.js ist die aktualisierte Linux-Gerätesoftware erforderlich.",
    };
  return window.avatarmedikiShell.bluetooth.get();
}
