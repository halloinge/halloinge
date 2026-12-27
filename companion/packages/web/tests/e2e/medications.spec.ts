import { expect, test } from "@playwright/test";
import { createTemporaryOrganization, maybeDeleteOrganization } from "./utils/app";

test("opens the ANABOX connection for a new patient under Apps", async ({ page, request }) => {
  const org = await createTemporaryOrganization(page);
  try {
    await page.goto(`/${org}/apps/medication-plan`);
    await expect(page.getByLabel("ANABOX-smart-API-Key")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("ANABOX-smart-API-Key")).toHaveValue("");
  } finally {
    await maybeDeleteOrganization(page, org, request);
  }
});
