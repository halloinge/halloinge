import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:9291";
export default defineConfig({
  testDir: ".",
  testMatch: /flows\.spec\.ts$/,
  workers: 1,
  reporter: "list",
  timeout: 90_000,
  expect: { timeout: 25_000 },
  use: { actionTimeout: 30_000, baseURL, locale: "de-DE", serviceWorkers: "block" },
  projects: [
    { name: "desktop", use: devices["Desktop Chrome"] },
    { name: "mobile", use: devices["Pixel 5"] },
  ],
  webServer: {
    url: baseURL,
    command:
      "yarn -s vite dev --config tests/flows/vite.config.ts --mode playwright --host 127.0.0.1 --port 9291 --strictPort",
    cwd: "../..",
    env: {
      REACT_APP_SERVER_BASE_URL: baseURL + "/v1/",
      REACT_APP_SENTRY_ENABLED: "false",
    },
    reuseExistingServer: false,
    timeout: 90_000,
  },
});
