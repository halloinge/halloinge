export type DeviceCredentialVerification =
  | "valid"
  | "invalid"
  | "unavailable";

export function deviceCredentialVerificationFromStatus(
  status: number,
): DeviceCredentialVerification {
  if (status >= 200 && status < 300) return "valid";
  if (status === 401 || status === 403) return "invalid";
  return "unavailable";
}
