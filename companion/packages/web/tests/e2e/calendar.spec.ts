import { expect, test } from "@playwright/test";
import { createTemporaryOrganization, maybeDeleteOrganization } from "./utils/app";

test("persists an appointment change and cancels then confirms deletion under Apps", async ({
  page,
  request,
}) => {
  const org = await createTemporaryOrganization(page);
  try {
    await page.goto(`/${org}/apps/calendar`);
    const add = page.getByRole("button", { name: "Termin hinzufügen" });
    const title = page.getByLabel("Titel", { exact: true }).first();
    const save = async () => {
      const response = page.waitForResponse(
        (res) => /\/v1\/apps\/[a-f0-9]{24}$/.test(res.url()) && res.request().method() === "POST"
      );
      await page
        .getByRole("button", { name: /^(Kalender speichern|Speichern)$/ })
        .first()
        .click();
      expect((await response).ok()).toBe(true);
      await page.reload();
      await expect(add).toBeVisible();
    };
    await add.click();
    await title.fill("Besuch");
    await save();
    await expect(title).toHaveValue("Besuch");
    await title.fill("Spaziergang");
    await save();
    const remove = page.getByRole("button", { name: "Termin Spaziergang entfernen" });
    await remove.click();
    await page.getByRole("dialog").getByRole("button", { name: "Abbrechen" }).click();
    await expect(title).toHaveValue("Spaziergang");
    await remove.click();
    await page.getByRole("dialog").getByRole("button", { name: "Entfernen" }).click();
    await save();
    await expect(page.getByText("Noch keine Termine")).toBeVisible();
  } finally {
    await maybeDeleteOrganization(page, org, request);
  }
});
