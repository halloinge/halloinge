// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { fireEvent, screen } from "@testing-library/dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createInstance } from "i18next";
import { I18nextProvider } from "react-i18next";
import { createMemoryHistory } from "history";
import { Router } from "react-router-dom";
import Onboarding from "../../src/components/Onboarding";

const api = vi.hoisted(() => ({
  account: vi.fn(),
  createGroup: vi.fn(),
  updateGroup: vi.fn(),
  createPatient: vi.fn(),
  owner: vi.fn(),
  updateUser: vi.fn(),
  claim: vi.fn(),
}));

vi.mock("helpers/useAccount", () => ({ default: api.account }));
vi.mock("ducks/organizationsApi", () => ({
  organizationsApi: {
    useGetAllOrganizationsQuery: () => ({ data: [] }),
    useCreateSingleOrganizationsMutation: () => [api.createGroup],
    useUpdateSingleOrganizationsMutation: () => [api.updateGroup],
  },
}));
vi.mock("ducks/usersApi", () => ({
  usersApi: {
    useCreateSingleUsersMutation: () => [api.createPatient],
    useUpdateSingleUsersMutation: () => [api.updateUser],
    useLazyGetCurrentUserQuery: () => [api.owner],
  },
}));
vi.mock("ducks/devices", () => ({
  devicesApi: { useClaimDevicePairingMutation: () => [api.claim] },
}));
// The onboarding flow needs neither the camera nor the regular settings sidebar.
vi.mock("components/Scanner/ScanButton", () => ({ default: () => null }));
vi.mock("components/SettingsContent/SettingsContentWrapper", () => ({
  default: () => null,
}));

