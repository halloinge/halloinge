import WebSocket, { WebSocketServer, type RawData } from "ws";
import type { IncomingMessage } from "node:http";
import { providerKey } from "../services/provider-keys.js";
import { config } from "../config.js";
import { consumeRealtimeBudgetTicket } from "../services/realtime-budget-ticket.js";
import {
  addRealtimeResponseUsage,
  emptyRealtimeUsage,
  summarizeRealtimeUsage,
} from "../services/openai-realtime-usage.js";
import {
  releaseOrganizationAiBudget,
  settleOrganizationAiBudget,
} from "../services/companion-ai-budget.js";

export const REALTIME_PATH = "/realtime";

function closeQuietly(socket: WebSocket): void {
  try {
    if (
      socket.readyState === WebSocket.OPEN ||
      socket.readyState === WebSocket.CONNECTING
    ) {
      socket.close();
    }
  } catch {
    socket.terminate();
  }
}

export function createRealtimeServer(): WebSocketServer {
  const server = new WebSocketServer({ noServer: true });
  server.on("connection", async (client, request: IncomingMessage) => {
    console.log("Realtime client connected");
    const ticketValue = new URL(request.url || REALTIME_PATH, "http://device.local").searchParams.get("ticket") || "";
    const budgetTicket = consumeRealtimeBudgetTicket(ticketValue);
    if (!budgetTicket) {
      client.close(1008, "Invalid or expired realtime ticket");
      return;
    }
    // Hold the initial session.update frame until the local lookup finishes.
    client.pause();
    const onLookupError = () => client.terminate();
    client.once("error", onLookupError);
    const apiKey = await providerKey("openai");
    client.off("error", onLookupError);
    if (!apiKey || client.readyState !== WebSocket.OPEN) {
      client.resume();
      client.close(1011, "OPENAI_API_KEY missing");
      void releaseOrganizationAiBudget({
        deviceKey: budgetTicket.deviceKey,
        reservationId: budgetTicket.reservation.reservationId,
      }).catch((error) => console.error("Failed to release realtime AI reservation", error));
      return;
    }
    const realtimeModel = budgetTicket.model;
    const target = new WebSocket(
      `${config.openAi.realtimeUrl}?model=${encodeURIComponent(realtimeModel)}`,
      { headers: { Authorization: `Bearer ${apiKey}` } },
    );
    const pending: Array<{
      data: RawData | string;
      binary: boolean;
    }> = [];
    let accumulatedUsage = emptyRealtimeUsage();
    let finalized = false;

    const finalizeUsage = async () => {
      if (finalized) return;
      finalized = true;
      if (accumulatedUsage.inputTokens + accumulatedUsage.outputTokens > 0) {
        await settleOrganizationAiBudget({
          deviceKey: budgetTicket.deviceKey,
          reservationId: budgetTicket.reservation.reservationId,
          usage: summarizeRealtimeUsage(realtimeModel, accumulatedUsage),
        });
      } else {
        await releaseOrganizationAiBudget({
          deviceKey: budgetTicket.deviceKey,
          reservationId: budgetTicket.reservation.reservationId,
        });
      }
    };

    client.on("message", (data, isBinary) => {
      const payload: RawData | string =
        !isBinary && Buffer.isBuffer(data) ? data.toString("utf8") : data;
      if (target.readyState === WebSocket.OPEN) {
        target.send(payload, { binary: isBinary });
      } else {
        pending.push({ data: payload, binary: isBinary });
      }
    });

    client.resume();
    target.on("open", () => {
      console.log("Realtime target connected");
      for (const message of pending.splice(0)) {
        try {
          target.send(message.data, { binary: message.binary });
        } catch {
          // The target close/error events perform cleanup.
        }
      }
    });
    target.on("message", (data, isBinary) => {
      if (!isBinary) {
        try {
          const text = Buffer.isBuffer(data) ? data.toString("utf8") : String(data);
          const event = JSON.parse(text) as { type?: unknown; response?: { usage?: unknown } };
          if (event.type === "response.done" && event.response?.usage) {
            accumulatedUsage = addRealtimeResponseUsage(accumulatedUsage, event.response.usage);
            const cost = summarizeRealtimeUsage(realtimeModel, accumulatedUsage).cost.totalUsd;
            if (cost >= budgetTicket.reservation.reservedCostEur) {
              client.close(1008, "Realtime session budget reached");
              closeQuietly(target);
            }
          }
        } catch {
          // Non-JSON realtime payloads are still forwarded unchanged.
        }
      }
      if (client.readyState !== WebSocket.OPEN) return;
      if (!isBinary && Buffer.isBuffer(data)) client.send(data.toString("utf8"));
      else client.send(data, { binary: isBinary });
    });
    client.on("close", (code, reason) => {
      console.log(`Realtime client closed (${code}): ${reason.toString()}`);
      closeQuietly(target);
      void finalizeUsage().catch((error) => console.error("Failed to settle realtime AI usage", error));
    });
    client.on("error", (error) => {
      console.warn("Realtime client error", error.message);
      closeQuietly(target);
      void finalizeUsage().catch((settlementError) =>
        console.error("Failed to settle realtime AI usage", settlementError),
      );
    });
    target.on("close", (code, reason) => {
      console.log(`Realtime target closed (${code}): ${reason.toString()}`);
      closeQuietly(client);
      void finalizeUsage().catch((error) => console.error("Failed to settle realtime AI usage", error));
    });
    target.on("error", (error) => {
      console.error("Realtime target error", error.message);
      closeQuietly(client);
      void finalizeUsage().catch((settlementError) =>
        console.error("Failed to settle realtime AI usage", settlementError),
      );
    });
  });
  return server;
}
