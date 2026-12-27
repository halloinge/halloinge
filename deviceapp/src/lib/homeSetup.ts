import type { DeviceCredential } from "./devicePairing";

// Only the kiosk gateway serves these actions. The phone listener never
// accepts settings, login handoffs or relay changes.
export const homeKiosk = location.origin === "http://127.0.0.1:3000" ||
  location.origin === "http://127.0.0.1:3220" ||
  (import.meta.env.DEV && location.origin === "http://127.0.0.1:3210");

export type HomeSettings = {
  base: string;
  previous?: string;
  relays?: string[];
  standard: string;
  origin: string;
  fixed?: boolean;
  ready: boolean;
  preview?: boolean;
  canUnlock: boolean;
  localProfile?: boolean;
  pin?: boolean;
  locked?: boolean;
  needsAccount?: boolean;
  pending?: boolean;
};

export type HomeStatus =
  | { phase: "start"; invite?: string; until?: number; connecting?: boolean }
  | { phase: "saving" | "approved" | "done" }
  | { phase: "compare"; number: string; request: string }
  | { phase: "collect"; hardware: string; credential: DeviceCredential };

type Replies = {
  settings: HomeSettings;
  status: HomeStatus;
  configure: { base: string };
  invite: { connecting: true } | { invite: string; until: number };
  approve: unknown;
  cancel: unknown;
  profile: { done: boolean };
  setpin: { access: string };
  removepin: { done: boolean };
  saved: { done: boolean };
  unlock: { ticket: string; access?: string };
  redeem: { granted: boolean };
};

export async function setupRequest<A extends keyof Replies>(
  action: A, input: Record<string, string> = {},
): Promise<Replies[A]> {
  if (!homeKiosk) throw new Error("Kein lokales Gerät");
  const response = await fetch("/local-setup/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Omat-Setup": "1" },
    body: JSON.stringify({ ...input, access: sessionStorage.getItem("inge.remote") }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(action === "configure" ? 35000 : action === "profile" ? 60000 : 8000),
  }).catch(() => { throw new Error("Verbindung unterbrochen. Bitte versuche es erneut."); });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error || "Einrichtung nicht erreichbar");
  return result;
}

export async function homeSettings() {
  const data = await setupRequest("settings");
  if (typeof data.base !== "string" || typeof data.standard !== "string") {
    throw new Error("Fernzugriff nicht verfügbar");
  }
  return { ...data, active: Boolean(data.base && data.base !== "local") };
}

export async function redeemMaintenance() {
  if (!homeKiosk) return false;
  const ticket = sessionStorage.getItem("inge.maintenance");
  if (!ticket) return false;
  sessionStorage.removeItem("inge.maintenance");
  return (await setupRequest("redeem", { ticket })).granted === true;
}

export function phoneLink(settings: HomeSettings, invitation?: string) {
  const { origin } = settings;
  const id = new URL(origin).hostname.split(".")[0];
  if (/^[a-f0-9]{24}$/.test(id) && origin === "https://" + id + ".connect.halloinge.com") {
    return "https://web.halloinge.com/#" + id + (invitation ? "/" + invitation : "");
  }
  return origin + (invitation ? "/einrichten#" + invitation : "/");
}
