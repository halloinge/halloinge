// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { fireEvent, getByLabelText, getByText } from "@testing-library/dom";
import { afterEach, expect, test, vi } from "vitest";
import { ServicePanel } from "../../src/components/SettingsAdvanced/ExternalServices";
import { identityRequest } from "helpers/identityRequest";

vi.mock("helpers/identityRequest", () => ({ identityRequest: vi.fn() }));
vi.mock("helpers/useAccount", () => ({ default: vi.fn() }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const request = vi.mocked(identityRequest);
const container = document.createElement("div");
let root: ReturnType<typeof createRoot>;

async function render(source: "environment" | "missing" | "saved") {
  root = createRoot(container);
  await act(async () => root.render(<ServicePanel service={{ id: "openai", source }} />));
}
async function click(label: string) {
  await act(async () => { fireEvent.click(getByText(container, label)); });
}
afterEach(async () => {
  await act(async () => root.unmount());
  request.mockReset();
});

test("environment values have no editing controls and test without sending a key", async () => {
  await render("environment");
  expect(container.textContent).toContain("Vom Betreiber vorgegeben");
  expect(container.querySelector("input")).toBeNull();
  expect(container.querySelectorAll("button")).toHaveLength(1);
  request.mockResolvedValueOnce({ result: "ok" });
  await click("Verbindung testen");
  expect(request).toHaveBeenCalledWith("provider-keys", { provider: "openai", action: "test" });
  expect(container.textContent).toContain("Verbindung erfolgreich");
});

test("tests a draft without saving and clears secrets on save, cancel and removal", async () => {
  await render("missing");
  await click("Einrichten");
  const field = () => getByLabelText(container, "API-Schlüssel für OpenAI") as HTMLInputElement;
  expect(field().type).toBe("password");
  const key = "test-draft-key";
  await act(async () => { fireEvent.change(field(), { target: { value: key } }); });
  request.mockResolvedValueOnce({ result: "denied" });
  await click("Verbindung testen");
  expect(request).toHaveBeenCalledWith("provider-keys", { provider: "openai", action: "test", key });
  expect(container.textContent).toContain("abgelehnt");
  expect(field().value).toBe(key);
  request.mockResolvedValueOnce({ source: "saved" });
  await click("Speichern");
  expect(request).toHaveBeenLastCalledWith("provider-keys", { provider: "openai", action: "save", key });
  expect(container.querySelector("input")).toBeNull();
  expect(container.innerHTML).not.toContain(key);
  await click("Ersetzen");
  expect(field().value).toBe("");
  await act(async () => { fireEvent.change(field(), { target: { value: "canceled-key" } }); });
  await click("Abbrechen");
  await click("Entfernen");
  expect(request).toHaveBeenCalledTimes(2);
  request.mockResolvedValueOnce({ source: "missing" });
  await click("Schlüssel entfernen");
  expect(request).toHaveBeenLastCalledWith("provider-keys", { provider: "openai", action: "remove" });
  expect(container.textContent).toContain("Nicht eingerichtet");
  expect(localStorage.length).toBe(0);
  expect(sessionStorage.length).toBe(0);
});

test("Spotify shows the callback and sends only the unlocked field when completing the setup", async () => {
  const redirectUri = "https://home.example.test/v1/apps/spotify/callback";
  const service = { id: "spotify", source: "partial", locked: ["clientId"], redirectUri } as const;
  root = createRoot(container);
  await act(async () => root.render(<ServicePanel service={{ ...service, locked: ["clientId"] }} />));
  await click("Einrichten");
  expect(getByText(container, redirectUri)).toBeTruthy();
  expect(container.textContent).toContain("Client ID wird vom Betreiber vorgegeben");
  expect(container.querySelectorAll("input")).toHaveLength(1);
  const input = getByLabelText(container, "Client Secret") as HTMLInputElement;
  expect(input.type).toBe("password");
  const clientSecret = "dummy-spotify-secret";
  await act(async () => { fireEvent.change(input, { target: { value: clientSecret } }); });
  request.mockResolvedValueOnce({ ...service, source: "saved", saved: true });
  await click("Speichern");
  expect(request).toHaveBeenCalledWith("provider-keys", { provider: "spotify", action: "save", credentials: { clientSecret } });
  expect(container.querySelector("input")).toBeNull();
  await click("Entfernen");
  request.mockResolvedValueOnce({ ...service, saved: false });
  await click("Schlüssel entfernen");
  expect(container.textContent).toContain("Unvollständig eingerichtet");
  expect(container.textContent).not.toContain("Entfernen");
});

test("Twilio explains public webhooks, checks SID formats and discards all five fields on cancel", async () => {
  root = createRoot(container);
  const webhookBaseUrl = "https://voice.example.test";
  await act(async () => root.render(<ServicePanel service={{ id: "twilio", source: "missing", webhookBaseUrl }} />));
  await click("Einrichten");
  expect(container.textContent).toContain(webhookBaseUrl + "/v1/telephony/twilio/outgoing");
  expect(container.textContent).toContain(webhookBaseUrl + "/v1/telephony/twilio/incoming");
  const inputs = () => [...container.querySelectorAll("input")];
  expect(inputs()).toHaveLength(5);
  expect(inputs().every(field => field.type === "password")).toBe(true);
  await click("Speichern");
  expect(request).not.toHaveBeenCalled();
  expect(container.textContent).toContain("Account SID beginnt mit AC");
  const values = ["AC" + "1".repeat(32), "dummy-test-token", "SK" + "2".repeat(32), "dummy-test-secret", "AP" + "3".repeat(32)];
  await act(async () => { inputs().forEach((input, i) => fireEvent.change(input, { target: { value: values[i] } })); });
  request.mockResolvedValueOnce({ result: "ok" });
  await click("Verbindung testen");
  expect(request).toHaveBeenCalledWith("provider-keys", {
    provider: "twilio", action: "test",
    credentials: { accountSid: values[0], authToken: values[1], apiKeySid: values[2], apiKeySecret: values[3], twimlAppSid: values[4] },
  });
  await click("Abbrechen");
  await click("Einrichten");
  expect(inputs().every(input => !input.value)).toBe(true);
  expect(request).toHaveBeenCalledTimes(1);
});
