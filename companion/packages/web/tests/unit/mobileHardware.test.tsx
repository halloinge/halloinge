import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { normalizeMobileHardware } from "../../src/components/SettingsApps/components/DeviceDiagnostics/mobileHardware";
import { normalizeMobileHardware as normalizeDeviceHardware } from "../../../../../deviceapp/src/lib/mobileHardware";
import { hardwareFresh, physicalSlotEvidence, lockState } from "../../src/components/SettingsApps/components/DeviceDiagnostics/mobileHardwareDisplay";
import { remoteDeviceDiagnostics } from "../../src/components/SettingsApps/components/DeviceDiagnostics/deviceDiagnostics";
import MobileHardwareDiagnostics from "../../src/components/SettingsApps/components/DeviceDiagnostics/MobileHardwareDiagnostics";

const now = Date.parse("2026-10-12T10:00:00Z");
const fixture = (slot = {}) => ({ status: "available", checkedAt: new Date(now).toISOString(), manufacturer: "Dell Inc.",
  product: "Latitude 7320 Detachable", serviceTag: "TEST123", radioEnabled: true,
  modems: [{ model: "DW5821e", slotsKnown: true, lock: 2, state: 2,
    slots: [{ index: 1, present: true, readable: true, type: "physical", removable: true, ...slot }] }] });

describe("mobile hardware evidence", () => {
  it("only confirms a readable removable physical SIM", () => {
    for (const [input, confirmed] of [[{}, true], [{ type: "esim" }, false], [{ type: "unknown" }, false],
      [{ removable: null }, false], [{ readable: null }, false], [{ present: false }, false]] as const) {
      const slot = normalizeMobileHardware(fixture(input))!.modems[0].slots[0];
      expect(physicalSlotEvidence(slot).startsWith("Bei Messung bestätigt")).toBe(confirmed);
    }
  });
  it("keeps both ends of the wire contract identical and excludes identifiers", () => {
    const raw = fixture({ SimIdentifier: "private", readable: "true", index: -1 });
    expect(normalizeMobileHardware(raw)).toEqual(normalizeDeviceHardware(raw));
    expect(JSON.stringify(normalizeMobileHardware(raw))).not.toContain("private");
    expect(normalizeMobileHardware(raw)!.modems[0].slots[0].readable).toBeNull();
    expect(normalizeMobileHardware(raw)!.modems[0].slots[0].index).toBeNull();
    expect(remoteDeviceDiagnostics({ network: { mobileHardware: raw } }).network.mobileHardware).toEqual(normalizeMobileHardware(raw));
    expect(normalizeMobileHardware({ status: "error", modems: raw.modems })!.modems).toEqual([]);
    expect(normalizeMobileHardware({})).toBeNull();
  });
  it("does not consider offline, stale, future or untimed evidence current", () => {
    const value = normalizeMobileHardware(fixture())!;
    expect(hardwareFresh(value, true, now)).toBe(true);
    expect(hardwareFresh(value, false, now)).toBe(false);
    expect(hardwareFresh(value, true, now + 90_000)).toBe(false);
    expect(hardwareFresh(value, true, now - 90_000)).toBe(false);
    expect(hardwareFresh({ ...value, checkedAt: null }, true, now)).toBe(false);
  });
  it("renders old devices and failed queries without claiming absent slots", () => {
    const old = renderToStaticMarkup(<MobileHardwareDiagnostics online value={null} />);
    expect(old).toContain("Keine erweiterte Hardwarediagnose");
    const failed = renderToStaticMarkup(<MobileHardwareDiagnostics online value={normalizeMobileHardware({ status: "error" })} />);
    expect(failed).toContain("Hardwareabfrage nicht verfügbar");
    const empty = renderToStaticMarkup(<MobileHardwareDiagnostics online value={normalizeMobileHardware({ status: "available", modems: [] })} />);
    expect(empty).toContain("Kein Modem von ModemManager erkannt");
  });
  it("renders modem identity, physical evidence, manual Dell check and locks", () => {
    const html = renderToStaticMarkup(<MobileHardwareDiagnostics online={false} value={normalizeMobileHardware(fixture())} />);
    for (const expected of ["DW5821e", "TEST123", "SIM-PIN erforderlich", "Bei Messung bestätigt", "manuell", "zuletzt gemeldete Werte"]) expect(html).toContain(expected);
    expect(lockState(4)).toBe("SIM-PUK erforderlich");
    expect(lockState(3)).toContain("blockiert normale Datenverbindungen nicht");
  });
});

