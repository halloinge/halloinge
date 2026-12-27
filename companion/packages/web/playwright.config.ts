import { defineConfig, devices } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { assertTestTargets, frontend as baseURL, localApi, authState } from "./tests/e2e/targets";
const dirname = path.dirname(fileURLToPath(import.meta.url));
const useLocalApi = process.env.PLAYWRIGHT_USE_LOCAL_API === "1";
const packageJson = JSON.parse(fs.readFileSync(path.resolve(dirname, "package.json"), "utf8")) as {
  version: string;
};
if (useLocalApi) {
  const email = "test@example.invalid";
  process.env.PLAYWRIGHT_AUTH_EMAIL = email;
  process.env.PLAYWRIGHT_TEST_ACCOUNT = email;
  process.env.PLAYWRIGHT_AUTH_PASSWORD ??= crypto.randomUUID();
  process.env.PLAYWRIGHT_SETUP_TOKEN ??= crypto.randomUUID();
}
if (process.env.PLAYWRIGHT_BASE_URL && process.env.PLAYWRIGHT_BASE_URL !== baseURL) {
  throw new Error("Only the isolated local frontend may be used for these tests.");
}
Object.assign(process.env, {
  PLAYWRIGHT_BASE_URL: baseURL,
  REACT_APP_SERVER_BASE_URL: localApi,
  REACT_APP_AUTH_REDIRECT_URL: baseURL,
  REACT_APP_SERVER_WEBSITE_URL: baseURL,
  REACT_APP_SENTRY_ENABLED: "false",
  REACT_APP_VERSION: packageJson.version,
});
if (useLocalApi) assertTestTargets(process.env);
const frontendServer = {
  command: `yarn -s vite dev --host 127.0.0.1 --port ${new URL(baseURL).port} --strictPort --mode playwright`,
  url: baseURL,
  reuseExistingServer: false,
  timeout: 120_000,
};
const localApiServer = {
  command: "node tests/e2e/start-local-api.mjs",
  url: new URL("/health", localApi).href,
  reuseExistingServer: false,
  timeout: 120_000,
};

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  globalTeardown: "./tests/e2e/teardown.ts",
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 45_000,
  workers: 1,
  reporter: "list",
  use: {
    baseURL,
    screenshot: "only-on-failure",
    trace: "on-first-retry",
    video: process.env.PLAYWRIGHT_VIDEO === "1" ? "on" : "off",
    locale: "en-GB",
    timezoneId: "Europe/Berlin",
  },
  projects: [
    {
      name: "public",
      testMatch: /public\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        storageState: { cookies: [], origins: [] },
      },
    },
    {
      name: "setup",
      testMatch: /.*\.setup\.ts/,
      outputDir: "test-results/setup",
      use: {
        ...devices["Desktop Chrome"],
        screenshot: "off",
        trace: "off",
        video: "off",
      },
    },
    {
      name: "chromium",
      testIgnore: [/.*\.setup\.ts/, /public\.spec\.ts/],
      use: {
        ...devices["Desktop Chrome"],
        storageState: authState(),
      },
      dependencies: ["setup"],
    },
    {
      name: "mobile-chrome",
      testIgnore: [/.*\.setup\.ts/, /public\.spec\.ts/],
      use: {
        ...devices["Pixel 5"],
        storageState: authState(),
      },
      dependencies: ["setup"],
    },
  ],
  webServer: useLocalApi ? [localApiServer, frontendServer] : frontendServer,
});
