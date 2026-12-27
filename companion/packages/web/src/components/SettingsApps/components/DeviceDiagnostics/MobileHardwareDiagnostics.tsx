import { Anchor, Panel } from "ui";
import React, { useEffect, useState } from "react";
import type { MobileHardware } from "./mobileHardware";
import { hardwareFresh, lockState, modemState, physicalSlotEvidence, registrationState, mobileInternetState, type CellularCheck } from "./mobileHardwareDisplay";
import mobileStyles from "./mobileHardware.module.scss";
import styles from "../../styles.module.scss";

export default function MobileHardwareDiagnostics({ value, online, cellular }: { value?: MobileHardware | null; online: boolean; cellular?: CellularCheck }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const isDell = value?.manufacturer?.toLowerCase().includes("dell");
  return <Panel as="section" className={`${styles.hardwareConfiguration} ${mobileStyles.section}`} aria-label="SIM-Karte & Mobilfunk">
    <h3>SIM-Karte &amp; Mobilfunk</h3>
    {!value ? <p>Keine erweiterte Hardwarediagnose vorhanden. Diese Prüfung benötigt eine aktualisierte Linux-Gerätesoftware mit ModemManager.</p> : <>
      <p>{hardwareFresh(value, online, now) ? "Aktuelle Geräteprüfung" : "Keine aktuelle Prüfung – zuletzt gemeldete Werte"}
        {value.checkedAt ? ` · ${new Date(value.checkedAt).toLocaleString("de-DE")}` : " · Zeitpunkt unbekannt"}.
        {" "}Automatische Abfrage etwa alle 30 Sekunden.</p>
      <dl>
        <div><dt>Gerätemodell</dt><dd>{[value.manufacturer, value.product].filter(Boolean).join(" · ") || "Nicht gemeldet"}</dd></div>
        {isDell && <div><dt>Dell Service Tag</dt><dd>{value.serviceTag || "Nicht auslesbar"}
          <small><Anchor href="https://www.dell.com/support/home/de-de" target="_blank" rel="noreferrer">Auslieferungskonfiguration bei Dell prüfen</Anchor>
            {" "}– Service Tag eingeben und nach WWAN/LTE suchen. Diese Prüfung erfolgt manuell; Umbauten werden damit nicht bestätigt.</small>
        </dd></div>}
        <div><dt>Mobilfunk freigegeben</dt><dd>{value.radioEnabled === true ? "Ja" : value.radioEnabled === false ? "Nein" : "Unbekannt"}
          <small>Softwareeinstellung; bestätigt weder Hardware noch Empfang.</small></dd></div>
      </dl>
      {value.status === "error" ? <p>Hardwareabfrage nicht verfügbar. ModemManager, Berechtigungen oder Treiber prüfen. Daraus lässt sich nicht ableiten, ob ein SIM-Slot fehlt.</p>
        : !value.modems.length ? <p>Kein Modem von ModemManager erkannt. Ein deaktiviertes oder nicht unterstütztes Modem und ein leerer SIM-Slot können damit nicht ausgeschlossen werden.</p>
        : value.modems.map((modem, i) => {
          const connection = modem.connection;
          const activeSlot = modem.slots.find(slot => slot.active && slot.present);
          const internet = mobileInternetState(value, modem, online, cellular, now);
          return <div key={`${modem.port}-${i}`}>
          <h4>Modem {i + 1}: {[modem.manufacturer, modem.model].filter(Boolean).join(" · ") || "Modell unbekannt"}</h4>
          <dl>
            <div><dt>SIM-Anbieter</dt><dd>{activeSlot?.operator || "Nicht gemeldet"}</dd></div>
            <div><dt>Aktueller Netzbetreiber</dt><dd>{connection?.operatorName || "Nicht gemeldet"}
              {connection?.operatorCode && <small>Netzkennung: {connection.operatorCode}</small>}
              <small>Das aktuell verwendete Netz kann vom SIM-Anbieter abweichen, zum Beispiel bei Roaming.</small></dd></div>
            <div><dt>Telefonnummer der ausgewählten SIM</dt><dd>{connection?.phoneNumbers.length ? connection.phoneNumbers.join(" · ") : "Nicht vom Modem gemeldet"}
              <small>{connection ? "Vom Modem gemeldet. Manche SIM-Karten hinterlegen keine Rufnummer; nach einer Rufnummernmitnahme kann die Angabe veraltet sein." : "Benötigt eine aktualisierte Gerätesoftware mit erweiterten SIM-Angaben."}</small></dd></div>
            <div><dt>Mobilfunkstandard</dt><dd>{connection?.technologies.join(" · ") || "Nicht gemeldet"}</dd></div>
            <div><dt>Signalstärke</dt><dd>{connection?.signalPercent == null ? "Nicht gemeldet" : `${connection.signalPercent} %`}
              {connection?.signalPercent != null && <small>{connection.signalRecent === true ? "Bei Geräteabfrage aktuell" : "Letzter Modemwert; Aktualität nicht bestätigt"}</small>}</dd></div>
            <div><dt>Internet über die ausgewählte SIM</dt><dd><strong>{internet.title}</strong><small>{internet.detail}</small>
              {value.modems.length === 1 && cellular?.checkedAt && <small>Letzter Mobilfunktest: {new Date(cellular.checkedAt).toLocaleString("de-DE")} · Prüfung etwa alle 5 Minuten</small>}
            </dd></div>
            <div><dt>Anschluss / Treiber</dt><dd>{modem.port || "Unbekannt"} · {modem.drivers.join(", ") || "Treiber unbekannt"}
              <small>Die Abfrage unterscheidet nicht sicher zwischen internem Modem und externem USB-Modem.</small></dd></div>
            <div><dt>Modemstatus</dt><dd>{modemState(modem)}</dd></div>
            <div><dt>PIN / PUK</dt><dd>{lockState(modem.lock)}</dd></div>
            <div><dt>Netzanmeldung</dt><dd>{registrationState(modem.registration)}</dd></div>
            <div><dt>Gemeldete SIM-Plätze</dt><dd>{modem.slotsKnown ? modem.slots.filter(slot => slot.index !== null).length : "Anzahl unbekannt"}
              <small>Kann eSIM enthalten. Die Anzahl bestätigt keine physischen Einschübe.</small></dd></div>
            {modem.slots.map((slot, j) => <div key={j}>
              <dt>{slot.index === null ? "SIM (Platz unbekannt)" : `SIM-Platz ${slot.index}`}{slot.active ? " · ausgewählt" : ""}</dt>
              <dd><strong>{slot.present === false ? "Keine SIM gemeldet" : slot.present === true ? "SIM erkannt" : "Unbekannt"}</strong>
                <small>{slot.type === "physical" ? "Physische SIM" : slot.type === "esim" ? "eSIM" : "SIM-Typ unbekannt"}
                  {" · "}{slot.readable === true ? "Kartenkennung erfolgreich gelesen" : "Lesbarkeit nicht bestätigt"}
                  {slot.operator ? ` · ${slot.operator}` : ""}</small>
                <small>{physicalSlotEvidence(slot)}</small>
              </dd>
            </div>)}
          </dl>
        </div>; })}
    </>}
    <p>Für den Nachweis des Einschubs am Tablet: Gerät ausschalten, SIM-Einschub vor Ort prüfen und eine bekannte physische SIM einsetzen.
      Danach die Diagnose erneut ansehen. Ein erfolgreicher SIM-Lesetest bestätigt noch keinen Internetzugang; dafür dient der separate Mobilfunktest.</p>
    {isDell && value?.product === "Latitude 7320 Detachable" && <p>Für das Latitude 7320 Detachable dokumentiert Dell den SIM-Einschub als WWAN-Option (DW5821e).
      Der Modellname allein bestätigt diese Ausstattung nicht.</p>}
  </Panel>;
}
