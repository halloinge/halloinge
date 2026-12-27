import { expect, test } from "@playwright/test";
import {
  createTemporaryOrganization,
  maybeDeleteOrganization,
} from "./utils/app";
import { captureMilestone } from "./utils/screenshots";

test.describe("User management", () => {
  let createdOrganizationId: string | undefined;

  test.afterEach(async ({ page, request }) => {
    await page.unrouteAll({ behavior: "ignoreErrors" });

    if (!createdOrganizationId) return;

    await maybeDeleteOrganization(page, createdOrganizationId, request);
    createdOrganizationId = undefined;
  });

  test("invites a user and shows the pending invite link", async ({
    page,
  }, testInfo) => {
    createdOrganizationId = await createTemporaryOrganization(page);

    const invitedUser = {
      id: "507f1f77bcf86cd799439012",
      email: "inge-e2e-invite@example.com",
      status: "invited",
      role: "user",
      category: "relative",
      organization: createdOrganizationId,
      inviteCode: "inge-e2e-invite-code",
      meta: {},
    };
    let invitePayload: Record<string, unknown> | undefined;

    await page.route("**/users", async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }

      invitePayload = route.request().postDataJSON();

      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify(invitedUser),
      });
    });

    await page.route(`**/users/${invitedUser.id}`, async (route) => {
      if (route.request().resourceType() === "document") {
        await route.continue();
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(invitedUser),
      });
    });

    await page.goto(`/${createdOrganizationId}/users/new`);
    await expect(page.getByText(/Create patient|Invite user/).first()).toBeVisible({
      timeout: 30_000,
    });
    await page.locator("label", { hasText: "Invite user" }).click();
    await expect(page.getByText("Invite user").first()).toBeVisible();
    await page.getByText("Invite user", { exact: true }).last().click();
    await page.getByLabel("email").fill(invitedUser.email);
    await captureMilestone(page, testInfo, "11-user-invite-form.png");

    await page
      .getByTestId("crud-submit-button")
      .or(page.getByRole("button", { name: "Invite" }))
      .click();

    await expect.poll(() => invitePayload).toMatchObject({
      email: invitedUser.email,
      category: "relative",
      role: "user",
      organization: createdOrganizationId,
    });
    await expect(page).toHaveURL(
      new RegExp(`/${createdOrganizationId}/users/${invitedUser.id}`),
      { timeout: 30_000 },
    );
    // Delivery is simulated. The pending invitation must survive a reload.
    await page.reload();
    await expect(page.getByRole("heading", { name: invitedUser.email })).toBeVisible();
    await expect(page.getByText("Waiting to join the group")).toBeVisible();
    await expect(page.locator("input[readonly]")).toHaveValue(
      new RegExp(`/${createdOrganizationId}/invite/${invitedUser.inviteCode}$`),
    );
    await captureMilestone(page, testInfo, "12-user-invite-pending.png");
  });

  for (const email of ["", "invalid-email", "inge-e2e-invite@example.com"]) {
    test(`creates a patient after switching back from an invitation (${email || "empty email"})`, async ({ page }) => {
      createdOrganizationId = await createTemporaryOrganization(page);
      const patient = {
        id: "507f1f77bcf86cd799439016",
        role: "patient",
        category: "patient",
        organization: createdOrganizationId,
        timezone: "Europe/Berlin",
        meta: { firstName: "Switch", lastName: "Patient" },
      };
      let createPayload: Record<string, unknown> | undefined;

      await page.route("**/users", async (route) => {
        if (route.request().method() !== "POST") {
          await route.continue();
          return;
        }
        createPayload = route.request().postDataJSON();
        await route.fulfill({ json: patient, status: 201 });
      });
      await page.route(`**/users/${patient.id}`, async (route) => {
        if (route.request().resourceType() === "document") {
          await route.continue();
          return;
        }
        await route.fulfill({ json: patient });
      });

      await page.goto(`/${createdOrganizationId}/users/new`);
      await page.getByLabel("First name").fill(patient.meta.firstName);
      await page.getByLabel("Last name").fill(patient.meta.lastName);
      await page.locator("label", { hasText: "Invite user" }).click();
      await page.getByLabel("email").fill(email);
      await page.locator("label", { hasText: "Add Patient" }).click();
      await expect(page.getByLabel("email")).toHaveCount(0);
      await expect(page.getByLabel("First name")).toHaveValue(patient.meta.firstName);
      await expect(page.getByLabel("Last name")).toHaveValue(patient.meta.lastName);
      await page.getByTestId("crud-submit-button").click();

      await expect.poll(() => createPayload).toMatchObject({
        role: patient.role,
        category: patient.category,
        organization: patient.organization,
        meta: patient.meta,
      });
      expect(createPayload).not.toHaveProperty("email");
      await expect(page).toHaveURL(
        new RegExp(`/${createdOrganizationId}/users/${patient.id}`),
      );
    });
  }

  test("updates a patient profile and reloads saved values", async ({
    page,
  }, testInfo) => {
    createdOrganizationId = await createTemporaryOrganization(page);

    const managedUserId = "507f1f77bcf86cd799439014";
    let managedUser = {
      id: managedUserId,
      role: "patient",
      category: "patient",
      organization: createdOrganizationId,
      timezone: "Europe/Berlin",
      meta: {
        firstName: "Original",
        lastName: "Patient",
      },
    };
    let updatePayload: Record<string, unknown> | undefined;

    await page.route(/\/users\?/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ results: [managedUser] }),
      });
    });

    await page.route(`**/users/${managedUserId}`, async (route) => {
      if (route.request().resourceType() === "document") {
        await route.continue();
        return;
      }

      if (route.request().method() === "POST") {
        updatePayload = route.request().postDataJSON();
        managedUser = {
          ...managedUser,
          ...updatePayload,
          id: managedUserId,
          organization: createdOrganizationId!,
          meta: {
            ...managedUser.meta,
            ...((updatePayload?.meta as typeof managedUser.meta) || {}),
          },
        };
      }

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(managedUser),
      });
    });

    await page.goto(`/${createdOrganizationId}/users/${managedUserId}`);
    await expect(page.getByLabel("First name")).toHaveValue("Original", {
      timeout: 30_000,
    });
    await page.getByLabel("First name").fill("Updated");
    await page.getByLabel("Last name").fill("Patient");
    await captureMilestone(page, testInfo, "13-user-profile-edit.png");

    await page.getByTestId("crud-submit-button").click();

    await expect.poll(() => updatePayload).toMatchObject({
      organization: createdOrganizationId,
      role: "patient",
      category: "patient",
      timezone: "Europe/Berlin",
      meta: {
        firstName: "Updated",
        lastName: "Patient",
      },
    });
    await expect(page.getByText("updated").first()).toBeVisible({
      timeout: 30_000,
    });

    await page.reload();
    await expect(page.getByLabel("First name")).toHaveValue("Updated", {
      timeout: 30_000,
    });
    await expect(page.getByLabel("Last name")).toHaveValue("Patient");
    await captureMilestone(page, testInfo, "14-user-profile-saved.png");
  });

  test("removes a pending invitation", async ({ page }, testInfo) => {
    createdOrganizationId = await createTemporaryOrganization(page);

    const invitedUserId = "507f1f77bcf86cd799439015";
    let deleteRequested = false;
    let users = [
      {
        id: invitedUserId,
        email: "inge-e2e-remove-invite@example.com",
        status: "invited",
        role: "user",
        category: "relative",
        organization: createdOrganizationId,
        inviteCode: "inge-e2e-remove-invite-code",
        meta: {},
      },
    ];

    await page.route(/\/users\?/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ results: users }),
      });
    });

    await page.route(`**/users/${invitedUserId}`, async (route) => {
      if (route.request().resourceType() === "document") {
        await route.continue();
        return;
      }

      if (route.request().method() === "DELETE") {
        deleteRequested = true;
        const [deletedUser] = users;
        users = [];

        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(deletedUser),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(users[0]),
      });
    });

    await page.goto(`/${createdOrganizationId}/users/${invitedUserId}`);
    await expect(page.getByText("Waiting to join the group")).toBeVisible({
      timeout: 30_000,
    });
    await captureMilestone(page, testInfo, "15-user-invite-delete-question.png");

    await page.getByTestId("delete-button").click();
    await expect(
      page.getByText("Are you sure that you want to remove the invitation?"),
    ).toBeVisible({ timeout: 30_000 });
    await page
      .locator(".ui-modal")
      .getByRole("button", { name: "Remove" })
      .click();

    await expect.poll(() => deleteRequested).toBeTruthy();
    await expect(
      page.getByRole("heading", { name: "Delete successful" }),
    ).toBeVisible({ timeout: 30_000 });
    await captureMilestone(page, testInfo, "16-user-invite-deleted.png");
  });
});
