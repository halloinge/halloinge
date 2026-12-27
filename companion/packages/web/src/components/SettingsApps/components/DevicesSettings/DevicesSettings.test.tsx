import React, { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/dom";
import DevicesSettings from "./index";
import BluetoothSettings from "../BluetoothSettings";
import { MemoryRouter } from "react-router-dom";

const mocks = vi.hoisted(() => ({ send: vi.fn().mockResolvedValue({}), online: true, puck: null as any }));
const speaker = { address: "AA:BB:CC:DD:EE:FF", name: "Sonos Roam 2", audioCapable: true, connected: false, paired: true };
vi.mock("components/CompanionSync/deviceCommands", () => ({ sendDeviceCommand: mocks.send }));
vi.mock("ducks/devices", () => ({ devicesApi: { useSearchDevicesQuery: () => ({ currentData: [{ id: "device-1", kind: "avatarmediki" }] }) } }));
vi.mock("react-redux", () => ({ useSelector: () => ({ online: mocks.online, state: { bluetooth: { available: true, devices: mocks.puck ? [mocks.puck] : [] }, audioOutput: {
  available: true, selectedDeviceAddress: null, activeDeviceAddress: null,
  devices: [speaker, { address: "11:22:33:44:55:66", name: "11-22-33-44-55-66" }],
}, volume: { percent: 40, muted: false }, audioDevices: { available: true, inputs: [{ deviceId: "mic-1", label: "USB-Mikrofon" }], outputs: [], selectedInputId: null } } }) }));
vi.mock("components/SettingsApps/AppSettingsPanel", () => ({ default: ({ children }: any) => <main>{children}</main> }));
let root: Root;
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
async function render(audio = false) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<MemoryRouter>{audio ? <DevicesSettings patient={{ id: "patient" }} /> : <BluetoothSettings patient={{ id: "patient" }} />}</MemoryRouter>));
}
afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.innerHTML = "";
  mocks.send.mockClear();
  mocks.online = true;
  mocks.puck = null;
});

test("shows names, reveals unknown devices and selects the correct speaker address", async () => {
  await render();
  expect(screen.getByText("Meine Geräte")).toBeTruthy();
  expect(screen.getByText("Sonos Roam 2")).toBeTruthy();
  expect(screen.queryByRole("slider", { name: "Lautstärke" })).toBeNull();

  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Verbinden" })));
  expect(mocks.send).toHaveBeenCalledWith({ deviceId: "device-1", type: "audio.output.select", payload: { target: speaker.address } });
  expect(screen.getByRole("status").textContent).toContain("Sonos Roam 2");
  const help = screen.getByText("Gerät nicht gefunden?").closest("details")!;
  expect(help.open).toBe(false);
  help.open = true;
  const more = screen.getByText("Andere Geräte (1)").closest("details")!;
  more.open = true;
  expect(screen.getByText("11:22:33:44:55:66")).toBeTruthy();
});

test("prevents connection attempts when the device is offline", async () => {
  mocks.online = false;
  await render();

  expect((screen.getByRole("button", { name: "Verbinden" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Geräte suchen" }) as HTMLButtonElement).disabled).toBe(true);
});

test("shows connection failures and allows retry", async () => {
  mocks.send.mockRejectedValueOnce(new Error("Lautsprecher nicht erreichbar"));
  await render();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Verbinden" })));
  expect(screen.getByRole("alert").textContent).toBe("Lautsprecher nicht erreichbar");
  expect((screen.getByRole("button", { name: "Verbinden" }) as HTMLButtonElement).disabled).toBe(false);
});

test("keeps volume and microphone on the audio page and links to Bluetooth", async () => {
  await render(true);
  expect(screen.queryByText("Meine Geräte")).toBeNull();
  expect(screen.getByRole("link", { name: "Bluetooth-Geräte verwalten" }).getAttribute("href")).toContain("/apps/bluetooth");
  expect(screen.getByRole("slider", { name: "Lautstärke" })).toBeTruthy();
  expect(screen.getByText("USB-Mikrofon")).toBeTruthy();

  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Lautstärke übernehmen" })); });
  expect(mocks.send).toHaveBeenCalledWith({ deviceId: "device-1", type: "volume.set", payload: { percent: 40 } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "USB-Mikrofon als Mikrofon verwenden" })); });
  expect(mocks.send).toHaveBeenCalledWith({ deviceId: "device-1", type: "audio.input.select", payload: { deviceId: "mic-1" } });
});

test("offers Puck settings and test mode through native commands on the selected device", async ({ onTestFinished }) => {
  const proto = HTMLDialogElement.prototype;
  if (!proto.showModal) {
    proto.showModal = function () {
      this.open = true;
    };
    proto.close = function () {
      this.open = false;
    };
    onTestFinished(() => {
      Reflect.deleteProperty(proto, "showModal");
      Reflect.deleteProperty(proto, "close");
    });
  }
  mocks.puck = { address: "22:33:44:55:66:77", name: "Puck.js 1234", kind: "puck", remembered: true, connected: true, motionAvailable: true,
    config: { motionEnabled: true, buttonEnabled: false, sensitivity: "medium", cooldownSeconds: 60 }, telemetry: { battery: 83, temperature: 22, light: .4 } };
  await render();
  screen.getByLabelText("Puck.js 1234: Einstellungen").closest("details")!.open = true;
  expect(screen.getByText("83 %")).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "60 Sekunden testen" })));
  expect(mocks.send).toHaveBeenLastCalledWith({ deviceId: "device-1", type: "bluetooth.manage", payload: { action: "test", address: mocks.puck.address } });
  await act(async () => fireEvent.change(screen.getByLabelText("Empfindlichkeit"), { target: { value: "high" } }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Speichern" })));
  expect(mocks.send).toHaveBeenLastCalledWith({ deviceId: "device-1", type: "bluetooth.manage", payload: { action: "configure", address: mocks.puck.address, config: { ...mocks.puck.config, sensitivity: "high" } } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Gerät entfernen" })));
  expect(screen.getByRole("button", { name: "Puck entfernen" })).toBeTruthy();
  expect(mocks.send).toHaveBeenCalledTimes(2);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Abbrechen" })));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(mocks.send).toHaveBeenCalledTimes(2);
});
