import { config } from "../config.js";
import { configuredAnalysisModel } from "../analysis-models.js";
import { HttpError } from "../http-utils.js";

// Resolve from the authenticated companion device, never from a client model/id.
export async function patientAnalysisModel(
  deviceKey: string,
  feature: "deviceVideo" | "packages"
) {
  const fallback =
    feature === "deviceVideo"
      ? config.openAi.analysisModel
      : config.openAi.packageModel;
  if (!deviceKey || !config.memo.apiUrl) return fallback;
  if (!/^avmk_[a-f0-9]{64}$/.test(deviceKey))
    throw new HttpError("Invalid device key", 401);
  let response: Response;
  try {
    response = await fetch(
      `${config.memo.apiUrl.replace(/\/+$/, "")}/devices/me`,
      {
        headers: {
          "x-device-key": deviceKey,
          accept: "application/json",
          "accept-encoding": "identity",
        },
        signal: AbortSignal.timeout(10_000),
        cache: "no-store",
      }
    );
  } catch {
    throw new HttpError("KI-Einstellungen konnten nicht geladen werden.", 503);
  }
  if (!response.ok)
    throw new HttpError(
      "KI-Einstellungen konnten nicht geladen werden.",
      response.status === 401 || response.status === 403 ? response.status : 503
    );
  const value = await response.json();
  const choice = value?.settings?.analysisModels?.[feature];
  if (!choice || choice === "default") return fallback;
  return configuredAnalysisModel(choice, "gpt-5.4");
}