const result = (data: unknown) => ({ unwrap: async () => data });
const error = (status: number | string) => ({
  unwrap: async () => Promise.reject({ status }),
});
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  root = createRoot(document.body.appendChild(document.createElement("div")));
  vi.resetAllMocks();
  api.account.mockReturnValue({ user: {}, deviceOrigin: null });
  api.createGroup.mockReturnValue(result({ id: "group1" }));
  api.updateGroup.mockReturnValue(result({ id: "group1" }));
  api.createPatient.mockReturnValue(result({ id: "patient1" }));
  api.owner.mockReturnValue(result({ id: "owner1" }));
  api.updateUser.mockReturnValue(result({ id: "owner1" }));
  api.claim.mockReturnValue(
    result({ device: { id: "device1", patient: null } })
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function start(url = "/onboarding") {
  const history = createMemoryHistory({ initialEntries: [url] });
  const urls: string[] = [];
  history.listen(({ pathname, search }) => urls.push(pathname + search));
  const i18n = createInstance();
  await i18n.init({ lng: "en", resources: {}, showSupportNotice: false });
  await act(async () =>
    root.render(
      <I18nextProvider i18n={i18n}>
        <Router history={history}>
          <Onboarding />
        </Router>
      </I18nextProvider>
    )
  );
  return { history, urls };
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) => act(async () => button(name).click());
const fill = (name: string, value: string) =>
  act(async () => {
    fireEvent.change(screen.getByRole("textbox", { name }), {
      target: { value },
    });
  });

test("back preserves names, retry reuses the group, and pairing opens patient assignment", async () => {
  const deviceOrigin = "https://device.example.invalid";
  api.account.mockReturnValue({ user: {}, deviceOrigin });
  const { history, urls } = await start();
  await act(async () =>
    screen.getByRole("radio", { name: "Professional Usage" }).click()
  );
  await fill("Name of the organization", "Praxis Lindau");
  await press("Continue");
  await press("Back");
  expect(screen.getByDisplayValue("Praxis Lindau")).toBeTruthy();
  await press("Continue");
  await fill("First name", "Anna");
  await fill("Last name", "Sommer");
  await press("Continue");
  await press("Back");
  expect(screen.getByDisplayValue("Anna")).toBeTruthy();
  expect(screen.getByDisplayValue("Sommer")).toBeTruthy();
  await press("Continue");
  expect(
    screen.getByRole("link", { name: deviceOrigin }).getAttribute("href")
  ).toBe(deviceOrigin);

  api.createPatient.mockReturnValueOnce(error(400));
  const connect = button("Connect device");
  await act(async () => {
    connect.click();
    connect.click();
  });
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(api.createGroup).toHaveBeenCalledWith({
    values: { kind: "professional" },
  });
  expect(api.updateGroup).toHaveBeenCalledWith({
    id: "group1",
    values: { organization: "group1", name: "Praxis Lindau" },
  });
  expect(api.createPatient).toHaveBeenCalledWith({
    values: {
      organization: "group1",
      meta: { firstName: "Anna", lastName: "Sommer" },
      role: "patient",
      category: "patient",
    },
  });
  await press("Connect device");
  expect(api.createGroup).toHaveBeenCalledTimes(1);
  expect(api.createPatient).toHaveBeenCalledTimes(2);
  expect(history.location.pathname).toBe("/onboarding/device-create");

  const pairing = { pairingId: "a".repeat(32), pairingSecret: "b".repeat(64) };
  await press("Code eingeben");
  await fill("Verbindungscode", JSON.stringify(pairing));
  await press("Hinzufügen");
  expect(api.claim).toHaveBeenCalledTimes(1);
  expect(api.claim).toHaveBeenCalledWith({
    ...pairing,
    organization: "group1",
    name: "Hallo Inge",
  });
  await press("Patient zuordnen");
  expect(history.location.pathname).toBe("/group1/devices/device1");
  expect(history.length).toBe(1);
  expect(urls.join(" ")).not.toMatch(/Anna|Sommer|Praxis|pairingSecret|\?/);
});

test("first private group can use the owner as patient and skip the device", async () => {
  const { history } = await start("/onboarding?detail=first");
  await press("Continue");
  await press(/the patient/);
  expect(screen.queryByRole("link", { name: /^https?:/ })).toBeNull();
  await press("Skip step");
  expect(api.createGroup).toHaveBeenCalledWith({ values: { kind: "private" } });
  expect(api.owner).toHaveBeenCalledWith("group1");
  expect(api.updateUser).toHaveBeenCalledWith({
    id: "owner1",
    values: { category: "patient" },
  });
  expect(api.createPatient).not.toHaveBeenCalled();
  expect(api.claim).not.toHaveBeenCalled();
  await press("Go to overview");
  expect(history.location.pathname).toBe("/group1/dashboard");
  expect(history.length).toBe(1);
});

test("an unconfirmed group creation offers a check instead of a duplicate POST", async () => {
  const { history } = await start();
  api.createGroup.mockReturnValueOnce(error("FETCH_ERROR"));
  await press("Continue");
  await press(/the patient/);
  await press("Connect device");
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Connect device" })).toBeNull();
  expect(api.createGroup).toHaveBeenCalledTimes(1);
  expect(api.owner).not.toHaveBeenCalled();
  await press("Overview");
  expect(history.location.pathname + history.location.search).toBe(
    "/?show=always"
  );
});

test("an older pairing link keeps the group when its query is cleared and a code is retried", async () => {
  const { history } = await start(
    "/onboarding/device-create?organization=oldGroup&user=patient1"
  );
  expect(history.location.search).toBe("");
  expect(history.location.state).toMatchObject({ organization: "oldGroup" });
  await press("Code eingeben");
  await fill("Verbindungscode", "invalid");
  await press("Hinzufügen");
  expect(api.claim).not.toHaveBeenCalled();
  await press("Erneut versuchen");
  await press("Code eingeben");
  await fill(
    "Verbindungscode",
    `pairingId=${"c".repeat(32)}&pairingSecret=${"d".repeat(64)}`
  );
  await press("Hinzufügen");
  expect(api.claim).toHaveBeenCalledWith(
    expect.objectContaining({ organization: "oldGroup" })
  );
  await press("Continue");
  await press("Go to overview");
  expect(history.location.pathname).toBe("/oldGroup/dashboard");
  expect(api.createGroup).not.toHaveBeenCalled();
  expect(history.length).toBe(1);
});
