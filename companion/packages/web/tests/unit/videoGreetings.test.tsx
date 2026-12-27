// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { fireEvent, screen } from "@testing-library/dom";
import { expect, test, vi } from "vitest";
import VideoGreetings from "../../src/components/SettingsApps/components/PhotoSettings/VideoGreetings";

vi.mock("react-i18next", async importOriginal => ({
  ...await importOriginal<typeof import("react-i18next")>(),
  useTranslation: () => ({ t: (key: string) => key }),
}));
const send = vi.hoisted(() => vi.fn(() => ({ unwrap: () => Promise.resolve() })));
vi.mock("ducks/appsApi", () => ({ appsApi: {
  useGetVideoGreetingsQuery: () => ({ currentData: { ready: true, results: [] } }),
  useChangeVideoGreetingMutation: () => [send, {}],
} }));
vi.mock("../../src/components/SettingsApps/components/fileBase64", () => ({ default: async () => "video" }));

test("stops camera, previews locally, and requires explicit scheduling for the selected profile", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const stop = vi.fn();
  const stream = { getTracks: () => [{ stop }] };
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => stream } });
  vi.stubGlobal("MediaRecorder", class {
    static isTypeSupported = () => true;
    stream = stream;
    state = "inactive";
    ondataavailable!: (data: { data: Blob }) => void;
    onstop!: () => void;
    start() { this.state = "recording"; }
    stop() {
      this.state = "inactive";
      this.ondataavailable({ data: new Blob(["clip"]) });
      this.onstop();
    }
  });
  const create = vi.fn(() => "blob:local");
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: create });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const click = async (name: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
  try {
    await act(async () => root.render(<VideoGreetings patient={{ id: "anna", timezone: "Europe/Berlin" }} />));
    await click("Videogruß aufnehmen");
    await click(/Aufnahme stoppen/);
    expect(stop).toHaveBeenCalled();
    expect(screen.getByLabelText("Videogruß ansehen").getAttribute("src")).toBe("blob:local");
    expect(send).not.toHaveBeenCalled();
    await click("Videogruß einplanen");
    expect(send).toHaveBeenCalledWith({ patientId: "anna", action: "schedule", sendAt: expect.any(String), data: "video", contentType: "video/webm" });
    expect(screen.queryByLabelText("Videogruß ansehen")).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:local");
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, "mediaDevices");
    Reflect.deleteProperty(URL, "createObjectURL");
    Reflect.deleteProperty(URL, "revokeObjectURL");
  }
});
