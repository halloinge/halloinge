import { Callout, Empty, Hint, Panel } from "ui";
import React from "react";
import type { SmsInbox as Inbox } from "./smsInbox";
import styles from "./smsInbox.module.scss";

export default function SmsInbox({ value, online }: { value?: Inbox | null; online: boolean }) {
  return <Panel as="section" className={styles.inbox} aria-labelledby="sms-inbox-title">
    <h3 id="sms-inbox-title">SMS der SIM-Karte</h3>
    <p>Hier erscheinen empfangene SMS, zum Beispiel Aktivierungscodes deines Mobilfunkanbieters. Neue Nachrichten werden übertragen, sobald das Gerät mit dem Internet verbunden ist.</p>
    {!online && <Hint>Gerät offline. Neue SMS kannst du am Gerät unter „SMS ansehen“ im WLAN-Bildschirm lesen.</Hint>}
    {!value ? <p>SMS-Empfang noch nicht verfügbar. Dafür wird eine aktuelle Linux-Gerätesoftware mit Mobilfunkmodem benötigt.</p>
      : <>
        {value.checkedAt && <p>Letzte Abfrage: {new Date(value.checkedAt).toLocaleString("de-DE")}{!online ? " · zuletzt übertragener Stand" : ""}</p>}
        {value.status !== "available" && <Callout kind={value.status === "error" ? "error" : "warning"}>{value.status === "error" ? "SMS können gerade nicht abgefragt werden. Gespeicherte Nachrichten bleiben sichtbar." : "Kein SMS-fähiges Modem verfügbar. SIM-Karte und Mobilfunkstatus prüfen."}</Callout>}
        <p>Für neue SMS muss Mobilfunk eingeschaltet und die SIM im Mobilfunknetz angemeldet sein. Im Modus „Nur WLAN“ ist kein neuer Empfang möglich.</p>
        {value.total > value.messages.length && <p>Die neuesten {value.messages.length} von {value.total} gespeicherten SMS. Weitere Nachrichten sind am Gerät verfügbar.</p>}
        {!value.messages.length && value.status === "available" && <Empty compact>Noch keine SMS empfangen.</Empty>}
        {value.messages.map(message => <Panel as="article" key={message.id}>
          <header><strong>{message.sender || "Unbekannter Absender"}</strong><span>{message.receivedAt ? new Date(message.receivedAt).toLocaleString("de-DE") : "Empfangszeit unbekannt"}</span></header>
          <p className={styles.message}>{message.text}</p>
          {message.truncated && <p>Gekürzte Nachricht. Den vollständigen Inhalt gegebenenfalls am Gerät prüfen.</p>}
        </Panel>)}
      </>}
  </Panel>;
}
