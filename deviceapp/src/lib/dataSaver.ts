import type { DeviceNetworkDiagnostics } from "./deviceDiagnostics";

export function allowLargeTransfers(network: Pick<DeviceNetworkDiagnostics, "type" | "simInUse" | "online">) {
  return network.online && network.simInUse !== true && (network.type === "wifi" || network.type === "ethernet");
}

export function largeAttachment(size: unknown) {
  return typeof size !== "number" || !Number.isFinite(size) || size <= 0 || size >= 2 * 1024 * 1024;
}

// Camera drivers can ignore ideal capture constraints or rotate the source.
// Fit both orientations into the same outgoing frame budget without cropping.
export function dataSaverFrame(width: number, height: number) {
  const scale = Math.min(1, 640 / Math.max(width, height), 360 / Math.min(width, height));
  const even = (edge: number) => Math.max(2, 2 * Math.floor((edge * scale) / 2));
  return { width: even(width), height: even(height) };
}
