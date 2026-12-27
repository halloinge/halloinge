import { randomUUID } from "node:crypto";
import { config } from "../config.js";
import {
  releaseOrganizationAiBudget,
  reserveOrganizationAiBudget,
  type AiBudgetReservation,
} from "./companion-ai-budget.js";
import {
  configuredRealtimeModel,
  type SupportedRealtimeModel,
} from "../realtime-models.js";

const TICKET_TTL_MS = 60_000;
const REALTIME_SESSION_RESERVATION_EUR = 0.5;

export type RealtimeBudgetTicket = {
  ticket: string;
  deviceKey: string;
  model: SupportedRealtimeModel;
  reservation: AiBudgetReservation;
  expiresAt: number;
};

const tickets = new Map<string, RealtimeBudgetTicket>();

async function cleanExpiredTickets(now = Date.now()): Promise<void> {
  const expired = Array.from(tickets.values()).filter(
    (entry) => entry.expiresAt <= now
  );
  await Promise.all(
    expired.map(async (entry) => {
      tickets.delete(entry.ticket);
      await releaseOrganizationAiBudget({
        deviceKey: entry.deviceKey,
        reservationId: entry.reservation.reservationId,
      }).catch((error) =>
        console.error(
          "Failed to release expired realtime AI reservation",
          error
        )
      );
    })
  );
}

export async function createRealtimeBudgetTicket(
  deviceKey: string,
  requestedModel?: unknown,
): Promise<{
  ticket: string;
  model: SupportedRealtimeModel;
  expiresAt: string;
  reservedCostEur: number;
}> {
  await cleanExpiredTickets();
  const model = configuredRealtimeModel(
    requestedModel,
    config.openAi.realtimeModel,
  );
  const reservation = await reserveOrganizationAiBudget({
    deviceKey,
    provider: "openai",
    model,
    feature: "realtime-voice",
    estimatedCostEur: REALTIME_SESSION_RESERVATION_EUR,
    reservationTtlSeconds: 7_200,
  });
  const ticket = randomUUID();
  const expiresAt = Date.now() + TICKET_TTL_MS;
  tickets.set(ticket, { ticket, deviceKey, model, reservation, expiresAt });
  return {
    ticket,
    model,
    expiresAt: new Date(expiresAt).toISOString(),
    reservedCostEur: reservation.reservedCostEur,
  };
}

export function consumeRealtimeBudgetTicket(
  ticket: string
): RealtimeBudgetTicket | null {
  const entry = tickets.get(ticket);
  if (!entry) return null;
  tickets.delete(ticket);
  if (entry.expiresAt <= Date.now()) {
    void releaseOrganizationAiBudget({
      deviceKey: entry.deviceKey,
      reservationId: entry.reservation.reservationId,
    }).catch((error) =>
      console.error("Failed to release expired realtime AI reservation", error)
    );
    return null;
  }
  return entry;
}
