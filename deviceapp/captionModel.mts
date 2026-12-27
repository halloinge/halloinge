import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Plugin } from "vite";

// Keep both independently built clients on the same Apache-2.0 German model.
// The archive includes COPYING. No call ever contacts the model distributor.
const name = "vosk-model-small-de-0.15.tar.gz";
const sha256 = "dc500ec4e8176b68ab12037ce6b19de6ce8c23f916d90b6be86f7b22633dd430";
const valid = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex") === sha256;

async function model(root: string) {
  const cache = join(root, "node_modules", ".cache", "call-captions");
  const file = join(cache, name);
  const local = await readFile(file).catch(() => undefined);
  if (local && valid(local)) return local;
  const response = await fetch("https://ccoreilly.github.io/vosk-browser/models/" + name, {
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new Error("German caption model download failed: " + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!valid(bytes)) throw new Error("Unexpected German caption model checksum");
  await mkdir(cache, { recursive: true });
  const temp = file + "." + randomUUID();
  await writeFile(temp, bytes);
  await rename(temp, file);
  return bytes;
}

export function captionModel(): Plugin {
  let root: string;
  return {
    name: "local-german-captions",
    configResolved(config) { root = config.root; },
    async generateBundle() {
      this.emitFile({ type: "asset", fileName: "captions/" + name, source: await model(root) });
    },
    configureServer(server) {
      server.middlewares.use("/captions/" + name, (_req, res, next) => {
        void model(root).then(bytes => {
          res.setHeader("Content-Type", "application/gzip");
          res.end(bytes);
        }).catch(next);
      });
    },
  };
}
