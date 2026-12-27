import type { Server } from "node:http";
import type { Duplex } from "node:stream";
import type { WebSocketServer } from "ws";
import { createCallServer, isCallRequest } from "./calls.js";
import { createRealtimeServer, REALTIME_PATH } from "./realtime.js";

function terminateServer(server: WebSocketServer): Promise<void> {
  for (const client of server.clients) client.terminate();
  return new Promise((resolve) => server.close(() => resolve()));
}

export function attachWebSockets(httpServer: Server): {
  close: () => Promise<void>;
} {
  const realtime = createRealtimeServer();
  const calls = createCallServer();

  httpServer.on("upgrade", (request, socket: Duplex, head) => {
    if (request.url?.startsWith(REALTIME_PATH)) {
      realtime.handleUpgrade(request, socket, head, (client) => {
        realtime.emit("connection", client, request);
      });
      return;
    }
    if (isCallRequest(request)) {
      calls.handleUpgrade(request, socket, head, (client) => {
        calls.emit("connection", client, request);
      });
      return;
    }
    socket.destroy();
  });

  return {
    close: async () => {
      await Promise.all([terminateServer(realtime), terminateServer(calls)]);
    },
  };
}
