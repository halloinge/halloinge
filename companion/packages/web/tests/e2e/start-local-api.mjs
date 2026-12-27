import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const port = process.env.PLAYWRIGHT_LOCAL_API_PORT || "9002";
if (!/^[1-9]\d{3,4}$/.test(port) || Number(port) < 1024 || Number(port) > 65535) {
  throw new Error("Invalid local API test port");
}
const frontend = process.env.PLAYWRIGHT_BASE_URL;
if (!/^http:\/\/127\.0\.0\.1:[1-9]\d{3,4}$/.test(frontend || "")) {
  throw new Error("Refusing non-local frontend");
}
const url = process.env.PLAYWRIGHT_MONGODB_URL;
if (!/^mongodb:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/inge-e2e-[a-f0-9]{16}$/.test(url || "")) {
  throw new Error("Refusing non-local or shared MongoDB");
}
const api = fileURLToPath(new URL("../../../api/", import.meta.url));
const require = createRequire(join(api, "package.json"));
const { MongoClient } = require("mongoose").mongo;
// @internetderdinge/api appends "-test" in NODE_ENV=test.
const db = new MongoClient(url + "-test", { directConnection: true, serverSelectionTimeoutMS: 3000 });
try {
  if ((await db.db().listCollections().toArray()).length) throw new Error("Test DB is not empty");
} finally {
  await db.close();
}
// The shared package calls dotenv.config() on import. An empty cwd prevents
// any local development or production secrets from entering the test API.
const cwd = await mkdtemp(join(tmpdir(), "inge-playwright-"));
const child = spawn(
  process.execPath,
  [
    "--loader",
    require.resolve("ts-node/esm"),
    "--experimental-specifier-resolution=node",
    join(api, "src/index.ts"),
  ],
  {
    cwd,
    stdio: "inherit",
    env: {
      PATH: process.env.PATH,
      TS_NODE_PROJECT: join(api, "tsconfig.json"),
      TS_NODE_TRANSPILE_ONLY: "1",
      TS_NODE_SKIP_IGNORE: "true",
      NODE_ENV: "test",
      PORT: port,
      MONGODB_URL: url,
      DISABLE_CRONJOBS: "true",
      FRONTEND_URL: frontend + "/",
      CORS_WHITELIST: frontend,
      BETTER_AUTH_URL: "http://127.0.0.1:" + port,
      BETTER_AUTH_SECRET: crypto.randomUUID(),
      BETTER_AUTH_SETUP_TOKEN: process.env.PLAYWRIGHT_SETUP_TOKEN,
      STRIPE_SECRET_KEY: "sk_test_local_only",
      STRIPE_ENDPOINT_SECRET_KEY: "whsec_local_only",
    },
  }
);
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.once("exit", (code) => {
  process.exitCode = code ?? 1;
});
