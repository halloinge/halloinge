import {
  Actions,
  Button,
  Callout,
  DataTable,
  Disclosure,
  DisclosureTrigger,
  Panel,
  Select,
} from "ui";
import React, { useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { normalizeMemoryHistory, memoryGrowth } from "./memoryHistory";
import styles from "./memoryDiagnostics.module.scss";

const mib = (bytes: number | null | undefined) =>
  bytes == null
    ? "Nicht verfügbar"
    : `${(bytes / 1024 ** 2).toLocaleString("de-DE", {
        maximumFractionDigits: 1,
      })} MiB`;
const remaining = (used: number | null | undefined, total: number | null | undefined) =>
  used != null && total != null ? total - used : null;
const date = (at: number) =>
  new Date(at).toLocaleString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

export default function MemoryDiagnostics({
  value,
  online,
}: {
  value: unknown;
  online: boolean;
}) {
  const history = useMemo(() => normalizeMemoryHistory(value), [value]);
  const [metric, setMetric] = useState<"shmUsed" | "ramUsed" | "rss">(
    "shmUsed"
  );
  const [hours, setHours] = useState(48);
  const last = history?.samples.at(-1);
  const samples = useMemo(
    () =>
      history?.samples.filter(
        (s) => last && s.at >= last.at - hours * 3600_000
      ) || [],
    [history, last, hours]
  );
  const chart = useMemo(
    () =>
      samples.flatMap((s, i) => {
        const point = {
          at: s.at,
          value: s[metric] === null ? null : s[metric]! / 1024 ** 2,
        };
        const previous = samples[i - 1];
        return previous &&
          (previous.session !== s.session || s.at - previous.at > 20 * 60_000)
          ? [{ at: s.at - 1, value: null }, point]
          : [point];
      }),
    [samples, metric]
  );
  const shmTrend = memoryGrowth(history?.samples || [], "shmUsed");
  const rssTrend = memoryGrowth(history?.samples || [], "rss");
  const growing = shmTrend?.suspicious || rssTrend?.suspicious;
  const stale = !online || !last || Date.now() - last.at > 3 * 60_000;
  const pressure =
    last?.shmUsed != null &&
    last.shmTotal &&
    last.shmUsed / last.shmTotal >= 0.85;

  function download() {
    if (!history) return;
    const rows = [
      "Zeit,Messsitzung,SharedMemoryBytes,SharedMemoryLimitBytes,RAMBelegtBytes,RAMGesamtBytes,ElectronRSSBytes,ElectronProzesse,VRAMBelegtBytes,VRAMGesamtBytes,CMABelegtBytes,CMAGesamtBytes",
      ...history.samples.map((s) =>
        [
          new Date(s.at).toISOString(),
          s.session,
          s.shmUsed,
          s.shmTotal,
          s.ramUsed,
          s.ramTotal,
          s.rss,
          s.processes,
          s.vramUsed,
          s.vramTotal,
          s.cmaUsed,
          s.cmaTotal,
        ].join(",")
      ),
    ];
    const url = URL.createObjectURL(
      new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" })
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "geraet-speicherverlauf.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <Panel as="section" className={styles.panel}
      aria-labelledby="memory-diagnostics-title">
      <h3 id="memory-diagnostics-title">Speicherverlauf und Langzeittest</h3>
      {!last ? (
        <p>
          Der Speicherverlauf ist noch nicht verfügbar. Benötigt eine
          Geräteversion mit Speichermessung; nach dem Update startet die
          Aufzeichnung automatisch.
        </p>
      ) : (
        <>
          <p>
            Messung jede Minute, Verlauf der letzten 48 Stunden in
            10-Minuten-Abständen. Die Aufzeichnung läuft auf dem Gerät auch bei
            geschlossener Companion-App weiter.
          </p>
          <p>
            Letzte Messung: <strong>{date(last.at)}</strong>
            {stale
              ? " · Keine aktuellen Messwerte – zuletzt empfangener Stand."
              : " · Aktuell"}
          </p>
          {history?.error && (
            <Callout kind="warning">
              {history.error === "history-write-failed"
                ? "Der Verlauf kann derzeit nicht dauerhaft auf dem Gerät gespeichert werden."
                : "Die letzte Speichermessung ist fehlgeschlagen."}
            </Callout>
          )}
          <h4>Videospeicher (GPU)</h4>
          <dl className={styles.values}>
            <div>
              <dt>Belegt</dt>
              <dd>{mib(last.vramUsed)}</dd>
            </div>
            <div>
              <dt>Verfügbar</dt>
              <dd>{mib(remaining(last.vramUsed, last.vramTotal))}</dd>
            </div>
            <div>
              <dt>Gesamt</dt>
              <dd>{mib(last.vramTotal)}</dd>
            </div>
          </dl>
          {last.vramTotal == null && (
            <p>
              Das Gerät liefert keine Messwerte für dedizierten Videospeicher.
              Benötigt eine Geräteversion mit Grafik-Speichermessung und einen
              unterstützten Grafiktreiber. Bei gemeinsam genutztem
              Arbeitsspeicher gibt es keinen separat ausgewiesenen
              VRAM-Gesamtwert.
            </p>
          )}
          {last.cmaTotal != null && (
            <>
              <h4>Gemeinsamer Grafik-/Kamera-Puffer (CMA)</h4>
              <dl className={styles.values}>
                <div>
                  <dt>Belegt</dt>
                  <dd>{mib(last.cmaUsed)}</dd>
                </div>
                <div>
                  <dt>Verfügbar</dt>
                  <dd>{mib(remaining(last.cmaUsed, last.cmaTotal))}</dd>
                </div>
                <div>
                  <dt>Gesamt</dt>
                  <dd>{mib(last.cmaTotal)}</dd>
                </div>
              </dl>
              <p>
                CMA ist ein gemeinsam genutzter Speicherbereich, unter anderem
                für Grafik und Kamera. Die Belegung umfasst auch andere Nutzer
                und ist nicht der gesamte GPU-Speicherverbrauch.
              </p>
            </>
          )}
          <dl className={styles.values}>
            <div>
              <dt>Shared Memory</dt>
              <dd>
                {mib(last.shmUsed)} / {mib(last.shmTotal)}
              </dd>
            </div>
            <div>
              <dt>Arbeitsspeicher belegt</dt>
              <dd>
                {mib(last.ramUsed)} / {mib(last.ramTotal)}
              </dd>
            </div>
            <div>
              <dt>Electron RSS (Summe)</dt>
              <dd>{mib(last.rss)}</dd>
            </div>
            <div>
              <dt>Electron-Prozesse</dt>
              <dd>{last.processes ?? "Nicht verfügbar"}</dd>
            </div>
          </dl>
          <Callout>
            <strong>
              {pressure
                ? "Shared Memory fast voll"
                : growing
                ? "Hinweis auf anhaltendes Speicherwachstum"
                : !shmTrend && !rssTrend
                ? "Für eine Trendaussage fehlen noch Messwerte"
                : "Kein anhaltendes Wachstum nach dieser Prüfregel erkannt"}
            </strong>
            <p>
              {pressure
                ? "Mindestens 85 % des Shared-Memory-Limits sind belegt. Weitere Grafikpuffer könnten bald nicht mehr angelegt werden."
                : growing
                ? "Shared Memory oder Electron RSS ist über mindestens zwei Stunden überwiegend gestiegen (mehr als 64 MiB). Gleiche Aktionen wiederholen und den Verlauf vergleichen."
                : "Die Auswertung vergleicht bis zu sechs Stunden innerhalb einer Messsitzung. Neustarts und größere Messlücken unterbrechen den Vergleich."}{" "}
              Ein Speicherleck ist damit weder bewiesen noch ausgeschlossen.
            </p>
          </Callout>
          <Actions className={styles.controls}>
            <Select labelText="Messwert"
                value={metric}
                onChange={(e) => setMetric(e.target.value as typeof metric)}
              >
                <option value="shmUsed">Shared Memory</option>
                <option value="ramUsed">Arbeitsspeicher</option>
                <option value="rss">Electron RSS</option>
              </Select>
            <Select labelText="Zeitraum"
                value={hours}
                onChange={(e) => setHours(Number(e.target.value))}
              >
                <option value={6}>6 Stunden</option>
                <option value={24}>24 Stunden</option>
                <option value={48}>48 Stunden</option>
              </Select>
            <Button kind="secondary" type="button" onClick={download}>
              Verlauf als CSV herunterladen
            </Button>
          </Actions>
          <div
            className={styles.chart}
            aria-label="Speicherverbrauch in MiB über die Zeit"
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chart} accessibilityLayer>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis
                  dataKey="at"
                  type="number"
                  domain={["dataMin", "dataMax"]}
                  tickFormatter={date}
                  minTickGap={50}
                />
                <YAxis unit=" MiB" width={85} />
                <Tooltip labelFormatter={(value) => date(Number(value))} />
                <Line
                  name={
                    metric === "shmUsed"
                      ? "Shared Memory (MiB)"
                      : metric === "rss"
                      ? "Electron RSS (MiB)"
                      : "Arbeitsspeicher (MiB)"
                  }
                  dataKey="value"
                  stroke="#2563a6"
                  strokeWidth={2}
                  dot={chart.length === 1}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <Disclosure>
            <DisclosureTrigger>Messwerte als Tabelle und Testhinweise</DisclosureTrigger>
            <p>
              Erst Leerlauf beobachten, dann Kamera, Anruf oder Menüs wiederholt
              öffnen und schließen. Eine steigende Grundlast nach gleichen
              Abläufen ist verdächtig. Caches und wechselnde Nutzung können
              ebenfalls Wachstum verursachen. Electron RSS zählt gemeinsam
              genutzte Seiten möglicherweise mehrfach; es ist kein
              JavaScript-Heap-Messwert. Eine neue Messsitzung beginnt bei jedem
              Neustart von Electron.
            </p>
            <div className={styles.table}>
              <DataTable>
                <caption>
                  Speichermessungen im gewählten Zeitraum (neueste zuerst)
                </caption>
                <thead>
                  <tr>
                    <th>Zeit</th>
                    <th>Shared Memory</th>
                    <th>RAM</th>
                    <th>Electron RSS</th>
                    <th>Prozesse</th>
                  </tr>
                </thead>
                <tbody>
                  {[...samples].reverse().map((s) => (
                    <tr key={s.at}>
                      <td>{date(s.at)}</td>
                      <td>{mib(s.shmUsed)}</td>
                      <td>{mib(s.ramUsed)}</td>
                      <td>{mib(s.rss)}</td>
                      <td>{s.processes ?? "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            </div>
          </Disclosure>
        </>
      )}
    </Panel>
  );
}
