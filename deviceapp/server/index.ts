import { createServer, type Server } from "node:http";
import path from "node:path";

async function loadEnvironment(): Promise<void> {
  const dotenv = await import("dotenv");
  const files =
    process.env.NODE_ENV === "production"
      ? [".env.production", ".env"]
      : [".env.local", ".env"];
  for (const file of files) {
    dotenv.config({ path: path.resolve(process.cwd(), file), override: false });
  }
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

async function main(): Promise<void> {
  await loadEnvironment();
  const [{ createApplication }, { config }, { attachWebSockets }] =
    await Promise.all([
      import("./app.js"),
      import("./config.js"),
      import("./ws/index.js"),
    ]);
  const application = await createApplication();
  const { startProviderSocket } = await import("./services/provider-keys.js");
  const providerSocket = startProviderSocket();
  const server = createServer(
    { maxHeaderSize: config.maxHeaderSize },
    application.app,
  );
  const webSockets = attachWebSockets(server);

  let stopping = false;
  const stop = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    console.log(`Received ${signal}; shutting down`);
    const forceTimer = setTimeout(() => {
      server.closeAllConnections();
    }, 10_000);
    forceTimer.unref();
    try {
      await webSockets.close();
      await closeServer(server);
      if (providerSocket) await closeServer(providerSocket);
      await application.close();
      clearTimeout(forceTimer);
      process.exitCode = 0;
    } catch (error) {
      console.error("Graceful shutdown failed", error);
      process.exitCode = 1;
    }
  };

  process.once("SIGINT", () => void stop("SIGINT"));
  process.once("SIGTERM", () => void stop("SIGTERM"));
  server.on("error", (error) => {
    console.error("HTTP server error", error);
    process.exitCode = 1;
  });
  server.listen(config.port, config.host, () => {
    console.log(`AvatarMediKi ready on http://${config.host}:${config.port}`);
    console.log(`HTTP maxHeaderSize=${config.maxHeaderSize} bytes`);
    console.log("WebSockets available on /realtime and /calls");
  });
}

void main().catch((error) => {
  console.error("Failed to start AvatarMediKi", error);
  process.exitCode = 1;
});
