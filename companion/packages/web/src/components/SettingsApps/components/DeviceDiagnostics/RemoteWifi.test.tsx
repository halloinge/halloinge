import React, { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import {
  fireEvent as domFireEvent,
  screen,
  waitFor,
} from "@testing-library/dom";
const roots: Root[] = [];
async function render(element: React.ReactElement) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);
  await act(async () => root.render(element));
  return {
    rerender: (next: React.ReactElement) => act(async () => root.render(next)),
  };
}
const fireEvent = {
  click: (element: Element) =>
    act(async () => {
      domFireEvent.click(element);
    }),
  change: (element: Element, options: unknown) =>
    act(async () => {
      domFireEvent.change(element, options);
    }),
};
(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
import RemoteWifi from "./RemoteWifi";

const mocks = vi.hoisted(() => ({ send: vi.fn().mockResolvedValue({}) }));
vi.mock("components/CompanionSync/deviceCommands", () => ({
  sendDeviceCommand: mocks.send,
}));
afterEach(() => {
  act(() => {
    roots.splice(0).forEach((root) => root.unmount());
  });
  document.body.innerHTML = "";
  vi.useRealTimers();
  mocks.send.mockReset().mockResolvedValue({});
});
const state = {
  available: true,
  modeAvailable: true,
  mode: "wifi-preferred",
  networks: [{ ssid: "Home", security: "wpa", signal: 85, active: true }],
};

test("automatically scans and displays selectable nearby networks", async () => {
  await render(<RemoteWifi deviceId="test" online state={state} />);
  await waitFor(() =>
    expect(mocks.send).toHaveBeenCalledWith({
      deviceId: "test",
      type: "wifi.scan",
    })
  );
  await waitFor(() =>
    expect(
      (
        screen.getByRole("button", {
          name: "Home · verbunden",
        }) as HTMLButtonElement
      ).disabled
    ).toBe(false)
  );
  await fireEvent.click(
    screen.getByRole("button", { name: "Home · verbunden" })
  );
  expect(
    screen.getByRole("heading", { name: "Mit „Home“ verbinden" })
  ).toBeTruthy();
  expect(screen.getByLabelText("WLAN-Passwort")).toBeTruthy();
  expect(screen.getByText("Signal: 85 % · WPA")).toBeTruthy();
});

test("WLAN-only requires warning acknowledgement before sending a mode change", async () => {
  await render(<RemoteWifi deviceId="test" online state={state} />);
  await waitFor(() =>
    expect(
      (
        screen
          .getByRole("button", { name: "WLAN-Netze suchen" })
          .closest("fieldset") as HTMLFieldSetElement
      ).disabled
    ).toBe(false)
  );
  await fireEvent.click(screen.getByText("Verbindungsmodus & SIM-Ersatz"));
  await fireEvent.change(screen.getByLabelText("Verbindung verwenden"), {
    target: { value: "wifi-only" },
  });
  expect(screen.getByRole("alert").textContent).toContain(
    "nicht mehr aus der Ferne"
  );
  const button = screen.getByRole("button", {
    name: "Verbindungsmodus übernehmen",
  }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  await fireEvent.click(
    screen.getByLabelText("Ich möchte den SIM-Ersatz ausschalten.")
  );
  expect(button.disabled).toBe(false);
  await fireEvent.click(button);
  await waitFor(() =>
    expect(mocks.send).toHaveBeenCalledWith({
      deviceId: "test",
      type: "wifi.mode",
      payload: { mode: "wifi-only" },
    })
  );
});

test("SIM-only never automatically scans or enables Wi-Fi", async () => {
  await render(
    <RemoteWifi
      deviceId="test"
      online
      state={{ ...state, mode: "sim-only", networks: [] }}
    />
  );
  expect(mocks.send).not.toHaveBeenCalled();
  expect(
    (
      screen
        .getByRole("button", { name: "WLAN-Netze suchen" })
        .closest("fieldset") as HTMLFieldSetElement
    ).disabled
  ).toBe(true);
});

test("refreshes in the background without clearing a selected network or password", async () => {
  vi.useFakeTimers();
  await render(<RemoteWifi deviceId="test" online state={state} />);
  await fireEvent.click(
    screen.getByRole("button", { name: "Home · verbunden" })
  );
  await fireEvent.change(screen.getByLabelText("WLAN-Passwort"), {
    target: { value: "test-password" },
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(30_000);
  });
  expect(mocks.send).toHaveBeenCalledTimes(2);
  expect(
    (screen.getByLabelText("WLAN-Passwort") as HTMLInputElement).value
  ).toBe("test-password");
});

test("rescans on reconnection and renders the newly reported connection", async () => {
  const view = await render(
    <RemoteWifi deviceId="test" online state={state} connectedSsid="Home" />
  );
  await view.rerender(
    <RemoteWifi
      deviceId="test"
      online={false}
      state={state}
      connectedSsid="Home"
    />
  );
  expect(screen.getByText("Zuletzt gemeldetes WLAN")).toBeTruthy();
  await view.rerender(
    <RemoteWifi
      deviceId="test"
      online
      state={state}
      connectedSsid="New network"
    />
  );
  expect(mocks.send).toHaveBeenCalledTimes(2);
  expect(screen.getByText("New network")).toBeTruthy();
});

test("waits for connection confirmation without overlapping scans, then refreshes automatically", async () => {
  vi.useFakeTimers();
  await render(<RemoteWifi deviceId="test" online state={state} />);
  await fireEvent.click(
    screen.getByRole("button", { name: "Home · verbunden" })
  );
  await fireEvent.change(screen.getByLabelText("WLAN-Passwort"), {
    target: { value: "test-password" },
  });
  let complete!: (value: unknown) => void;
  mocks.send.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      })
  );
  await fireEvent.click(
    screen.getByRole("button", { name: "Mit diesem WLAN verbinden" })
  );
  expect(mocks.send).toHaveBeenLastCalledWith({
    deviceId: "test",
    type: "wifi.connect",
    payload: {
      ssid: "Home",
      security: "wpa",
      passphrase: "test-password",
      hidden: false,
    },
  });
  expect(screen.getByText(/Das Gerät verbindet sich/)).toBeTruthy();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60_000);
  });
  expect(mocks.send).toHaveBeenCalledTimes(2);
  await act(async () => {
    complete({});
  });
  expect(mocks.send).toHaveBeenCalledTimes(3);
  expect(mocks.send).toHaveBeenLastCalledWith({
    deviceId: "test",
    type: "wifi.scan",
  });
  expect(screen.getByText(/Das neue WLAN ist verbunden/)).toBeTruthy();
});

