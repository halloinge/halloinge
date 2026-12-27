import { config } from "../config.js";
import { HttpError } from "../http-utils.js";

export type AiBudgetReservation = {
  reservationId: string;
  expiresAt: string;
  reservedCostEur: number;
};

const DEVICE_KEY_PATTERN = /^avmk_[a-f0-9]{64}$/;

function aiUsageUrl(path: string): string {
  return `${config.memo.apiUrl.replace(/\/+$/, "")}/ai-usage${path}`;
}

async function responseBody(
  response: Response
): Promise<Record<string, unknown>> {
  try {
    const value = (await response.json()) as unknown;
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

async function deviceBudgetRequest(
  deviceKey: string,
  path: string,
  init: { method: "POST" | "DELETE"; body?: Record<string, unknown> }
): Promise<Record<string, unknown>> {
  if (!config.memo.apiUrl)
    throw new HttpError("KI-Budgetdienst ist nicht konfiguriert.", 503);
  if (!DEVICE_KEY_PATTERN.test(deviceKey))
    throw new HttpError("Das Gerät ist nicht gültig gekoppelt.", 401);
  let response: Response;
  try {
    response = await fetch(aiUsageUrl(path), {
      method: init.method,
      headers: {
        accept: "application/json",
        "accept-encoding": "identity",
        "content-type": "application/json",
        "x-device-key": deviceKey,
      },
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    console.error("Organization AI budget request failed", error);
    throw new HttpError(
      "Das Organisationsbudget konnte nicht geprüft werden.",
      503
    );
  }
  const body = await responseBody(response);
  if (!response.ok) {
    const message =
      typeof body.message === "string"
        ? body.message
        : response.status === 429
        ? "Das KI-Budget der Organisation ist ausgeschöpft."
        : "Das Organisationsbudget konnte nicht geprüft werden.";
    throw new HttpError(
      message,
      response.status === 429
        ? 429
        : response.status >= 500
        ? 503
        : response.status
    );
  }
  return body;
}

export function estimatedImageAnalysisCostEur(imageCount: number, model = "gpt-5.4"): number {
  // Deliberately conservative preauthorization: it covers the bounded output
  // plus a generous vision-token allowance for every submitted frame.
  const estimate = model === "gpt-6-astra"
    ? 0.30 + Math.max(0, imageCount) * 0.15
    : 0.03 + Math.max(0, imageCount) * 0.03;
  return Math.round(estimate * 100) / 100;
}

export async function reserveOrganizationAiBudget(input: {
  deviceKey: string;
  provider: string;
  model: string;
  feature: string;
  estimatedCostEur: number;
  reservationTtlSeconds?: number;
}): Promise<AiBudgetReservation> {
  const body = await deviceBudgetRequest(
    input.deviceKey,
    "/device/reservations",
    {
      method: "POST",
      body: {
        provider: input.provider,
        model: input.model,
        feature: input.feature,
        estimatedCostEur: input.estimatedCostEur,
        ...(input.reservationTtlSeconds
          ? { reservationTtlSeconds: input.reservationTtlSeconds }
          : {}),
      },
    }
  );
  if (
    typeof body.reservationId !== "string" ||
    typeof body.expiresAt !== "string" ||
    typeof body.reservedCostEur !== "number"
  ) {
    throw new HttpError("Der KI-Budgetdienst hat ungültig geantwortet.", 502);
  }
  return body as AiBudgetReservation;
}

export async function settleOrganizationAiBudget(input: {
  deviceKey: string;
  reservationId: string;
  usage: Record<string, unknown>;
}): Promise<void> {
  const path = `/device/reservations/${encodeURIComponent(
    input.reservationId
  )}/settle`;
  const body = {
    usage: input.usage,
    occurredAt: new Date().toISOString(),
  };
  try {
    await deviceBudgetRequest(input.deviceKey, path, { method: "POST", body });
  } catch (error) {
    // Settlement is keyed by the reservation UUID and therefore safe to retry.
    // This covers a transient connection loss after the provider already billed.
    if (!(error instanceof HttpError) || error.status !== 503) throw error;
    await deviceBudgetRequest(input.deviceKey, path, { method: "POST", body });
  }
}

export async function releaseOrganizationAiBudget(input: {
  deviceKey: string;
  reservationId: string;
}): Promise<void> {
  await deviceBudgetRequest(
    input.deviceKey,
    `/device/reservations/${encodeURIComponent(input.reservationId)}`,
    {
      method: "DELETE",
    }
  );
}
