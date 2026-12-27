import { assertTestTargets, authState } from "./targets";
import { test as setup } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { expectGroupSelectionOrOnboarding } from "./utils/app";

const authFile = authState();

setup("authenticate", async ({ page }) => {
  assertTestTargets(process.env);
  const email = process.env.PLAYWRIGHT_AUTH_EMAIL;
  const password = process.env.PLAYWRIGHT_AUTH_PASSWORD;

  if (!email || !password) {
    throw new Error(
      "Set PLAYWRIGHT_AUTH_EMAIL and PLAYWRIGHT_AUTH_PASSWORD before running authenticated Playwright tests.",
    );
  }

  await page.goto("/login");
  await page.locator("#signupButton").click();
  await page.locator('[name="name"]').fill("Local Fixture");
  await page.locator('[name="email"]').fill(email);
  await page.locator('[name="password"]').fill(password);
  await page
    .locator('[name="setup"]')
    .fill(process.env.PLAYWRIGHT_SETUP_TOKEN!);
  await page.locator("#loginButton").click();
  await expectGroupSelectionOrOnboarding(page);
  fs.mkdirSync(path.dirname(authFile), { recursive: true, mode: 0o700 });
  const state = await page.context().storageState();
  fs.writeFileSync(authFile, JSON.stringify(state), {
    mode: 0o600,
    flag: "wx",
  });
});
