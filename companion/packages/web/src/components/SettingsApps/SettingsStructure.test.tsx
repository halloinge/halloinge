import React, { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { screen } from "@testing-library/dom";
import DeviceDiagnostics from "./components/DeviceDiagnostics";
import DisplaySettings from "./components/DisplaySettings";

vi.mock("components/VideoCall", () => ({
  useVideoCall: () => ({ callState: { phase: "idle" }, isSignalingReady: true, startCall: vi.fn() }),
}));
vi.mock("ducks/devices", () => ({ devicesApi: { useSearchDevicesQuery: () => ({ currentData: [{ id: "device", kind: "avatarmediki" }] }) } }));
vi.mock("react-redux", () => ({ useSelector: () => ({ online: true, state: { performance: {}, wifi: {}, battery: {} } }) }));
vi.mock("components/SettingsApps/AppSettingsPanel", () => ({ default: ({ title, children, embedded }: any) => <section>{!embedded && <h1>{title}</h1>}{children}</section> }));
vi.mock("./components/DeviceDiagnostics/RemoteWifi", () => ({ default: () => <div>WLAN-Steuerung</div> }));
vi.mock("./components/DeviceDiagnostics/MemoryDiagnostics", () => ({ default: () => <div>Speicherverlauf</div> }));
vi.mock("./components/BrightnessSettings", () => ({ default: ({ embedded }: any) => <div>{embedded ? "Eingebettete Helligkeit" : "Separate Helligkeit"}</div> }));
vi.mock("./components/CameraSettings", () => ({ default: ({ embedded }: any) => <div>{embedded ? "Eingebettete Kamera" : "Separate Kamera"}</div> }));
let root: Root;
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
async function render(element: React.ReactElement) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root.render(element); });
}
afterEach(async () => { await act(async () => root?.unmount()); document.body.innerHTML = ""; });
test("network page contains connections but no CPU or memory diagnostics", async () => {
  await render(<DeviceDiagnostics patient={{ id: "patient" }} section="network" />);
  expect(screen.getByRole("heading", { name: "Internet & Verbindungen" })).toBeTruthy();
  expect(screen.getByText("WLAN-Steuerung")).toBeTruthy();
  expect(screen.getByText("Mobilfunk / SIM")).toBeTruthy();
  expect(screen.queryByText("CPU")).toBeNull();
  expect(screen.queryByText("Speicherverlauf")).toBeNull();
});
test("maintenance page contains device diagnostics without network controls", async () => {
  await render(<DeviceDiagnostics patient={{ id: "patient" }} />);
  expect(screen.getByRole("heading", { name: "Status & Wartung" })).toBeTruthy();
  expect(screen.getByText("CPU", { selector: "article header span" })).toBeTruthy();
  expect(screen.getByText("Akku")).toBeTruthy();
  expect(screen.getByText("Speicherverlauf")).toBeTruthy();
  expect(screen.queryByText("WLAN-Steuerung")).toBeNull();
});
test("screen and camera share one page title", async () => {
  await render(<DisplaySettings patient={{ id: "patient" }} />);
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(screen.getByText("Eingebettete Helligkeit")).toBeTruthy();
  expect(screen.getByText("Eingebettete Kamera")).toBeTruthy();
});
