import type { MobileHardware, MobileModem, MobileSimSlot } from "./mobileHardware";

export function physicalSlotEvidence(slot: MobileSimSlot) {
  if (slot.present === true && slot.readable === true && slot.type === "physical" && slot.removable === true) {
    return "Bei Messung bestätigt: herausnehmbare physische SIM wurde gelesen.";
  }
  if (slot.type === "esim") return "eSIM erkannt – kein Nachweis eines physischen Steckplatzes.";
  if (slot.type === "physical" && slot.readable === true) return "Physische SIM gelesen; herausnehmbarer Steckplatz nicht bestätigt.";
  return "Physischer Steckplatz nicht bestätigt. Eine fehlende oder nicht lesbare SIM beweist nicht, dass der Steckplatz fehlt.";
}

export function hardwareFresh(hardware: MobileHardware, online: boolean, now = Date.now()) {
  const at = hardware.checkedAt ? Date.parse(hardware.checkedAt) : NaN;
  return online && Number.isFinite(at) && now - at >= -60_000 && now - at < 90_000;
}

export function modemState(modem: MobileModem) {
  const states: Record<number, string> = {
    [-1]: "Modemfehler", 0: "Unbekannt", 1: "Wird initialisiert", 2: "Gesperrt", 3: "Deaktiviert",
    4: "Wird deaktiviert", 5: "Wird aktiviert", 6: "Aktiviert", 7: "Netzsuche", 8: "Im Netz registriert",
    9: "Verbindung wird getrennt", 10: "Verbindung wird aufgebaut", 11: "Datenverbindung besteht",
  };
  return states[modem.state ?? 0] || "Unbekannt";
}

export function lockState(lock: number | null) {
  if (lock === 1) return "Keine Sperre gemeldet";
  if (lock === 2) return "SIM-PIN erforderlich";
  if (lock === 4) return "SIM-PUK erforderlich";
  if (lock === 3 || lock === 5) return `${lock === 3 ? "PIN2" : "PUK2"} erforderlich (blockiert normale Datenverbindungen nicht)`;
  if (lock !== null && lock >= 6) return "Netzbetreiber-/Gerätesperre gemeldet";
  return "Sperrstatus unbekannt";
}

export function registrationState(value: number | null) {
  const labels: Record<number, string> = { 0: "Nicht registriert", 1: "Heimatnetz", 2: "Netzsuche", 3: "Anmeldung abgelehnt",
    4: "Unbekannt", 5: "Roaming", 6: "Heimatnetz (nur SMS)", 7: "Roaming (nur SMS)", 8: "Nur Notfalldienste",
    9: "Heimatnetz (CSFB eingeschränkt)", 10: "Roaming (CSFB eingeschränkt)" };
  return labels[value ?? 4] || "Unbekannt";
}

export type CellularCheck = { connected: boolean; internet: boolean | null; checkedAt: string | null };

export function mobileInternetState(hardware: MobileHardware, modem: MobileModem, online: boolean, cellular?: CellularCheck, now = Date.now()) {
  if (!hardwareFresh(hardware, online, now)) return { title: "Aktuell unbekannt", detail: "Gerät offline oder Diagnose veraltet. Zuletzt gemeldete Angaben sind kein aktueller Verbindungstest." };
  if (hardware.radioEnabled === false) return { title: "Mobilfunk ausgeschaltet", detail: "Über diese SIM besteht derzeit keine Datenverbindung." };
  if (modem.state !== 11) return { title: modem.state === 10 ? "Verbindung wird aufgebaut" : "Keine bestätigte Datenverbindung", detail: "Eine erkannte SIM oder die Anmeldung im Mobilfunknetz allein bestätigt noch keinen Internetzugang." };
  if (hardware.modems.length !== 1) return { title: "Nicht einzeln geprüft", detail: "Bei mehreren Modems lässt sich der gemeinsame Mobilfunktest keiner einzelnen SIM sicher zuordnen." };
  const at = cellular?.checkedAt ? Date.parse(cellular.checkedAt) : NaN;
  if (!cellular?.connected || !Number.isFinite(at) || now - at < -60_000 || now - at >= 360_000 || cellular.internet === null) {
    return { title: "Daten verbunden · Internet ungeprüft", detail: "Es besteht eine Datenverbindung. Ein aktueller Internettest über Mobilfunk liegt noch nicht vor." };
  }
  return cellular.internet
    ? { title: "Internetzugang bestätigt", detail: "Die Device-App wurde über die Mobilfunkverbindung erreicht. Dieser Test verwendet kein WLAN." }
    : { title: "Internetzugang nicht bestätigt", detail: "Die Datenverbindung besteht, aber die Device-App war beim letzten Mobilfunktest nicht erreichbar." };
}
