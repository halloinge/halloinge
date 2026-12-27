import { pairedDeviceHeaders } from "./devicePairing";

export type TwilioDeviceToken = {
  configured: boolean;
  identity: string;
  token: string;
  expiresInSeconds: number;
};

export type OutboundPhonePermit = {
  callId: string;
  token: string;
  params: { Permit: string };
  maxCallMinutes: number;
  reservedCostEur: number;
};

async function responseMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: unknown; error?: unknown };
    if (typeof body.message === "string") return body.message;
    if (typeof body.error === "string") return body.error;
  } catch {
    // Use the status fallback below.
  }
  return `Telefonie-Anfrage fehlgeschlagen (${response.status})`;
}

export async function fetchTwilioDeviceToken(): Promise<TwilioDeviceToken> {
  const response = await fetch("/api/device-pairing/telephony/token", {
    cache: "no-store",
    headers: pairedDeviceHeaders(),
  });
  if (!response.ok) throw new Error(await responseMessage(response));
  return (await response.json()) as TwilioDeviceToken;
}

export async function createOutboundPhonePermit(contactId: string): Promise<OutboundPhonePermit> {
  const response = await fetch("/api/device-pairing/telephony/calls", {
    method: "POST",
    headers: pairedDeviceHeaders({ "content-type": "application/json" }),
    body: JSON.stringify({ contactId }),
  });
  if (!response.ok) throw new Error(await responseMessage(response));
  return (await response.json()) as OutboundPhonePermit;
}

export async function releaseOutboundPhonePermit(callId: string): Promise<void> {
  await fetch(`/api/device-pairing/telephony/calls/${encodeURIComponent(callId)}`, {
    method: "DELETE",
    headers: pairedDeviceHeaders(),
  });
}
