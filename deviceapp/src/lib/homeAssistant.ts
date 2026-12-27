import { pairedDeviceHeaders } from "./devicePairing";

export const HOME_ASSISTANT_ACTIONS = [
  "turn_on",
  "turn_off",
  "activate",
  "open",
  "close",
  "acknowledge",
] as const;

export type HomeAssistantAction = (typeof HOME_ASSISTANT_ACTIONS)[number];
export type HomeAssistantDomain =
  | "light"
  | "scene"
  | "cover"
  | "sensor"
  | "binary_sensor"
  | "alert";

export type HomeAssistantEntity = {
  id: string;
  domain: HomeAssistantDomain;
  name: string;
  state: string;
  stateLabel: string;
  detail: string | null;
  available: boolean;
  actions: HomeAssistantAction[];
};

export type HomeAssistantSnapshot = {
  configured: boolean;
  connected: boolean;
  entities: HomeAssistantEntity[];
  updatedAt: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

async function responseMessage(response: Response, fallback: string) {
  try {
    const value = (await response.json()) as unknown;
    if (isRecord(value)) {
      if (typeof value.message === "string") return value.message;
      if (typeof value.error === "string") return value.error;
    }
  } catch {
    // Use the localized fallback below for an empty or non-JSON response.
  }
  return fallback;
}

function snapshotFromResponse(value: unknown): HomeAssistantSnapshot {
  if (
    !isRecord(value) ||
    typeof value.configured !== "boolean" ||
    typeof value.connected !== "boolean" ||
    !Array.isArray(value.entities)
  ) {
    throw new Error("Home Assistant hat einen ungültigen Status geliefert.");
  }

  const entities = value.entities.flatMap((candidate) => {
    if (
      !isRecord(candidate) ||
      typeof candidate.id !== "string" ||
      typeof candidate.domain !== "string" ||
      !["light", "scene", "cover", "sensor", "binary_sensor", "alert"].includes(
        candidate.domain,
      ) ||
      typeof candidate.name !== "string" ||
      typeof candidate.state !== "string" ||
      typeof candidate.stateLabel !== "string" ||
      (candidate.detail !== null && typeof candidate.detail !== "string") ||
      typeof candidate.available !== "boolean" ||
      !Array.isArray(candidate.actions)
    ) {
      return [];
    }
    const actions = candidate.actions.filter(
      (action): action is HomeAssistantAction =>
        typeof action === "string" &&
        (HOME_ASSISTANT_ACTIONS as readonly string[]).includes(action),
    );
    return [
      {
        id: candidate.id,
        domain: candidate.domain as HomeAssistantDomain,
        name: candidate.name,
        state: candidate.state,
        stateLabel: candidate.stateLabel,
        detail: candidate.detail,
        available: candidate.available,
        actions,
      },
    ];
  });

  return {
    configured: value.configured,
    connected: value.connected,
    entities,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : null,
  };
}

export async function loadHomeAssistantSnapshot(
  signal?: AbortSignal,
): Promise<HomeAssistantSnapshot> {
  if (window.avatarmedikiShell?.homeAssistant?.snapshot) {
    signal?.throwIfAborted();
    const value = await window.avatarmedikiShell.homeAssistant.snapshot();
    signal?.throwIfAborted();
    return snapshotFromResponse(value);
  }
  const response = await fetch("/api/home-assistant", {
    cache: "no-store",
    headers: pairedDeviceHeaders(),
    signal,
  });
  if (!response.ok) {
    throw new Error(
      await responseMessage(
        response,
        "Home Assistant ist derzeit nicht erreichbar.",
      ),
    );
  }
  return snapshotFromResponse(await response.json());
}

export async function executeHomeAssistantAction(
  entityId: string,
  action: HomeAssistantAction,
  signal?: AbortSignal,
): Promise<void> {
  if (window.avatarmedikiShell?.homeAssistant?.execute) {
    signal?.throwIfAborted();
    await window.avatarmedikiShell.homeAssistant.execute({ entityId, action });
    return;
  }
  const response = await fetch("/api/home-assistant/action", {
    method: "POST",
    headers: pairedDeviceHeaders({ "content-type": "application/json" }),
    body: JSON.stringify({ entityId, action }),
    signal,
  });
  if (!response.ok) {
    throw new Error(
      await responseMessage(
        response,
        "Die Home-Assistant-Aktion konnte nicht ausgeführt werden.",
      ),
    );
  }
}
