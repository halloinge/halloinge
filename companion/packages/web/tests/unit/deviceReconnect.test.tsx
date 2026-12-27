// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { fireEvent, getByRole, getByLabelText } from "@testing-library/dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import DeviceReconnectCallout from "../../src/components/SettingsDevices/DeviceReconnectCallout";
import { parseDevicePairingCode } from "../../src/components/SettingsDevices/pairingCode";

const mocks = vi.hoisted(() => ({ reconnect: vi.fn(), unwrap: vi.fn(), scanValue: "" }));
vi.mock("ducks/devices", () => ({ devicesApi: { useReconnectDevicePairingMutation: () => [mocks.reconnect] } }));
vi.mock("components/Scanner/ScanButton", () => ({ default: ({ setValue, buttonText, disabled }: any) =>
  <button type="button" disabled={disabled} onClick={() => setValue(mocks.scanValue)}>{buttonText}</button> }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const now = new Date("2026-11-09T12:00:00Z");
const old = new Date(now.getTime() - 11 * 60_000).toISOString();
const pairing = { pairingId: "a".repeat(32), pairingSecret: "b".repeat(64) };
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.clearAllMocks();
  mocks.reconnect.mockReturnValue({ unwrap: mocks.unwrap });
  mocks.unwrap.mockResolvedValue({ status: "claimed" });
  mocks.scanValue = JSON.stringify(pairing);
  container = document.createElement("div");
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
});
const render = (lastSeenAt: string | null = old, online = false, id = "device-one") => act(async () => {
  root.render(<DeviceReconnectCallout key={id} deviceId={id} lastSeenAt={lastSeenAt}
    liveState={{ online, state: null, changedAt: old }} />);
});
const click = (name: string) => act(async () => { getByRole(container, "button", { name, exact: true }).click(); });

test.each([null, "invalid", "2026-11-09T11:51:00Z", "2026-11-09T11:50:00Z", "2026-11-09T12:01:00Z"])(
  "hides reconnect for missing, invalid, recent, exactly ten-minute or future contact (%s)", async (value) => {
    await render(value);
    expect(container.textContent).toBe("");
  }
);
test("shows only after ten minutes and hides again when online", async () => {
  await render("2026-11-09T11:50:00Z");
  expect(container.textContent).toBe("");
  await act(async () => vi.advanceTimersByTime(1_000));
  expect(container.textContent).toContain("Neu verbinden");
  await render(old, true);
  expect(container.textContent).toBe("");
});
test("opening and cancelling keep the old pairing untouched", async () => {
  await render();
  await click("Neu verbinden");
  expect(container.textContent).toContain("QR-Code scannen");
  expect(container.textContent).toContain("bisherige Kopplung bleibt");
  await click("Abbrechen");
  expect(container.textContent).toContain("Neu verbinden");
  expect(mocks.reconnect).not.toHaveBeenCalled();
});
test("scans into the selected existing device and distinguishes approval from online status", async () => {
  await render();
  await click("Neu verbinden");
  await click("QR-Code scannen");
  expect(mocks.reconnect).toHaveBeenCalledTimes(1);
  expect(mocks.reconnect).toHaveBeenCalledWith({ deviceId: "device-one", ...pairing });
  expect(container.textContent).toContain("Kopplung bestätigt");
  expect(container.textContent).not.toContain("Gerät wieder verbunden");
  await render(old, true);
  expect(container.textContent).toContain("Gerät wieder verbunden");
  await render(old, false, "device-two");
  expect(container.textContent).toContain("Neu verbinden");
  expect(container.textContent).not.toContain("Kopplung bestätigt");
});
test("rejects invalid QR codes without changing the device and supports manual retry", async () => {
  await render();
  await click("Neu verbinden");
  mocks.scanValue = "invalid-code";
  await click("QR-Code scannen");
  expect(container.textContent).toContain("Ungültiger Verbindungscode");
  expect(mocks.reconnect).not.toHaveBeenCalled();
  await act(async () => fireEvent.change(getByLabelText(container, "Verbindungscode alternativ eingeben"), { target: { value: JSON.stringify(pairing) } }));
  await click("Verbinden");
  expect(mocks.reconnect).toHaveBeenCalledWith({ deviceId: "device-one", ...pairing });
  expect(container.textContent).toContain("Kopplung bestätigt");
});
test("blocks repeated requests while pending and displays server errors without losing the existing entry", async () => {
  let reject: (error: unknown) => void;
  mocks.unwrap.mockReturnValue(new Promise((_, rejectPromise) => { reject = rejectPromise; }));
  await render();
  await click("Neu verbinden");
  await click("QR-Code scannen");
  expect((getByRole(container, "button", { name: "QR-Code scannen" }) as HTMLButtonElement).disabled).toBe(true);
  await click("QR-Code scannen");
  expect(mocks.reconnect).toHaveBeenCalledTimes(1);
  await act(async () => reject({ data: { message: "Dieser QR-Code gehört zu einem anderen gekoppelten Gerät." } }));
  expect(container.textContent).toContain("anderen gekoppelten Gerät");
  expect((getByRole(container, "button", { name: "QR-Code scannen" }) as HTMLButtonElement).disabled).toBe(false);
});
test("accepts the existing JSON, URL and scanner formats", () => {
  expect(parseDevicePairingCode(JSON.stringify(pairing))).toEqual(pairing);
  expect(parseDevicePairingCode(`https://example.test/?pairingId=${pairing.pairingId}&pairingSecret=${pairing.pairingSecret}`)).toEqual(pairing);
  expect(parseDevicePairingCode({ getText: () => JSON.stringify(pairing) })).toEqual(pairing);
});