test("retries a failed automatic scan and stops scanning after unmount", async () => {
  vi.useFakeTimers();
  mocks.send.mockRejectedValueOnce(new Error("Suche fehlgeschlagen"));
  await render(<RemoteWifi deviceId="test" online state={state} />);
  expect(screen.getByText(/Suche fehlgeschlagen/)).toBeTruthy();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(30_000);
  });
  expect(mocks.send).toHaveBeenCalledTimes(2);
  expect(screen.queryByText(/Suche fehlgeschlagen/)).toBeNull();
  await act(async () => {
    roots.splice(0).forEach((root) => root.unmount());
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(60_000);
  });
  expect(mocks.send).toHaveBeenCalledTimes(2);
});

test("pauses discovery in hidden tabs and refreshes on return", async () => {
  vi.useFakeTimers();
  const visibility = vi.spyOn(document, "visibilityState", "get");
  visibility.mockReturnValue("visible");
  try {
    await render(<RemoteWifi deviceId="test" online state={state} />);
    visibility.mockReturnValue("hidden");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(mocks.send).toHaveBeenCalledTimes(1);
    visibility.mockReturnValue("visible");
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(mocks.send).toHaveBeenCalledTimes(2);
  } finally {
    visibility.mockRestore();
  }
});

test("reports connection failure visibly and refreshes the actual device state", async () => {
  await render(<RemoteWifi deviceId="test" online state={state} />);
  await fireEvent.click(
    screen.getByRole("button", { name: "Home · verbunden" })
  );
  await fireEvent.change(screen.getByLabelText("WLAN-Passwort"), {
    target: { value: "test-password" },
  });
  mocks.send.mockRejectedValueOnce(new Error("WLAN-Passwort falsch"));
  await fireEvent.click(
    screen.getByRole("button", { name: "Mit diesem WLAN verbinden" })
  );
  expect(screen.getByRole("alert").textContent).toBe("WLAN-Passwort falsch");
  expect(mocks.send).toHaveBeenLastCalledWith({
    deviceId: "test",
    type: "wifi.scan",
  });
});
