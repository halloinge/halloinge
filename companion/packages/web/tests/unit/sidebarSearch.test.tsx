// @vitest-environment jsdom
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { fireEvent, getByRole } from "@testing-library/dom";
import { expect, test, vi } from "vitest";
import SettingsWithSidebar from "../../src/components/Settings/SettingsWithSidebar";

vi.mock("../../src/components/Settings/settingsSidebar.module.scss", () => ({ default: {} }));
vi.mock("ui/platform", () => ({ useIsDesktop: () => true }));
vi.mock("react-router-dom", () => ({ useParams: () => ({}) }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (s: string) => s }), Trans: ({ children }: any) => children }));
vi.mock("i18next", () => ({ default: { t: (s: string) => s } }));
vi.mock("components/ButtonRouter", () => ({ default: () => null }));
vi.mock("components/Repeater", () => ({ default: () => null }));
vi.mock("components/HelmetMeta/HelmetTitle", () => ({ default: () => null }));
vi.mock("components/SettingsContent/SettingsContentWrapper", () => ({ default: () => null }));
vi.mock("components/Status", () => ({ default: ({ children }: any) => children }));
vi.mock("components/ItemSwipe", () => ({ ItemSwipe: () => null }));
vi.mock("../../src/components/Settings/SettingsHeader", () => ({ SettingsHeader: ({ search }: any) => search }));
vi.mock("../../src/components/Settings/components/ContentNewButton", () => ({ default: () => null }));
vi.mock("../../src/components/Settings/components/SidebarHeaderButton", () => ({ default: () => null }));
// Exercise the real Search and its nested clear icon.
vi.mock("ui", async (importOriginal) => ({
  ...await importOriginal<any>(),
  Sidebar: ({ sidebar, children }: any) => <div>{sidebar}{children}</div>,
  SidebarScroll: ({ children }: any) => <div>{children}</div>,
}));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

test("typing, Enter and clearing via button or SVG restore all results", async () => {
  const updates = vi.fn();
  function Harness() {
    const [search, setSearch] = useState("");
    const results = ["Medikamenteneinnahme", "Wetter"].filter((name) => name.toLowerCase().includes(search.toLowerCase()));
    return <SettingsWithSidebar settingsOverview={{
      name: "Apps", organizationId: "organization", entry: {},
      filteredDataArray: results, allQuery: { isSuccess: true }, searchObject: { search },
      updateSearch: (event: any, now: boolean) => { updates(event.target.value, now); setSearch(event.target.value); },
    }} sidebarList={<div data-testid="results">{results.join(",")}</div>} details={<div>Active medication page</div>} />;
  }
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<Harness />));
    const input = getByRole(container, "textbox") as HTMLInputElement;
    for (const clearTarget of ["button", "svg"]) {
      await act(async () => fireEvent.change(input, { target: { value: "Medikament" } }));
      expect(updates).toHaveBeenLastCalledWith("Medikament", false);
      expect(container.querySelector('[data-testid="results"]')?.textContent).toBe("Medikamenteneinnahme");
      await act(async () => fireEvent.keyDown(input, { key: "Enter" }));
      expect(updates).toHaveBeenLastCalledWith("Medikament", true);
      const button = container.querySelector("button.ui-search-close")!;
      await act(async () => fireEvent.click(clearTarget === "svg" ? button.querySelector("svg")! : button));
      expect(updates).toHaveBeenLastCalledWith("", true);
      expect(input.value).toBe("");
      expect(container.querySelector('[data-testid="results"]')?.textContent).toBe("Medikamenteneinnahme,Wetter");
      expect(container.textContent).toContain("Active medication page");
    }
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
