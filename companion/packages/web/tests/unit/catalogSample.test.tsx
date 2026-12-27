// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { fireEvent, screen } from "@testing-library/dom";
import { expect, test, vi } from "vitest";
import { catalog, identifyPackage } from "../../../api/src/marketplace/packages";
import { CatalogSample } from "components/SettingsApps/components/Marketplace/CatalogSample";
import { resolveImport, validPackage } from "components/SettingsApps/components/Marketplace/package";

vi.mock("react-i18next", async importOriginal => ({
  ...await importOriginal<typeof import("react-i18next")>(),
  useTranslation: () => ({ t: (key: string) => key }),
}));

test("the shipped templates are interactive, private imports with no changes to the original content", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    const items = catalog.filter(validPackage);
    expect(items.map(pkg => pkg.manifest.id)).toEqual(expect.arrayContaining([
      "official.erzaehlkarten", "community.ratespiel", "community.ausflug", "community.einkaufsliste",
    ]));
    for (const pkg of items) {
      const original = JSON.stringify(pkg);
      await act(async () => root.render(<CatalogSample key={pkg.manifest.id} pkg={pkg} />));
      expect(screen.queryByRole("link")).toBeNull();
      const panel = container.querySelector("details")!;
      await act(async () => {
        panel.open = true;
        fireEvent(panel, new Event("toggle"));
      });
      if (pkg.companion.type === "cards") {
        await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Weiter" })); });
        expect(screen.getByText(pkg.companion.cards[1].title)).toBeTruthy();
      } else {
        const first = screen.getByRole("checkbox", { name: pkg.companion.quickAdd[0] });
        await act(async () => { fireEvent.click(first); });
        expect((first as HTMLInputElement).checked).toBe(true);
      }
      const link = screen.getByRole("link") as HTMLAnchorElement;
      const template = JSON.parse(decodeURIComponent(link.href.split(",")[1]));
      expect(link.download).toBe(template.manifest.id + ".omat");
      expect(identifyPackage(resolveImport(template, items)).source).toBe("private");
      expect(template.device).toEqual(pkg.device);
      expect(template.companion).toEqual(pkg.companion);
      expect(JSON.stringify(pkg)).toBe(original);
    }
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
