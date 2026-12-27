import type { IncomingMessage } from "node:http";
import WebSocket, { WebSocketServer } from "ws";
import { config } from "../config.js";

export const CALLS_PATH = "/calls";
export const MAX_CALL_MESSAGE_BYTES = 64 * 1024;

export function isCallRequest(request: IncomingMessage): boolean {
  return request.url?.split("?")[0] === CALLS_PATH;
}

// Keep the browser on the device origin. Only the Companion API owns call
// identities, authorization, rooms and routing. No fallback to a local relay.
export function createCallServer(apiUrl = config.memo.apiUrl): WebSocketServer {
  const server = new WebSocketServer({ noServer: true, maxPayload: MAX_CALL_MESSAGE_BYTES });
  server.on("connection", (client) => {
    let upstream: WebSocket | undefined;
    const timeout = setTimeout(() => client.close(1008, "Device authentication required"), 10_000);
    const cleanup = () => {
      clearTimeout(timeout);
      upstream?.terminate();
    };
    client.on("close", cleanup);
    client.on("error", cleanup);
    client.once("message", (raw, binary) => {
      try {
        const message = JSON.parse(raw.toString());
        if (binary || message?.type !== "authenticate" ||
            typeof message.deviceToken !== "string" || !/^avmk_[a-f0-9]{64}$/.test(message.deviceToken) ||
            typeof message.deviceId !== "string" || !/^[a-f0-9]{24}$/.test(message.deviceId)) {
          client.close(1008, "Device authentication required");
          return;
        }
        const target = new URL(apiUrl);
        if (!["http:", "https:"].includes(target.protocol) || target.username || target.password) {
          throw new Error("Missing companion endpoint");
        }
        target.protocol = target.protocol === "https:" ? "wss:" : "ws:";
        target.pathname = target.pathname.replace(/\/+$/, "") + "/companion/ws/calls";
        target.search = "";
        target.hash = "";
        const peer = new WebSocket(target, { maxPayload: MAX_CALL_MESSAGE_BYTES, handshakeTimeout: 5000 });
        upstream = peer;
        peer.on("error", () => client.close(1011, "Signaling unavailable"));
        peer.on("close", (code) => client.close(code === 1008 ? 1008 : 1000));
        peer.once("open", () => {
          peer.send(JSON.stringify({
            type: "authenticate", deviceId: message.deviceId, deviceToken: message.deviceToken,
          }));
        });
        let ready = false;
        peer.on("message", (data, isBinary) => {
          if (isBinary || client.readyState !== WebSocket.OPEN) return;
          if (!ready) {
            try {
              const reply = JSON.parse(data.toString());
              if (reply.type !== "ready" || reply.userId !== "device." + message.deviceId) {
                throw new Error("Invalid device identity");
              }
              ready = true;
              clearTimeout(timeout);
            } catch {
              client.close(1008, "Authentication failed");
              return;
            }
          }
          client.send(data, { binary: false });
        });
        client.on("message", (data, isBinary) => {
          if (!ready || isBinary || peer.readyState !== WebSocket.OPEN) {
            client.close(1008, "Invalid signaling frame");
            return;
          }
          peer.send(data, { binary: false });
        });
      } catch {
        client.close(1008, "Signaling unavailable");
      }
    });
  });
  return server;
}
