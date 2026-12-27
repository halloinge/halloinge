import { useState } from "react";
import { appsApi } from "ducks/appsApi";
import { Button, TextInput } from "ui";

export type Series = { channel: string; topic: string; id: string };
type Result = Omit<Series, "id"> & { title: string };

export default function SeriesFinder({ patientId, selection, change }: {
  patientId: string; selection: Series[]; change: (next: Series[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [search, { data, isLoading, isError, reset }] = appsApi.useFindTvSeriesMutation();
  const run = (page: number) => {
    if (query.trim().length < 2 || isLoading) return;
    setOffset(page);
    void search({ patientId, q: query.trim(), offset: page });
  };
  return <>
    <h3>Weitere Sendungen</h3>
    <p>Suche nach Titel oder Sendereihe. Der Suchtext geht an MediathekViewWeb. Jede Kachel zeigt die neueste verfügbare Folge.</p>
    {selection.map(row => <div key={row.id}>
      <strong>{row.channel} · {row.topic}</strong>{" "}
      <Button type="button" kind="secondary" onClick={() => change(selection.filter(item => item.id !== row.id))}>
        Kachel entfernen
      </Button>
    </div>)}
    <TextInput id="tv-series" labelText="Sendung suchen" value={query} maxLength={80}
      onChange={event => { setQuery(event.target.value); setOffset(0); reset(); }}
      onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); run(0); } }} />
    <Button type="button" disabled={query.trim().length < 2 || isLoading} onClick={() => run(0)}>
      {isLoading ? "Suche läuft …" : "Mediathek durchsuchen"}
    </Button>
    {isError && <p role="alert">Die Suche ist gerade nicht verfügbar. Bitte versuche es erneut.</p>}
    {data && !isLoading && <div>
      {selection.length === 8 && <p role="status">Acht Sendungen ausgewählt. Entferne eine Kachel, um eine andere hinzuzufügen.</p>}
      {!data.series.length && <p role="status">Keine passende Sendung auf dieser Seite.</p>}
      {data.series.map((row: Result) => {
        const selected = selection.some(item => item.channel === row.channel && item.topic.toLowerCase() === row.topic.toLowerCase());
        return <p key={row.channel + row.topic}>
          <strong>{row.channel} · {row.topic}</strong><br />{row.title}{" "}
          <Button type="button" kind="secondary" disabled={selected || selection.length >= 8}
            onClick={() => change([...selection, { id: crypto.randomUUID(), channel: row.channel, topic: row.topic }])}>
            {selected ? "Ausgewählt" : "Als Kachel hinzufügen"}
          </Button>
        </p>;
      })}
      {offset > 0 && <Button type="button" kind="secondary" onClick={() => run(offset-100)}>Vorherige Treffer</Button>}
      {data.more && <Button type="button" kind="secondary" onClick={() => run(offset+100)}>Weitere Treffer</Button>}
    </div>}
  </>;
}
