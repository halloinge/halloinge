// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { fireEvent, screen } from "@testing-library/dom";
import { afterEach, expect, test, vi } from "vitest";
import { useForm } from "react-hook-form";
import ControllerSettings from "../../src/components/SettingsApps/components/ControllerSettings";

const { save, fixture } = vi.hoisted(() => ({ save: vi.fn(), fixture: { entry: {} as any } }));
vi.mock("react-router-dom", () => ({ useLocation: () => ({ search: "" }) }));
vi.mock("react-redux", () => ({ useSelector: () => undefined }));
vi.mock("ducks/appsApi", () => ({ appsApi: {} }));
vi.mock("ducks/devices", () => ({ devicesApi: { useSearchDevicesQuery: () => ({ data: [] }) } }));
vi.mock("components/CompanionSync/deviceCommands", () => ({ sendDeviceCommand: vi.fn() }));
vi.mock("helpers/useSettingsFormNew", () => ({
  default: ({ prepareFormEntry, prepareSubmit }: any) => {
    const form = useForm({ defaultValues: prepareFormEntry(fixture.entry) });
    return { form, onSubmit: form.handleSubmit((values) => save(prepareSubmit(values))) };
  },
}));
vi.mock("components/SettingsContent/SettingsContentWrapper", () => ({
  default: ({ children, onSubmit }: any) => (
    <form onSubmit={onSubmit}>{children}<button type="submit">Speichern</button></form>
  ),
}));
let root: Root;
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.innerHTML = "";
  save.mockClear();
});
test.each([undefined, "formal", "informal"])("loads address %s, saves both choices and preserves other settings", async (addressMode) => {
  fixture.entry = { deviceUi: { addressMode, cardActivation: "doubleTap", reduceMotion: true,
    textSize: "large", announceSelection: true, dataSaver: true,
    swipeGestures: false, buttonSounds: false, powerButtonMode: "screen-off" } };
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<ControllerSettings patient={{ id: "patient" }} organization="org" />));
  const select = screen.getByRole("combobox", { name: "Anrede in der Device App" }) as HTMLSelectElement;
  expect(select.value).toBe(addressMode || "formal");
  expect(screen.getByText(/In der Companion App bleiben wir beim Du/)).toBeTruthy();
  for (const choice of ["informal", "formal"]) {
    await act(async () => fireEvent.change(select, { target: { value: choice } }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Speichern" })));
    expect(save.mock.calls.at(-1)?.[0].deviceUi).toEqual({
      ...fixture.entry.deviceUi, addressMode: choice,
    });
  }
});
