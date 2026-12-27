import target from "./release-target";

// A release has one reviewed target. Vite also reads .env.local and process.env,
// so validate the effective values against the checked-in release settings.
export function checkReleaseEnvironment(env: Record<string, string>) {
  for (const [key, expected] of Object.entries(target)) {
    if (!expected || env[key] !== expected) {
      throw new Error("Missing or unexpected release setting " + key);
    }
  }
  const api = new URL(env.REACT_APP_SERVER_BASE_URL);
  if (
    api.protocol !== "https:" ||
    api.pathname !== "/v1/" ||
    api.search ||
    api.hash ||
    api.username ||
    api.password ||
    /^(localhost|127\.|dev\.|test\.)/.test(api.hostname)
  ) {
    throw new Error("Invalid production API endpoint");
  }
}

// Self-hosted builds serve the web app and /v1 under one HTTPS origin.
// The opt-in is a build argument only. A browser cannot change the destination.
export function selfHostedTarget(value: string) {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.origin !== value ||
    !url.hostname.includes(".")
  ) {
    throw new Error("Expected an HTTPS origin for COMPANION_SELF_HOST_ORIGIN");
  }
  return {
    REACT_APP_SERVER_BASE_URL: url.origin + "/v1/",
    REACT_APP_AUTH_REDIRECT_URL: url.origin,
    REACT_APP_SERVER_WEBSITE_URL: url.origin,
  };
}
