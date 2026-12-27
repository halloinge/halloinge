import { expect, test } from "@playwright/test";
import {
  createTemporaryOrganization,
  maybeDeleteOrganization,
} from "./utils/app";
import { captureMilestone } from "./utils/screenshots";

type DeviceResponse = {
  id: string;
  deviceId: string;
  kind: string;
  organization: string;
  patient?: string | null;
  alarmEnable?: string | number;
  takeOffsetTime?: string | number;
  meta?: {
    name?: string;
  };
};

const testDeviceId = "anabox-smart-e2e";
const testDeviceObjectId = "507f1f77bcf86cd799439013";

test.describe("Device settings", () => {
  let createdOrganizationId: string | undefined;

  test.afterEach(async ({ page, request }) => {
    await page.unrouteAll({ behavior: "ignoreErrors" });

    if (!createdOrganizationId) return;

    await maybeDeleteOrganization(page, createdOrganizationId, request);
    createdOrganizationId = undefined;
  });

  test("updates device settings and reloads saved values", async ({
    page,
  }, testInfo) => {
    createdOrganizationId = await createTemporaryOrganization(page);

    let currentDevice: DeviceResponse = {
      id: testDeviceObjectId,
      deviceId: testDeviceId,
      kind: "anabox-smart",
      organization: createdOrganizationId,
      patient: null,
      alarmEnable: "alarm-2",
      takeOffsetTime: "10800",
      meta: {
        name: "Original settings device",
      },
    };
    let updatePayload: Record<string, unknown> | undefined;

    await page.route(/\/devices\?/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ results: [currentDevice] }),
      });
    });

    await page.route(/\/users\?/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ results: [] }),
      });
    });

    await page.route(`**/devices/${testDeviceObjectId}`, async (route) => {
      if (route.request().resourceType() === "document") {
        await route.continue();
        return;
      }

      if (route.request().method() === "POST") {
        updatePayload = route.request().postDataJSON();
        currentDevice = {
          ...currentDevice,
          ...updatePayload,
          id: testDeviceObjectId,
          kind: "anabox-smart",
          organization: createdOrganizationId!,
          meta: {
            ...currentDevice.meta,
            ...((updatePayload?.meta as DeviceResponse["meta"]) || {}),
          },
        };
      }

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(currentDevice),
      });
    });

    await page.goto(`/${createdOrganizationId}/devices/${testDeviceObjectId}`);
    await expect(
      page
        .getByRole("heading", { name: "Edit Hallo Inge" })
        .or(page.getByText("Edit Hallo Inge"))
        .first(),
    ).toBeVisible({ timeout: 30_000 });

    const nameInput = page.getByRole("textbox", { name: "Name" });
    await expect(nameInput).toHaveValue("Original settings device", {
      timeout: 30_000,
    });
    await nameInput.fill("Kitchen dispenser");
    await captureMilestone(page, testInfo, "17-device-settings-edit.png");

    await page.getByTestId("crud-submit-button").click();

    await expect.poll(() => updatePayload).toMatchObject({
      deviceId: testDeviceId,
      organization: createdOrganizationId,
      patient: null,
      meta: {
        name: "Kitchen dispenser",
      },
    });
    await expect(
      page.getByText("Hallo Inge was updated successfully"),
    ).toBeVisible({ timeout: 30_000 });

    // Companion edits must leave the dispenser-specific settings untouched.
    expect(updatePayload).not.toHaveProperty("alarmEnable");
    expect(updatePayload).not.toHaveProperty("takeOffsetTime");
    await page.reload();
    await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue(
      "Kitchen dispenser",
      { timeout: 30_000 },
    );
    await captureMilestone(page, testInfo, "18-device-settings-saved.png");
  });
});
