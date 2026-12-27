type Environment = Record<string, string | undefined>;
const port = process.env.PLAYWRIGHT_LOCAL_FRONTEND_PORT || "9200";
if (!/^[1-9]\d{3,4}$/.test(port) || Number(port) < 1024 || Number(port) > 65535) {
  throw new Error("Invalid local test port");
}
export const frontend = "http://127.0.0.1:" + port;
const apiPort = process.env.PLAYWRIGHT_LOCAL_API_PORT || "9002";
if (!/^[1-9]\d{3,4}$/.test(apiPort) || Number(apiPort) < 1024 || Number(apiPort) > 65535 || apiPort === port) {
  throw new Error("Invalid local API test port");
}
export const localApi = "http://127.0.0.1:" + apiPort + "/v1/";

export function assertTestTargets(env: Environment) {
  if (
    env.PLAYWRIGHT_USE_LOCAL_API !== "1" ||
    env.PLAYWRIGHT_BASE_URL !== frontend ||
    env.REACT_APP_SERVER_BASE_URL !== localApi ||
    !/^mongodb:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/inge-e2e-[a-f0-9]{16}$/.test(
      env.PLAYWRIGHT_MONGODB_URL || "",
    )
  ) {
    throw new Error(
      "Write tests require the isolated local web app, API and a fresh inge-e2e database.",
    );
  }
  if (
    !env.PLAYWRIGHT_AUTH_EMAIL ||
    env.PLAYWRIGHT_AUTH_EMAIL !== env.PLAYWRIGHT_TEST_ACCOUNT ||
    !env.PLAYWRIGHT_AUTH_EMAIL.endsWith("@example.invalid") ||
    !env.PLAYWRIGHT_AUTH_PASSWORD ||
    !env.PLAYWRIGHT_SETUP_TOKEN
  ) {
    throw new Error("Synthetic local credentials required.");
  }
}

// Never reuse a previous user's cookies after a run or with --no-deps.
export function authState() {
  const name = process.env.PLAYWRIGHT_MONGODB_URL?.match(
    /inge-e2e-[a-f0-9]{16}$/,
  )?.[0];
  return ".auth/" + (name || "missing-local-test-state") + ".json";
}
