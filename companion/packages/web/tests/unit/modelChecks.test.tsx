// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { fireEvent, getByLabelText, getByText } from "@testing-library/dom";
import { expect, test } from "vitest";
import ModelChecks from "../../src/components/SettingsApps/components/DeviceDiagnostics/ModelChecks";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

test("requires real observations, persists by profile and lets us remove a model", async () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const render = (profile: string, deviceId: string) => act(async () => root.render(
    <ModelChecks key={profile + deviceId} profile={profile} deviceId={deviceId} model="Tablet 1" />
  ));
  await render("p", "one");
  const button = getByText(container, "Prüfergebnis speichern") as HTMLButtonElement;
  await act(async () => { fireEvent.change(getByLabelText(container, "System und App-Version"), { target: { value: "Demo 1" } }); });
  expect(button.disabled).toBe(true);
  await act(async () => { fireEvent.change(getByLabelText(container, "Kamera"), { target: { value: "2" } }); });
  expect(button.disabled).toBe(false);
  await act(async () => { fireEvent.click(button); });
  expect(container.querySelector("tbody")?.textContent).toContain("Eingeschränkt");
  await render("q", "three");
  expect(container.querySelector("tbody")).toBeNull();
  await render("p", "two");
  expect(container.querySelector("tbody")?.textContent).toContain("Tablet 1 · Demo 1");
  await act(async () => { fireEvent.click(getByText(container, "Eintrag löschen")); });
  await render("p", "one");
  expect(container.querySelector("tbody")).toBeNull();
  await act(async () => root.unmount());
});
