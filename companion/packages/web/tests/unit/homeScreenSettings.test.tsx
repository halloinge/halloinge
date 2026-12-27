// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { fireEvent, screen } from "@testing-library/dom";
import { afterEach, expect, test, vi } from "vitest";
import { useForm } from "react-hook-form";
import HomeScreenSettings from "../../src/components/SettingsApps/components/HomeScreenSettings";

const { save } = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("react-router-dom", () => ({ useLocation: () => ({ search: "" }) }));
vi.mock("ducks/appsApi", () => ({ appsApi: {
  useGetPhotosQuery: () => ({ currentData: [] }),
  useGetHomeScreenTextsQuery: () => ({ currentData: [] }),
} }));
vi.mock("helpers/useSettingsFormNew", () => ({
  default: ({ prepareFormEntry, prepareSubmit }: any) => {
    const form = useForm({ defaultValues: prepareFormEntry({}) });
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
test("weather and calendar toggles update the preview and submitted settings", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<HomeScreenSettings patient={{ id: "patient" }} organization="org" />));
  expect(screen.queryByText("Ruhig und aktuell")).toBeNull();
  expect(screen.getByLabelText("Beispielwetter")).toBeTruthy();
  const weather = screen.getByRole("checkbox", { name: "Aktuelles Wetter anzeigen" });
  await act(async () => fireEvent.click(weather));
  expect(screen.queryByLabelText("Beispielwetter")).toBeNull();
  await act(async () => fireEvent.click(screen.getByRole("checkbox", { name: "Nächsten Termin anzeigen" })));
  expect(screen.queryByText("Spaziergang um 14:30 Uhr")).toBeNull();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Speichern" })));
  expect(save).toHaveBeenLastCalledWith({ homeScreen: { showWeather: false, showNextCalendarEntry: false, albumItem: null, announcement: null } });
  await act(async () => fireEvent.click(weather));
  expect(screen.getByLabelText("Beispielwetter")).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Speichern" })));
  expect(save.mock.calls.at(-1)?.[0].homeScreen.showWeather).toBe(true);
});