describe("SIM connection details", () => {
  const connected = () => normalizeMobileHardware({ ...fixture(), radioEnabled: true, modems: [{
    ...fixture().modems[0], state: 11, registration: 5,
    slots: [{ ...fixture().modems[0].slots[0], active: true, operator: "PENNY MOBIL" }],
    connection: { operatorName: "Visited network", operatorCode: "26201", phoneNumbers: ["+491700000000"],
      signalPercent: 54, signalRecent: true, technologies: ["LTE / 4G"] },
  }] })!;
  const check = { connected: true, internet: true, checkedAt: new Date(now).toISOString() };
  it("carries current operator, number and signal through both normalizers", () => {
    const data = connected();
    expect(normalizeDeviceHardware(data)).toEqual(data);
    const html = renderToStaticMarkup(<MobileHardwareDiagnostics value={data} online={false} cellular={check} />);
    for (const value of ["PENNY MOBIL", "Visited network", "+491700000000", "LTE / 4G", "54 %", "Roaming", "Aktuell unbekannt"]) expect(html).toContain(value);
    expect(html).not.toContain("Internetzugang bestätigt");
    const raw = { ...data, modems: [{ ...data.modems[0], connection: { signalPercent: 101, phoneNumbers: [false, "", "+491700000000", "+491700000000"], password: "private" } }] };
    expect(normalizeDeviceHardware(raw)).toEqual(normalizeMobileHardware(raw));
    expect(normalizeMobileHardware(raw)!.modems[0].connection!.signalPercent).toBeNull();
    expect(normalizeMobileHardware(raw)!.modems[0].connection!.phoneNumbers).toEqual(["+491700000000"]);
    expect(JSON.stringify(normalizeMobileHardware(raw))).not.toContain("private");
  });
  it("requires fresh per-connection evidence rather than modem registration or Wi-Fi", async () => {
    const { mobileInternetState } = await import("../../src/components/SettingsApps/components/DeviceDiagnostics/mobileHardwareDisplay");
    const data = connected();
    const display = (hardware = data, modem = hardware.modems[0], online = true, probe: typeof check | undefined = check, time = now) => mobileInternetState(hardware, modem, online, probe, time);
    expect(display().title).toBe("Internetzugang bestätigt");
    expect(display(data, data.modems[0], false).title).toBe("Aktuell unbekannt");
    expect(display({ ...data, radioEnabled: false }).title).toBe("Mobilfunk ausgeschaltet");
    expect(display(data, { ...data.modems[0], state: 8 }).title).toBe("Keine bestätigte Datenverbindung");
    expect(display({ ...data, modems: [...data.modems, data.modems[0]] }).title).toBe("Nicht einzeln geprüft");
    expect(display(data, data.modems[0], true, { ...check, internet: false }).title).toBe("Internetzugang nicht bestätigt");
    expect(mobileInternetState(data, data.modems[0], true, undefined, now).title).toContain("ungeprüft");
    for (const timestamp of [now - 360_000, now + 120_000]) {
      expect(display(data, data.modems[0], true, { ...check, checkedAt: new Date(timestamp).toISOString() }).title).toContain("ungeprüft");
    }
  });
  it("keeps labels visible when an old device cannot provide numbers", () => {
    const html = renderToStaticMarkup(<MobileHardwareDiagnostics value={normalizeMobileHardware(fixture())} online />);
    expect(html).toContain("Telefonnummer der ausgewählten SIM");
    expect(html).toContain("Nicht vom Modem gemeldet");
    expect(html).toContain("Aktueller Netzbetreiber");
  });
});
