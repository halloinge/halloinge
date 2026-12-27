import { chmodSync, rmSync } from "node:fs";
import { createServer, get } from "node:http";
import { join } from "node:path";
import { config } from "../config.js";

type Provider = "openai" | "openweathermap";

function environment(provider: Provider) {
  return provider === "openai" ? config.openAi.apiKey : config.openWeatherMapApiKey;
}

// This volume is private to the two backends of a single home installation.
// Expose only deployment overrides, never a generic environment reader.
export function startProviderSocket() {
  const directory = config.providerSocketDirectory;
  if (!directory) return;
  const path = join(directory, "device.sock");
  rmSync(path, { force: true });
  return createServer((req, res) => {
    const provider = req.url === "/openai" ? "openai" : req.url === "/openweathermap" ? "openweathermap" : null;
    if (req.method !== "GET" || !provider) return res.writeHead(404).end();
    res.setHeader("Cache-Control", "no-store");
    res.end(environment(provider));
  }).listen(path, () => chmodSync(path, 0o600));
}

// Resolve once per operation, including each new realtime connection. A
// disconnected companion must not cause reuse of a previously removed key.
export async function providerKey(provider: Provider): Promise<string> {
  const key = environment(provider);
  const directory = config.providerSocketDirectory;
  if (key || !directory) return key;
  return new Promise<string>(resolve => {
    get({
      socketPath: join(directory, "api.sock"), path: "/" + provider,
      agent: false, signal: AbortSignal.timeout(2000),
    }, response => {
      let value = "";
      response.setEncoding("utf8").on("data", chunk => { value += chunk; });
      response.on("error", () => resolve(""));
      response.on("end", () => resolve(response.statusCode === 200 ? value : ""));
    }).on("error", () => resolve(""));
  });
}
