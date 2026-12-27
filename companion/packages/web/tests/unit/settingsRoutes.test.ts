import { expect, test } from "vitest";
import { canonicalSettingsEntry } from "../../src/components/SettingsApps/settingsRoutes";
import { createAppSearchIndex, searchApps } from "../../src/components/SettingsApps/appSearch";

test("old audio and display bookmarks resolve to their combined pages", () => {
  expect(canonicalSettingsEntry("devices")).toBe("audio");
  expect(canonicalSettingsEntry("camera")).toBe("display");
  expect(canonicalSettingsEntry("brightness")).toBe("display");
  for (const entry of ["bluetooth", "playback", "network", "diagnostics", undefined]) expect(canonicalSettingsEntry(entry)).toBe(entry);
});

test("search locates the consolidated settings using familiar terms", () => {
  const index = createAppSearchIndex([
    { id: "audio", name: "Ton & Mikrofon" },
    { id: "bluetooth", name: "Bluetooth" },
    { id: "display", name: "Bildschirm & Kamera" },
    { id: "network", name: "Internet & Verbindungen" },
    { id: "diagnostics", name: "Status & Wartung" },
  ] as const);
  for (const [query, expected] of [["Bluetooth", "bluetooth"], ["Puck", "bluetooth"], ["Lautstärke", "audio"], ["Helligkeit", "display"], ["WLAN", "network"], ["SIM", "network"], ["Akku", "diagnostics"]]) {
    expect(searchApps(index, query).map(entry => entry.id)).toContain(expected);
  }
});
