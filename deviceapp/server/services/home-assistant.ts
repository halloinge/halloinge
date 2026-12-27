import { HttpError } from "../http-utils.js";
import { createHomeAssistantClient as createClient } from "../../electron/homeAssistantClient.cjs";
export { HOME_ASSISTANT_ACTIONS, normalizeHomeAssistantEntityIds } from "../../electron/homeAssistantClient.cjs";
export type { HomeAssistantAction, HomeAssistantDomain, HomeAssistantEntity, HomeAssistantSnapshot } from "../../electron/homeAssistantClient.cjs";

// Keep the existing HTTP error contract while sharing allowlists/projections
// with the device-local bridge (whose token never leaves the Electron process).
export function createHomeAssistantClient(config: Parameters<typeof createClient>[0], request: typeof fetch = fetch) {
  return createClient(config, request, HttpError);
}
