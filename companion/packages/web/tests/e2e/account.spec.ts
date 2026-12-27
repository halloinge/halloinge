import { expect, test } from "@playwright/test";
import { expectGroupSelectionOrOnboarding } from "./utils/app";
import { captureMilestone } from "./utils/screenshots";

test.describe("Authenticated account navigation", () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test("opens group selection and account settings", async ({
    page,
  }, testInfo) => {
    await page.goto("/?show=always");
    await expectGroupSelectionOrOnboarding(page);
    await captureMilestone(page, testInfo, "02-groups.png");

    await page
      .getByRole("button", { name: "Account" })
      .or(page.getByRole("link", { name: "Account" }))
      .first()
      .click();

    await expect(page.getByText("Account Settings")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByLabel("First name")).toBeVisible();
    await expect(page.getByLabel("Last name")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Email" })).toBeVisible();
    await expect(page.getByLabel(/^Language/)).toBeVisible();
    await expect(page.getByText("Advanced Settings")).toBeVisible();
    await captureMilestone(page, testInfo, "03-account.png");
  });

  test("generates an API token from account settings", async ({
    page,
  }, testInfo) => {
    const tokenName = `Hallo Inge E2E token ${Date.now()}`;
    const rawToken = "a".repeat(64);
    const createdToken = {
      id: "507f1f77bcf86cd799439016",
      name: tokenName,
      raw: rawToken,
      createdAt: new Date("2026-05-29T10:00:00.000Z").toISOString(),
    };
    let createPayload: Record<string, unknown> | undefined;
    let tokens: typeof createdToken[] = [];

    await page.route(/\/tokens(?:\?|$)/, async (route) => {
      if (route.request().method() === "POST") {
        createPayload = route.request().postDataJSON();
        tokens = [createdToken];

        await route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify(createdToken),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ results: tokens }),
      });
    });

    await page.goto("/account");
    await expect(page.getByText("API for Developers")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByRole("button", { name: "Generate Token" })).toBeVisible();
    await captureMilestone(page, testInfo, "19-account-api-tokens.png");

    await page.getByRole("button", { name: "Generate Token" }).click();
    await expect(
      page.getByRole("heading", { name: "Create new API token" }),
    ).toBeVisible({ timeout: 30_000 });
    await page.getByLabel("Description").fill(tokenName);
    await captureMilestone(page, testInfo, "20-account-api-token-create.png");

    await page.getByRole("button", { name: "Create" }).click();

    await expect.poll(() => createPayload).toMatchObject({ name: tokenName });
    await expect(
      page.getByText("Your new token has been generated"),
    ).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("textbox", { name: "Token", exact: true })).toHaveValue(rawToken);

    await page.getByRole("dialog").getByText("Close", { exact: true }).click();
    await expect(page.getByText(tokenName)).toBeVisible({ timeout: 30_000 });
  });
});
