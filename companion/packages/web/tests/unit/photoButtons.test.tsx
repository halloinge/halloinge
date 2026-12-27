// @vitest-environment jsdom
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { fireEvent, screen } from "@testing-library/dom";
import { expect, test, vi } from "vitest";
import PhotoButtons from "../../src/components/SettingsApps/components/ControllerSettings/PhotoButtons";

function Editor() {
  const [buttons, change] = useState<React.ComponentProps<typeof PhotoButtons>["buttons"]>([]);
  return <PhotoButtons buttons={buttons} contacts={[{ name: "Anna", id: "anna" }]}
    stations={[{ id: "wdr-2", name: "WDR 2" }]} onChange={change} />;
}

test("previews a photo button without calling and prints only its local template", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
  const request = vi.spyOn(globalThis, "fetch");
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  try {
    await act(async () => root.render(<Editor />));
    const click = async (name: string) => act(async () => {
      fireEvent.click(screen.getByRole("button", { name }));
    });
    await click("Fototaste hinzufügen");
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Beschriftung"), { target: { value: "Anna" } });
      fireEvent.change(screen.getByLabelText("Aktion"), { target: { value: "call:anna" } });
    });
    await click("1 · Anna");
    expect(screen.getByText("Taste 1 · Anna anrufen")).toBeTruthy();
    expect(request).not.toHaveBeenCalled();
    await click("Tastenbilder drucken");
    expect(print).toHaveBeenCalledOnce();
    await click("Taste entfernen");
    expect(screen.queryByText("Tastenbilder drucken")).toBeNull();
  } finally {
    await act(async () => root.unmount());
    document.body.innerHTML = "";
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

test("matches a normalized NFC UID with an enabled app and prints a card", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const print = vi.spyOn(window, "print").mockImplementation(() => {
    expect(document.body.dataset.printCards).toBe("cards");
  });
  const changed = vi.fn();
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  try {
    await act(async () => root.render(<PhotoButtons cards contacts={[]} stations={[]}
      buttons={[{ name: "Wetter", action: "photos" }]} onChange={changed} />));
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Kartenkennung (UID)"), { target: { value: "04:ab:cd:ef" } });
      fireEvent.change(screen.getByLabelText("Aktion"), { target: { value: "app:weather" } });
      fireEvent.click(screen.getByRole("button", { name: "Karten drucken" }));
    });
    expect(changed.mock.calls[0][0][0].uid).toBe("04ABCDEF");
    expect(changed.mock.calls[1][0][0]).toMatchObject({ action: "app", target: "weather" });
    expect(print).toHaveBeenCalledOnce();
    expect(document.body.dataset.printCards).toBeUndefined();
  } finally {
    await act(async () => root.unmount());
    document.body.innerHTML = "";
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
