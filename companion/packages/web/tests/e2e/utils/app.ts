import { assertTestTargets } from "../targets";
import {
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { apiJson } from "./api";

export const groupSelectionOrOnboarding = (page: Page): Locator =>
  page
    .getByRole("heading", { name: "Your groups" })
    .or(page.getByRole("heading", { name: "Welcome!" }))
    .or(page.getByRole("heading", { name: "Create new group" }))
    .or(page.getByText("Get started"))
    .or(page.getByRole("button", { name: "Create group" }))
    .or(page.getByRole("link", { name: "Today" }))
    .or(page.getByRole("link", { name: "Medications" }))
    .or(page.getByRole("button", { name: "Assign user" }));

export async function expectGroupSelectionOrOnboarding(page: Page) {
  const readyState = groupSelectionOrOnboarding(page).first();
  const refetchButton = page.getByRole("button", { name: "Refetch" });

  await readyState.waitFor({ state: "visible", timeout: 10_000 }).catch(() => {
    return undefined;
  });

  if (await refetchButton.isVisible().catch(() => false)) {
    await refetchButton.click();
  }

  await expect(readyState).toBeVisible({ timeout: 30_000 });
}

export async function startCreateGroupFlow(page: Page) {
  assertTestTargets(process.env);
  await page.goto("/?show=always");
  await expectGroupSelectionOrOnboarding(page);

  const addGroupButton = page
    .getByTestId("repeater-add-button")
    .or(page.getByRole("button", { name: "Create group" }))
    .or(page.getByRole("link", { name: /New group|Create new group/ }));

  await addGroupButton.first().click();
}

export async function createTemporaryOrganization(page: Page): Promise<string> {
  await startCreateGroupFlow(page);

  await expect(
    page.getByRole("heading", { name: /Create new group|Welcome!/ }),
  ).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Continue" }).click();

  const patientHeading = page.getByRole("heading", {
    name: "What is the patients name?",
  });
  const deviceHeading = page.getByRole("heading", { name: /Connect/ });

  await expect(patientHeading.or(deviceHeading).first()).toBeVisible({
    timeout: 30_000,
  });

  if (await patientHeading.isVisible()) {
    await page.getByText("I`m the patient").click();
  }

  await expect(deviceHeading).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Skip step" }).click();

  await expect(
    page.getByRole("heading", { name: "Setup complete" }),
  ).toBeVisible({ timeout: 30_000 });
  await page.locator("#continueSuccessButton").click();

  await expect(page).toHaveURL(/\/[^/]+\/dashboard/, { timeout: 30_000 });

  return new URL(page.url()).pathname.split("/")[1];
}

export async function maybeDeleteOrganization(
  page: Page,
  organizationId: string,
  request?: APIRequestContext,
) {
  assertTestTargets(process.env);
  if (request && process.env.PLAYWRIGHT_CLEANUP_VIA_API === "1") {
    try {
      await apiJson(page, request, `/organizations/${organizationId}`, {
        method: "DELETE",
        expectedStatus: [200, 204, 404],
      });
      return;
    } catch {
      console.warn("Local test cleanup will use the UI.");
    }
  }

  await page.goto(`/${organizationId}/organization`);
  await expect(
    page.getByText(/Manage group|Organization settings/),
  ).toBeVisible({
    timeout: 30_000,
  });

  const organizationName = await page
    .getByLabel(/Name of the group|Name of the organization/)
    .first()
    .inputValue();

  await page.getByTestId("delete-button").last().click();

  const modal = page
    .locator(".ui-modal")
    .or(page.locator("[role='dialog']"))
    .last();

  await expect(modal).toBeVisible({ timeout: 30_000 });

  const validationInput = modal.locator("input").first();

  if (await validationInput.isVisible()) {
    await validationInput.fill(organizationName);
  }

  await modal.getByRole("button", { name: "Delete" }).click();

  await expect(
    page.getByRole("heading", { name: "Delete successful" }),
  ).toBeVisible({ timeout: 30_000 });

  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/action=orgDeleted|show=always/, {
    timeout: 30_000,
  });
}
