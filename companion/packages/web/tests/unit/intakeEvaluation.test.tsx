// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { fireEvent, screen } from "@testing-library/dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ fetchPage: vi.fn(), abort: vi.fn() }));
vi.mock("ducks/appsApi", () => ({ appsApi: { useLazyGetMedicationIntakeReportQuery: () => [mocks.fetchPage] } }));
import IntakeEvaluation from "../../src/components/SettingsApps/components/MedicationIntakeDetection/IntakeEvaluation";
let root: Root;
beforeEach(() => {
  vi.clearAllMocks();
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  const element = document.createElement("div"); document.body.append(element); root = createRoot(element);
  mocks.fetchPage.mockImplementation(() => ({ abort: mocks.abort, unwrap: async () => ({
    results: [{ key: "test", scheduledAt: "2026-10-15T08:00:00Z", names: ["Testmedikament"] }], nextCursor: null, asOf: "2026-10-15T09:00:00Z",
  }) }));
});
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; });
const render = async (patientId = "patient-a") => { await act(async () => root.render(<IntakeEvaluation key={patientId} patientId={patientId} patientName={patientId === "patient-a" ? "Erika Mustermann" : "Max Beispiel"} />)); };
const exportButton = () => screen.getByRole("button", { name: "Excel exportieren" }) as HTMLButtonElement;

it("loads patient-specific data, excludes tests and updates the selected range", async () => {
  await render();
  expect(mocks.fetchPage).toHaveBeenCalledWith(expect.objectContaining({ patientId: "patient-a", includeTests: "false" }));
  expect(screen.getByRole("cell", { name: "Testmedikament", exact: true })).toBeTruthy();
  expect(exportButton().disabled).toBe(false);
  expect(screen.getByText("Erika Mustermann")).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByLabelText("Testläufe einbeziehen")));
  expect(mocks.fetchPage).toHaveBeenLastCalledWith(expect.objectContaining({ includeTests: "true" }));
  await act(async () => fireEvent.change(screen.getByLabelText("Von"), { target: { value: "" } }));
  expect(exportButton().disabled).toBe(true);
  expect(screen.queryByText("Testmedikament")).toBeNull();
});

it("does not offer partial results when a later page fails", async () => {
  mocks.fetchPage.mockReturnValueOnce({ abort: mocks.abort, unwrap: async () => ({ results: [{ key: "one", scheduledAt: "2026-10-15T08:00:00Z" }], nextCursor: "next", asOf: "now" }) })
    .mockReturnValueOnce({ abort: mocks.abort, unwrap: async () => { throw new Error("offline"); } });
  await render();
  expect(screen.getByText(/nicht vollständig geladen/)).toBeTruthy();
  expect(exportButton().disabled).toBe(true);
});

it("discards a delayed response after switching patients", async () => {
  let finish: (value: unknown) => void;
  mocks.fetchPage.mockReturnValueOnce({ abort: mocks.abort, unwrap: () => new Promise(resolve => { finish = resolve; }) });
  await render();
  expect(exportButton().disabled).toBe(true);
  await render("patient-b");
  await act(async () => finish!({ results: [{ key: "old", scheduledAt: "2026-10-15T08:00:00Z", names: ["Alter Patient"] }], nextCursor: null, asOf: "now" }));
  expect(mocks.abort).toHaveBeenCalled();
  expect(screen.queryByText("Alter Patient")).toBeNull();
  expect(screen.queryByText("Erika Mustermann")).toBeNull();
  expect(screen.getByText("Max Beispiel")).toBeTruthy();
  expect(mocks.fetchPage).toHaveBeenLastCalledWith(expect.objectContaining({ patientId: "patient-b" }));
});
