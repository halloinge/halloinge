// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { fireEvent, getByLabelText } from "@testing-library/dom";
import { expect, test, vi } from "vitest";
import DeviceDiagnostics from "../../src/components/SettingsApps/components/DeviceDiagnostics";

const data = vi.hoisted(() => ({ devices: [
  { id: "first", kind: "avatarmediki", name: "Tablet A" },
  { id: "second", kind: "avatarmediki", name: "Tablet B" },
], state: { deviceLive: {
  first: { online: true, state: { network: { mobileHardware: { status: "available", product: "Latitude A", modems: [] } } } },
  second: { online: false, state: { network: { mobileHardware: { status: "available", product: "Latitude B", modems: [] } } } },
} } }));
vi.mock("components/VideoCall", () => ({
  useVideoCall: () => ({ callState: { phase: "idle" }, isSignalingReady: true, startCall: vi.fn() }),
}));
vi.mock("ducks/devices", () => ({ devicesApi: { useSearchDevicesQuery: () => ({ currentData: data.devices, isLoading: false }) } }));
vi.mock("react-redux", () => ({ useSelector: (select: any) => select(data.state) }));
vi.mock("components/SettingsApps/AppSettingsPanel", () => ({ default: ({ children }: any) => <div>{children}</div> }));
vi.mock("../../src/components/SettingsApps/components/DeviceDiagnostics/RemoteWifi", () => ({
  default: ({ deviceId }: any) => <div>WLAN-Ziel: {deviceId}</div>,
}));
vi.mock("../../src/components/SettingsApps/components/DeviceDiagnostics/MemoryDiagnostics", () => ({ default: () => null }));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

test("selects each device's own diagnostics and Wi-Fi target and handles a removed selection", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<DeviceDiagnostics patient={{ id: "patient" }} section="network" />));
    expect(container.textContent).toContain("Latitude A");
    expect(container.textContent).not.toContain("Latitude B");
    await act(async () => fireEvent.change(getByLabelText(container, "Gerät auswählen"), { target: { value: "second" } }));
    expect(container.textContent).toContain("Latitude B");
    expect(container.textContent).not.toContain("Latitude A");
    expect(container.textContent).toContain("WLAN-Ziel: second");
    expect(container.textContent).toContain("Gerät offline");
    data.devices = data.devices.slice(0, 1);
    await act(async () => root.render(<DeviceDiagnostics patient={{ id: "patient" }} section="network" />));
    expect(container.textContent).toContain("Latitude A");
    expect(container.textContent).toContain("WLAN-Ziel: first");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});


test("ages the displayed result even if no new live state arrives", async () => {
  const { default: MobileHardwareDiagnostics } = await import("../../src/components/SettingsApps/components/DeviceDiagnostics/MobileHardwareDiagnostics");
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-12T10:00:00Z"));
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () => root.render(<MobileHardwareDiagnostics online value={{
      status: "available", checkedAt: new Date().toISOString(), manufacturer: null, product: null,
      serviceTag: null, radioEnabled: null, modems: [],
    }} />));
    expect(container.textContent).toContain("Aktuelle Geräteprüfung");
    await act(async () => vi.advanceTimersByTime(90_000));
    expect(container.textContent).toContain("Keine aktuelle Prüfung");
  } finally {
    await act(async () => root.unmount());
    vi.useRealTimers();
  }
});
