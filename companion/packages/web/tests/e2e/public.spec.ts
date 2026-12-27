import { expect, test } from "@playwright/test";
import { captureMilestone } from "./utils/screenshots";

test.describe("Public login", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("shows login actions", async ({ page }, testInfo) => {
    await page.goto("/login");

    await expect(page.getByRole("heading").first()).toContainText("Hallo Inge");
    await expect(page.getByRole("button", { name: "Login" })).toBeVisible();
    await expect(page.getByRole("button", { name: "New Account" })).toBeVisible();

    await captureMilestone(page, testInfo, "01-login.png");
  });

  test("loads the selected dictionary and local overrides when switching languages", async ({ page }) => {
    await page.goto("/login");
    const language = page.getByRole("combobox");
    await expect(language).toHaveValue("en");
    for (const [code, label] of [
      ["de", "Sprache"], ["fr", "Langue"], ["nl", "Taal"], ["et", "Keel"],
      ["se", "Språk"], ["cz", "Jazyk"], ["en", "Language"],
    ]) {
      await language.selectOption(code);
      await expect(language).toHaveAccessibleName(label);
      await expect(page.locator("html")).toHaveAttribute("lang", code);
      if (code === "de") await expect(page.getByRole("heading").first()).toContainText("Willkommen bei");
    }
  });

  test("shows redirect success message", async ({ page }, testInfo) => {
    await page.goto("/redirectsuccess?message=Email%20verified&success=true");

    await expect(page.getByText("Email verified")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();
    await captureMilestone(page, testInfo, "02-redirect-success.png");
  });
});
