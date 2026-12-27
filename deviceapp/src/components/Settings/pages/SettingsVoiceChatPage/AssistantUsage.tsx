import { useEffect, useRef, useState } from "react";
import { Button, NativeInput, NativeSelect, SettingsGroup } from "@/components/DeviceUI";
import { readCounts, type DailyCounts } from "@/lib/assistantDays";
import { owner, usageAccess, validPin, viewer } from "@/lib/usageAccess";
import { useAppTimeZone } from "@/lib/useAppTimeZone";
import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";

type Person = { id: string; name: string };
export function AssistantUsage() {
  const { currentData } = useGetDeviceSettingsQuery();
  const patient = currentData?.assignedPatientId;
  const { timeZone } = useAppTimeZone();
  if (!patient) return null;
  const contacts = (currentData.call?.contacts ?? []).filter(c => c.kind === "memo")
    .map(c => ({ id: viewer(c.id), name: c.name }));
  return <SettingsGroup title="Nutzung des Sprachassistenten">
    <Usage key={JSON.stringify([patient, timeZone, contacts])} patient={patient} zone={timeZone} contacts={contacts} />
  </SettingsGroup>;
}

function Usage({ patient, zone, contacts }: { patient: string; zone: string; contacts: Person[] }) {
  const [unlocked, unlock] = useState("");
  const [selected, select] = useState(owner);
  const [recipient, choose] = useState("");
  const [pin, enter] = useState("");
  const [repeat, confirm] = useState("");
  const [error, report] = useState("");
  const [busy, setBusy] = useState(false);
  const [counts, show] = useState<DailyCounts | null>(null);
  const [reset, askReset] = useState(false);
  const generation = useRef(0);

  useEffect(() => {
    const invalidate = () => { generation.current++; };
    const lock = () => {
      invalidate();
      unlock(""); show(null); enter(""); confirm(""); choose(""); select(owner);
      report(""); askReset(false); setBusy(false);
    };
    document.addEventListener("visibilitychange", lock);
    const onStorage = ({ key }: StorageEvent) => {
      if (!key || key === "inge.assistant-days.v1:access:" + patient) lock();
    };
    window.addEventListener("storage", onStorage);
    const timer = unlocked ? window.setTimeout(lock, 120000) : undefined;
    return () => {
      invalidate();
      document.removeEventListener("visibilitychange", lock);
      window.removeEventListener("storage", onStorage);
      window.clearTimeout(timer);
    };
  }, [unlocked, patient]);

  let access: ReturnType<typeof usageAccess>, grants: string[], active: boolean;
  try {
    access = usageAccess(patient, localStorage);
    active = access.active();
    grants = access.grants();
  } catch { return <p>Der lokale Speicher ist nicht verfügbar.</p>; }

  const admin = unlocked === owner;
  const approved = contacts.filter(c => grants.includes(c.id));
  const adding = admin && !!recipient;
  const creating = !active || adding;
  const clear = () => { enter(""); confirm(""); report(""); askReset(false); };
  const submit = async () => {
    if (busy || !validPin(pin) || (creating && pin !== repeat)) return;
    const token = generation.current;
    setBusy(true);
    clear();
    try {
      const ok = !active ? await access.enable(pin) : adding ? await access.grant(recipient, pin) :
        await access.verify(selected, pin);
      if (token !== generation.current) return;
      if (!ok) {
        report(creating ? "Bitte eine neue, eigene PIN wählen." :
          "Zugriff nicht möglich. Nach fünf Fehlversuchen bitte mindestens eine Minute warten.");
      } else if (adding) {
        choose("");
      } else {
        show(readCounts(patient, new Date(), zone));
        unlock(active ? selected : owner);
      }
    } catch { report("Zugriff nicht möglich. Bitte den lokalen Speicher und die sichere Verbindung prüfen."); }
    finally { if (token === generation.current) setBusy(false); }
  };
  const rows = Object.entries(counts || {});
  const format = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", timeZone: "UTC" });
  const lines = rows.map(([date, count]) => format.format(new Date(date)) + " – " + count);
  const title = "Gespräche mit dem Sprachassistenten in 30 Tagen";
  return <div data-sentry-block="">
    <p>Die freiwillige Zählung speichert nur Tageszahlen für 30 Tage auf diesem Gerät. Gesprächsinhalte werden nicht gespeichert.</p>
    {!active && <p>Zum Einschalten eine eigene PIN für die Verwaltung festlegen.</p>}
    {active && !grants.length && <p>Für die bisherige Übersicht fehlt eine PIN. Bitte die alten Tageszahlen löschen, um neu zu beginnen.</p>}
    {active && !unlocked && !!grants.length && <label>Zugang
      <NativeSelect value={selected} disabled={busy} onChange={event => { clear(); select(event.target.value); }}>
        <option value={owner}>Verwaltung</option>
        {approved.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </NativeSelect>
    </label>}
    {unlocked && counts && <>
        <Button type="button" onClick={() => { unlock(""); show(null); clear(); choose(""); select(owner); }}>Jetzt sperren</Button>
        <p>Die Übersicht schließt nach zwei Minuten automatisch.</p>
        <p>{title} · {rows.reduce((sum, [, count]) => sum + count, 0)}</p>
        <ol>{lines.map(line => <li key={line}>{line}</li>)}</ol>
        {admin && typeof navigator.share === "function" && <Button type="button" kind="secondary"
          onClick={() => void navigator.share({ title, text: [title, ...lines].join("\n") }).catch(() => {})}>
          Tageszahlen teilen und Empfänger auswählen
        </Button>}
        {admin && <>
          <h3>Persönliche Zugänge</h3>
          <p>Freigegebene Videokontakte können die Übersicht mit ihrer eigenen PIN nur hier am Gerät ansehen.</p>
          {approved.map(c => <Button type="button" kind="secondary" key={c.id} disabled={busy} onClick={() => {
            try { access.keep(grants.filter(id => id !== c.id)); show({ ...counts }); clear(); }
            catch { report("Zugang konnte nicht entfernt werden."); }
          }}>{c.name} entfernen</Button>)}
          <label>Zugang hinzufügen
            <NativeSelect value={recipient} disabled={busy} onChange={event => { clear(); choose(event.target.value); }}>
              <option value="">Kontakt auswählen</option>
              {contacts.filter(c => !grants.includes(c.id)).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </NativeSelect>
          </label>
        </>}
    </>}
    {(!active || adding || (!unlocked && grants.length > 0)) && <>
      <label>{creating ? "Neue PIN" : "PIN"} (6 Ziffern)
        <NativeInput type="password" inputMode="numeric" autoComplete="off" maxLength={6} disabled={busy}
          value={pin} onChange={e => enter(e.target.value.replace(/\D/g, ""))} />
      </label>
      {creating && <label>PIN wiederholen
        <NativeInput type="password" inputMode="numeric" autoComplete="off" maxLength={6} disabled={busy}
          value={repeat} onChange={e => confirm(e.target.value.replace(/\D/g, ""))} />
      </label>}
      {creating && repeat.length === 6 && pin !== repeat && <p role="alert">Die PINs stimmen nicht überein.</p>}
      <Button type="button" disabled={busy || !validPin(pin) || (creating && pin !== repeat)} onClick={() => void submit()}>
        {!active ? "Zählung einschalten" : adding ? "Zugang freigeben" : "Übersicht öffnen"}
      </Button>
    </>}
    {error && <p role="alert">{error}</p>}
    {active && (admin || !grants.length) && (reset ? <>
      <p>Alle Tageszahlen und persönlichen Zugänge auf diesem Gerät dauerhaft löschen?</p>
      <Button type="button" disabled={busy} onClick={() => {
        try { access.erase(); show(null); unlock(""); select(owner); choose(""); clear(); }
        catch { report("Die Übersicht konnte nicht gelöscht werden."); }
      }}>Ausschalten und löschen</Button>
      <Button type="button" kind="secondary" onClick={() => askReset(false)}>Abbrechen</Button>
    </> : <Button type="button" kind="secondary" disabled={busy} onClick={() => askReset(true)}>Zählung ausschalten</Button>)}
  </div>;
}
