// Route matching needs only the ID. Keep the same constraints as the manifest.
export const MAX_APP_ID_LENGTH = 80;
export const APP_ID_PATTERN = /^(?:private|community|official)\.[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)*$/;

export function validMarketplaceId(value: unknown): value is string {
  return typeof value === "string" && value.length <= MAX_APP_ID_LENGTH && APP_ID_PATTERN.test(value);
}
