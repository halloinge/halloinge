import { useId, useState } from "react";
import { Button, DataTable, Disclosure, DisclosureTrigger, Hint, Select, SelectItem, TextInput } from "ui";
import styles from "./modelChecks.module.scss";

const tests = ["Kamera", "Mikrofon", "Lautsprecher", "Externe Tasten", "App-Reihenfolge", "Einladung", "Benachrichtigung", "Update"];
const outcomes = ["Nicht geprüft", "Funktioniert", "Eingeschränkt", "Fehlgeschlagen", "Nicht vorhanden"];
type Report = { device: string; model: string; version: string; date: number; results: number[] };

function readReports(key: string): Report[] {
  try {
    const list = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(list) ? list.filter(entry =>
      typeof entry?.device === "string" && typeof entry.model === "string" && typeof entry.version === "string" &&
      Number.isFinite(entry.date) && Array.isArray(entry.results) && entry.results.length === tests.length &&
      entry.results.every((n: number) => Number.isInteger(n) && !!outcomes[n])) : [];
  } catch { return []; }
}

export default function ModelChecks({ profile, deviceId, model }: {
  profile: string; deviceId: string; model?: string | null;
}) {
  const id = useId();
  const key = "inge.model-checks.v1:" + profile;
  const [history, update] = useState(() => readReports(key));
  const [name, rename] = useState<string | undefined>();
  const [version, setVersion] = useState("");
  const [results, setResults] = useState(() => tests.map(() => 0));
  const [status, report] = useState("");
  const label = (name ?? model ?? "").trim();
  const save = (next: Report[], message: string) => {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      update(next);
      report(message);
      return true;
    } catch { report("Der lokale Speicher ist nicht verfügbar."); return false; }
  };
  return <Disclosure className={styles.checks}>
    <DisclosureTrigger>Modelle und Prüfergebnisse ({history.length})</DisclosureTrigger>
    <Hint>Trage die Ergebnisse nach einem eigenen Test ein. Die Liste bleibt für dieses Profil in diesem Browser. Bitte keine Namen oder Seriennummern eintragen.</Hint>
    <div className={styles.fields}>
      <TextInput id={id + "-model"} labelText="Gerätemodell" value={name ?? model ?? ""} maxLength={80}
        onChange={event => rename(event.target.value)} />
      <TextInput id={id + "-version"} labelText="System und App-Version" value={version} maxLength={80}
        onChange={event => setVersion(event.target.value)} />
      {tests.map((test, i) => <Select key={test} id={id + i} labelText={test} value={String(results[i])}
        onChange={event => {
          const value = Number(event.target.value);
          setResults(old => old.map((result, index) => index === i ? value : result));
        }}>
        {outcomes.map((text, value) => <SelectItem key={text} text={text} value={String(value)} />)}
      </Select>)}
    </div>
    <Button type="button" disabled={!label || !version.trim() || !results.some(n => n >= 1 && n <= 3)} onClick={() => {
      const row = { model: label, version: version.trim(), device: deviceId, results, date: Date.now() };
      if (save([row, ...readReports(key)], "Prüfergebnis gespeichert.")) setResults(tests.map(() => 0));
    }}>Prüfergebnis speichern</Button>
    {status && <p role="status">{status}</p>}
    {!!history.length && <div className={styles.history}>
      <DataTable embedded>
        <caption>Manuell geprüfte Modelle</caption>
        <thead><tr><th scope="col">Modell und Version</th><th scope="col">Datum</th>
          {tests.map(test => <th key={test} scope="col">{test}</th>)}<th scope="col">Aktion</th></tr></thead>
        <tbody>{history.map(row => <tr key={row.device + row.date}>
          <th scope="row">{row.model} · {row.version}{row.device === deviceId && " (ausgewähltes Gerät)"}</th>
          <td>{new Date(row.date).toLocaleDateString("de-DE")}</td>
          {row.results.map((n, i) => <td key={tests[i]}>{outcomes[n]}</td>)}
          <td><Button type="button" kind="secondary" onClick={() => save(readReports(key)
            .filter(other => other.device !== row.device || other.date !== row.date), "Eintrag gelöscht.")}>Eintrag löschen</Button></td>
        </tr>)}</tbody>
      </DataTable>
    </div>}
  </Disclosure>;
}
