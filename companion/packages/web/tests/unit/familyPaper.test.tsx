// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { fireEvent, screen } from "@testing-library/dom";
import { expect, test, vi } from "vitest";
import FamilyPaper from "../../src/components/SettingsApps/components/PhotoSettings/FamilyPaper";

vi.mock("react-i18next", async importOriginal => ({
  ...await importOriginal<typeof import("react-i18next")>(),
  useTranslation: () => ({ t: (key: string) => key }),
}));

const { send, state } = vi.hoisted(() => ({
  send: vi.fn(() => ({ unwrap: () => Promise.resolve() })),
  state: { revision: 1, published: null, draft: { pages: [{ headline: "Atlas", text: "Gestern am See." }, { headline: "Tor", text: "Das erste Tor!" }] } },
}));
vi.mock("ducks/appsApi", () => ({ appsApi: {
  useGetFamilyPaperQuery: () => ({ currentData: state }),
  useUpdateFamilyPaperMutation: () => [send, {}],
} }));

test("a shared draft can be reordered, previewed, printed and deliberately published", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const render = async () => act(async () => root.render(<FamilyPaper patientId="me" photos={[]} urls={{}} />));
  const click = async (name: string) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
  try {
    await render();
    expect(screen.queryByText("Mit dem Tablet teilen")).toBeNull();
    await click("Auf die Titelseite");
    await click("Vorschau vor dem Teilen");
    await click("In großer Schrift drucken");
    expect(print).toHaveBeenCalledOnce();
    expect(send).not.toHaveBeenCalled();
    await click("Mit dem Tablet teilen");
    expect(send).toHaveBeenCalledWith({ patientId: "me", action: "publish", revision: 1, issue: { pages: [...state.draft.pages].reverse() } });
    await click("Vorschau vor dem Teilen");
    state.revision = 2;
    await render();
    await click("Mit dem Tablet teilen");
    expect(send).toHaveBeenCalledOnce();
    expect(screen.getByText("Aktuellen Stand laden")).toBeTruthy();
  } finally {
    await act(async () => root.unmount());
    document.body.innerHTML = "";
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
