import { expect, test } from "@playwright/test";
import { createTemporaryOrganization, maybeDeleteOrganization } from "./utils/app";
import { captureMilestone } from "./utils/screenshots";

test.describe("Authenticated route coverage", () => {
  let createdOrganizationId: string | undefined;

  test.afterEach(async ({ page, request }) => {
    if (!createdOrganizationId) return;

    await maybeDeleteOrganization(page, createdOrganizationId, request);
    createdOrganizationId = undefined;
  });

  test("opens primary organization routes and tools", async ({ page }, testInfo) => {
    createdOrganizationId = await createTemporaryOrganization(page);

    for (const route of [
      "dashboard",
      "apps",
      "apps/calendar",
      "apps/medication-plan",
      "users",
      "devices",
      "advanced",
    ]) {
      await page.goto(`/${createdOrganizationId}/${route}`);
      await expect(page).toHaveURL(new RegExp(`/${createdOrganizationId}/${route}(?:[?/#]|$)`));
      if (route === "apps/calendar") {
        await expect(page.getByRole("button", { name: "Termin hinzufügen" })).toBeVisible();
        await captureMilestone(page, testInfo, "03-calendar.png");
      }
    }
    await expect(page.getByText("Manage group")).toBeVisible();
  });
});
