import { describe, expect, it } from "vitest";
import { remoteDeviceDiagnostics, cellularDisplay, modemDisplay } from "./deviceDiagnostics";

describe("remoteDeviceDiagnostics", () => {
  it("normalizes a live battery and Wi-Fi state", () => {
    expect(
      remoteDeviceDiagnostics({
        battery: { available: true, percent: 87.6, charging: true },
        network: {
          online: true,
          type: "wifi",
          wifiSsid: "Pflege-WLAN",
          wifiSignalPercent: 79,
          estimatedDownlinkMbps: 23.4,
          estimatedUplinkMbps: 7.1,
          rttMs: 42,
          simInUse: false,
        },
      }),
    ).toEqual({
      battery: { available: true, percent: 88, charging: true },
      network: {
        available: true,
        online: true,
        type: "wifi",
        wifiSsid: "Pflege-WLAN",
        wifiSignalPercent: 79,
        estimatedDownlinkMbps: 23.4,
        estimatedUplinkMbps: 7.1,
        effectiveType: null,
        rttMs: 42,
        simInUse: false,
        modemPresent: null,
      },
    });
  });

  it("does not claim that old device states are offline", () => {
    expect(remoteDeviceDiagnostics({ view: "home" }).network).toMatchObject({
      available: false,
      type: "unknown",
      simInUse: null,
    });
  });
});

describe("cellular standby presentation", () => {
  const now = Date.parse("2026-09-14T12:00:00Z");
  const state = (internet: boolean | null, checkedAt = new Date(now).toISOString()) => remoteDeviceDiagnostics({ network: {
    type: "wifi", online: true, simInUse: false, cellular: { connected: true, internet, checkedAt },
  } }).network;
  it("shows verified standby while Wi-Fi is used", () => {
    expect(cellularDisplay(state(true), true, now).title).toBe("Als Ersatz bereit");
    expect(cellularDisplay(state(true), true, now).detail).toContain("WLAN bevorzugt");
  });
  it("does not present failed, unavailable, stale or offline checks as ready", () => {
    expect(cellularDisplay(state(false), true, now).title).toBe("Internet nicht bestätigt");
    expect(cellularDisplay(state(null), true, now).title).toBe("Mobilfunk verbunden");
    expect(cellularDisplay(state(true, new Date(now - 360_000).toISOString()), true, now).title).toBe("Mobilfunk verbunden");
    expect(cellularDisplay(state(true), false, now).title).toBe("Gerät offline");
  });
  it("keeps old firmware status unknown and distinguishes missing connections", () => {
    const old = remoteDeviceDiagnostics({ network: { type: "wifi", simInUse: false } }).network;
    expect(cellularDisplay(old, true, now).title).toBe("Ersatzstatus unbekannt");
    expect(cellularDisplay({ ...state(true), cellular: { connected: false, internet: null, checkedAt: null } }, true, now).title).toBe("Nicht verbunden");
    expect(cellularDisplay({ ...state(true), simInUse: true }, true, now).title).toBe("Aktiv genutzt");
  });
});

describe("modem hardware presentation", () => {
  it("distinguishes present but disconnected hardware from missing or unknown data", () => {
    for (const [value, expected] of [[true, "Vorhanden"], [false, "Nicht erkannt"], [null, "Unbekannt"], [undefined, "Unbekannt"], ["false", "Unbekannt"]]) {
      const network = remoteDeviceDiagnostics({ network: {
        type: "wifi", modemPresent: value, simInUse: false,
        cellular: { connected: false, internet: null },
      } }).network;
      expect(modemDisplay(network).title).toBe(expected);
    }
    expect(modemDisplay(remoteDeviceDiagnostics(undefined).network).title).toBe("Unbekannt");
  });
  it("accepts a connected modem as positive evidence on older firmware", () => {
    expect(modemDisplay(remoteDeviceDiagnostics({ network: { type: "cellular" } }).network).title).toBe("Vorhanden");
    expect(modemDisplay(remoteDeviceDiagnostics({ network: { type: "wifi", cellular: { connected: true } } }).network).title).toBe("Vorhanden");
  });
});
