// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { fireEvent, screen } from "@testing-library/dom";
import { afterEach, expect, test, vi } from "vitest";
import LocationSelect from "../../src/components/SettingsApps/components/WeatherSettings/LocationSelect";

const { search } = vi.hoisted(() => ({ search: vi.fn() }));
vi.mock("ducks/appsApi", () => ({ appsApi: { useGetWeatherLocationsQuery: search } }));
let root: Root;
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.clearAllMocks();
});

async function renderSelect(value = "Leipzig") {
  vi.useFakeTimers();
  search.mockReturnValue({ currentData: [{ id: 1, label: "Berlin, Deutschland", location: "Berlin,DE" }] });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const onChange = vi.fn();
  await act(async () => root.render(<LocationSelect patientId="patient" name="location" value={value} onChange={onChange} onBlur={() => {}} />));
  return { input: screen.getByRole("combobox", { name: "Standort" }), onChange };
}

test("debounces search and selects a suggested location using the keyboard", async () => {
  const { input, onChange } = await renderSelect();
  expect(screen.getByText("Leipzig")).toBeTruthy();
  await act(async () => fireEvent.change(input, { target: { value: "Ber" } }));
  expect(search.mock.calls.at(-1)?.[1].skip).toBe(true);
  await act(async () => vi.advanceTimersByTime(300));
  expect(search).toHaveBeenLastCalledWith({ patientId: "patient", q: "Ber" }, { skip: false });
  expect(screen.getByRole("option", { name: "Berlin, Deutschland" })).toBeTruthy();
  await act(async () => fireEvent.keyDown(input, { key: "Home" }));
  await act(async () => fireEvent.keyDown(input, { key: "Enter" }));
  expect(onChange).toHaveBeenCalledWith("Berlin,DE");
});

test("hides stale suggestions while the search text changes", async () => {
  const { input } = await renderSelect();
  await act(async () => fireEvent.change(input, { target: { value: "Ber" } }));
  await act(async () => vi.advanceTimersByTime(300));
  expect(screen.getByRole("option", { name: "Berlin, Deutschland" })).toBeTruthy();
  await act(async () => fireEvent.change(input, { target: { value: "Ham" } }));
  expect(screen.queryByRole("option", { name: "Berlin, Deutschland" })).toBeNull();
});

test("allows manual entry when location search fails", async () => {
  const { input, onChange } = await renderSelect("");
  search.mockReturnValue({ isError: true });
  await act(async () => fireEvent.change(input, { target: { value: "Mein Ort" } }));
  await act(async () => vi.advanceTimersByTime(300));
  expect(screen.getByRole("status").textContent).toContain("nicht erreichbar");
  await act(async () => fireEvent.click(screen.getByRole("option", { name: "„Mein Ort“ manuell übernehmen" })));
  expect(onChange).toHaveBeenCalledWith("Mein Ort");
});
