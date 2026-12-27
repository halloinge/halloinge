import { expect, test } from "vitest";
import { addedPermissions, type FramePackage } from "components/SettingsApps/components/Marketplace/package";

test("new permissions are reported per surface and never confused with removals", () => {
  const original: FramePackage["manifest"] = {
    sdkVersion: 2, id: "community.test", name: "Test", version: "1.0.0", network: [],
    permissions: { device: [], companion: ["backend.invoke"] },
  };
  expect(addedPermissions(original, original)).toEqual([]);
  expect(addedPermissions({ ...original, permissions: { device: ["backend.invoke"], companion: [] } }, original))
    .toEqual(["Gerät · Eingaben an den App-Container senden"]);
});
