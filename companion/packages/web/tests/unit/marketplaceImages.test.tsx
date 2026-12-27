// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, screen, within } from "@testing-library/dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { marketplaceApi, type Installation } from "ducks/marketplace";
import AppStore from "components/SettingsApps/components/Marketplace";
import { signedRelease } from "../marketplaceFixtures";

const request = vi.hoisted(() => vi.fn());
const scroll = vi.fn();
vi.mock("ducks/emptyApi", async () => {
  const { createApi } = await import("@reduxjs/toolkit/query/react");
  return { emptySplitApi: createApi({ baseQuery: request, endpoints: () => ({}), tagTypes: ["apps"] }) };
});
vi.mock("ducks/devices", () => ({ devicesApi: { useSearchDevicesQuery: () => ({ currentData: [] }) } }));
vi.mock("components/SettingsApps/AppSettingsPanel", () => ({
  default: ({ children }: React.PropsWithChildren) => children,
}));
vi.mock("components/SettingsApps/components/Marketplace/Builtins", () => ({ default: () => null }));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

const path = "marketplace/patients/p1";
const { package: pkg, github } = signedRelease;
const image = pkg.manifest.sdkVersion === 2 ? pkg.manifest.backend!.image : "";
const fixed = image.replace("a".repeat(64), "b".repeat(64));
let root: Root;
let reset: () => void;
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const click = (node: Element) =>
  act(async () => {
    fireEvent.click(node);
  });
const posts = (url: string) =>
  request.mock.calls
    .map(([args]) => args)
    .filter((args) => args.url === path + url)
    .map((args) => args.body);

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  scroll.mockClear();
  HTMLElement.prototype.scrollIntoView = scroll;
  Object.assign(HTMLDialogElement.prototype, {
    showModal() {
      this.setAttribute("open", "");
    },
    close() {
      this.removeAttribute("open");
    },
  });
  root = createRoot(document.body.appendChild(document.createElement("div")));
});

afterEach(() => {
  act(() => root.unmount());
  reset();
  request.mockReset();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

async function openStore(canManageImages: boolean, deny = false) {
  const store = configureStore({
    reducer: { [marketplaceApi.reducerPath]: marketplaceApi.reducer },
    middleware: (getDefault) => getDefault().concat(marketplaceApi.middleware),
  });
  reset = () => store.dispatch(marketplaceApi.util.resetApiState());
  let allowed = false;
  let installations: Installation[] = [];
  request.mockImplementation(async ({ url, method }) => {
    if (url === path) return { data: { canManage: true, canManageImages, catalog: [], installations } };
    if (url === path + "/runner/images")
      return { data: { images: allowed ? [image] : [], staticImages: [fixed] } };
    if (url === path + "/github/preview") return { data: { ...signedRelease, backendAvailable: allowed } };
    if (method === "POST" && url === path + "/runner/approve") {
      if (deny) return { error: { status: 409 } };
      allowed = true;
      return { data: { ready: true } };
    }
    if (method === "POST" && url === path + "/runner/revoke") {
      allowed = false;
      return { data: { ready: true } };
    }
    if (url === path + "/" + pkg.manifest.id && method === "PUT" && allowed) {
      installations = [
        {
          installationId: "i1",
          appId: pkg.manifest.id,
          enabled: true,
          package: pkg,
          source: "github",
          github,
          digest: github.digest,
          deviceIds: [],
          items: [],
        },
      ];
      return { data: {} };
    }
    if (url === path + "/" + pkg.manifest.id && method === "DELETE") {
      installations = [];
      return { data: {} };
    }
    throw new Error("Unexpected request " + url);
  });
  await act(async () =>
    root.render(
      <Provider store={store}>
        <AppStore patient={{ id: "p1" }} organization="o1" />
      </Provider>
    )
  );
  await act(async () => {
    fireEvent.change(screen.getByLabelText("GitHub-Repository"), { target: { value: github.repository } });
  });
  await click(button("Release prüfen"));
}

test("group administrators cannot list or approve server images", async () => {
  await openStore(false);
  expect(screen.getByRole("alert").textContent).toContain("Serververwaltung");
  expect(screen.queryByText("Docker-Freigaben")).toBeNull();
  expect(screen.queryByText("Image serverweit freigeben")).toBeNull();
  expect(posts("/runner/images")).toEqual([]);
  await click(screen.getByLabelText(/Fingerabdruck abgeglichen/));
  expect(scroll).not.toHaveBeenCalled();
  expect(button("Installieren").disabled).toBe(true);
});

test("a failed release check never enables installation", async () => {
  await openStore(true, true);
  await click(screen.getByLabelText(/Fingerabdruck abgeglichen/));
  await click(button("Image serverweit freigeben"));
  expect(screen.getByRole("alert").textContent).toContain("Freigabe abgelehnt");
  expect(button("Installieren").disabled).toBe(true);
});

test("operators approve exact digests separately from installing, revoke, and restore an installed release", async () => {
  await openStore(true);
  expect(button("Image serverweit freigeben").disabled).toBe(true);
  expect(screen.getByText(image)).toBeTruthy();
  expect(screen.getByText(/Wähle danach unten/)).toBeTruthy();
  await click(screen.getByLabelText(/Fingerabdruck abgeglichen/));
  expect(scroll).toHaveBeenCalledWith({ block: "nearest" });
  expect(button("Installieren").disabled).toBe(true);
  expect(posts("/runner/approve")).toEqual([]);
  await click(button("Image serverweit freigeben"));
  expect(posts("/runner/approve")).toEqual([{ github, image }]);
  expect(posts("/" + pkg.manifest.id)).toEqual([]);
  await click(button("Installieren"));
  expect(posts("/" + pkg.manifest.id)).toEqual([{ github, deviceIds: [] }]);
  await click(screen.getByText("Freigegebene Images (2)"));
  expect(screen.getByText(fixed)).toBeTruthy();
  await click(button("Widerrufen"));
  expect(posts("/runner/revoke")).toEqual([]);
  await click(button("Serverweit widerrufen"));
  expect(posts("/runner/revoke")).toEqual([{ image }]);
  await click(button("Image prüfen"));
  expect(button("Image serverweit freigeben").disabled).toBe(true);
  await click(screen.getByLabelText(/Fingerabdruck abgeglichen/));
  await click(button("Image serverweit freigeben"));
  expect(posts("/runner/approve")).toEqual([
    { github, image },
    { github, image },
  ]);
  expect(button("App öffnen")).toBeTruthy();
  await click(screen.getByText(/Verwalten ·/));
  await click(button("Entfernen"));
  await click(within(screen.getByRole("dialog")).getByRole("button", { name: "Entfernen" }));
  expect(screen.queryByText(/Verwalten ·/)).toBeNull();
  expect(button("Widerrufen")).toBeTruthy();
});
