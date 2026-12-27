import React, { useEffect, useState } from "react";
import { Controller } from "react-hook-form";
import { useLocation } from "react-router-dom";
import { Button, Callout, Checkbox, ComboBox, Input, Panel, TextInput } from "ui";
import { appsApi } from "ducks/appsApi";
import useSettingsForm from "helpers/useSettingsFormNew";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import type { AppContext } from "../../registry";
import SeriesFinder, { type Series } from "./SeriesFinder";
import Entries, { type Entry } from "./Entries";

const titles = {
  channels: "Fernsehprogramm",
  stop: "Abfahrtsmonitor",
  facility: "Speiseplan",
  recipes: "Küchenhilfe",
  guides: "Meine Anleitungen",
};
type Section = keyof typeof titles;
type Stop = { id: string; name: string };
const tvOptions = {
  ard: "Das Erste live", zdf: "ZDF live", tagesschau: "tagesschau um 20 Uhr",
  kompakt: "tagesschau in 100 Sekunden", journal: "heute journal", update: "heute journal update",
};
const emptyTv = { favorites: [], links: [] };
type TvSelection = { series?: Series[]; favorites: string[]; links: { id: string; name: string; url: string }[] };
const stations = {
  daserste: "Das Erste",
  mdr: "MDR",
  arte: "ARTE",
  "3sat": "3sat",
  br: "BR",
  hr: "HR",
  ndr: "NDR",
  radiobremen: "Radio Bremen",
  rbb: "RBB",
  sr: "SR",
  swr: "SWR",
  wdr: "WDR",
  alpha: "ARD alpha",
  info: "ZDFinfo",
  kika: "KiKA",
  neo: "ZDFneo",
  one: "ONE",
  phoenix: "phoenix",
  tagesschau24: "tagesschau24",
};

function Stops({
  patientId,
  value,
  change,
}: {
  patientId: string;
  value: Stop | null;
  change: (stop: Stop | null) => void;
}) {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timeout = setTimeout(() => setQuery(input.trim()), 400);
    return () => clearTimeout(timeout);
  }, [input]);
  const searching = input.trim().length >= 3;
  const waiting = input.trim() !== query;
  const result = appsApi.useGetTransitStopsQuery({ patientId, q: query }, { skip: !searching || waiting });
  return (
    <Input
      id="transit-stop"
      labelText="Haltestelle"
      helperText="Ort und Haltestelle eingeben. Die Suche läuft über die Fahrplanauskunft des VRR."
    >
      <ComboBox<Stop, false>
        inputId="transit-stop"
        aria-label="Haltestelle"
        value={value}
        placeholder="Zum Beispiel Leipzig Hauptbahnhof"
        isClearable
        onInputChange={(text) => setInput(text.slice(0, 160))}
        onChange={change}
        getOptionValue={(item) => item.id}
        getOptionLabel={(item) => item.name}
        filterOption={null}
        options={searching && !waiting && !result.isError ? (result.currentData ?? []) : []}
        isLoading={searching && (waiting || result.isFetching)}
        loadingMessage={() => "Haltestellen werden gesucht …"}
        noOptionsMessage={() =>
          !searching
            ? "Mindestens drei Zeichen eingeben."
            : result.isError
              ? "Suche nicht erreichbar."
              : "Keine Haltestelle gefunden."
        }
      />
    </Input>
  );
}

function ingredientLines(entry: Entry) {
  return [...new Set((entry.ingredients ?? []).map(line => line.trim()).filter(Boolean))];
}

function validate(section: Section, value: any) {
  if (section === "facility" && value && (!value.name?.trim() || !/^https:\/\//.test(value.url ?? ""))) {
    return "Bitte Einrichtung und vollständige HTTPS-Adresse des Kalenders angeben.";
  }
  if (section === "recipes" || section === "guides") {
    if (section === "recipes" && value.some((entry: Entry) => {
      const lines = ingredientLines(entry);
      return lines.length > 24 || lines.some(line => line.length > 80 || /\p{Cc}/u.test(line));
    })) return "Bitte höchstens 24 Zutaten mit jeweils bis zu 80 Zeichen ohne Steuerzeichen eintragen.";
    if (value.some((entry: Entry) => !entry.title.trim() || entry.steps.some((step) => !step.text.trim())))
      return "Bitte für jeden Eintrag einen Titel und alle Schritte ausfüllen.";
    if (
      section === "recipes" &&
      value.some((entry: Entry) =>
        entry.steps.some(
          ({ minutes }) => minutes !== undefined && (!Number.isInteger(minutes) || minutes < 1 || minutes > 180),
        ),
      )
    )
      return "Bitte für den Timer ganze Minuten von 1 bis 180 eingeben oder das Feld leer lassen.";
  }
  return true;
}

export default function EverydaySettings({ section, patient, organization }: AppContext & { section: Section }) {
  const location = useLocation();
  const store = useSettingsForm({
    api: appsApi,
    id: patient.id,
    customOverviewUrl: `/${organization}/apps${location.search}`,
    prepareFormEntry: (data) => ({
      tv: data?.everyday?.tv,
      selection: data?.everyday?.[section] ?? (["stop", "facility"].includes(section) ? null : []),
    }),
    prepareSubmit: ({ selection, tv }) => ({
      everyday: {
        ...(section === "channels" && tv && { tv }),
        [section]: section === "recipes"
          ? selection.map((entry: Entry) => entry.ingredients
            ? { ...entry, ingredients: ingredientLines(entry) }
            : entry)
          : selection,
      },
    }),
    afterSubmit: ({ result }) => {
      if (result?.data?.everyday) store.form.reset({ selection: result.data.everyday[section], tv: result.data.everyday.tv });
    },
  });
  return (
    <SettingsContentWrapper
      {...store}
      title={titles[section]}
      allowScroll
      hideDelete
      sidebarBackButtonTitle="Apps"
      submitButtonTitle="Speichern"
    >
      {section === "channels" && <Controller control={store.form.control} name="tv" render={({ field }) => {
        const value: TvSelection = field.value || emptyTv;
        const change = (patch: Partial<TvSelection>) => field.onChange({ ...value, ...patch });
        return <Panel className="grid gap-4">
          <h3>Live-TV und Mediathek</h3>
          <p>Die Kacheln erscheinen im Fernsehprogramm. Die Sendungssuche läuft über MediathekViewWeb. Beim Abspielen verbindet sich das Tablet mit dem Videoanbieter.</p>
          {Object.entries(tvOptions).map(([id, name]) =>
            <Checkbox key={id} labelText={name} checked={value.favorites.includes(id)}
              onChange={(_, selected) => change({ favorites: selected ? [...value.favorites, id] : value.favorites.filter(item => item !== id) })} />)}
          <SeriesFinder key={patient.id} patientId={patient.id} selection={value.series ?? []} change={series => change({ series })} />
          <h3>Eigene Videos</h3>
          <p>Direktlink zu einer öffentlichen MP4- oder WebM-Datei über HTTPS, ohne Zugangsdaten oder URL-Parameter.</p>
          {value.links.map(item => {
            const update = (patch: Partial<typeof item>) => change({ links: value.links.map(link => link.id === item.id ? { ...link, ...patch } : link) });
            return <div key={item.id}>
              <TextInput id={"name-" + item.id} labelText="Kachelname" value={item.name} required maxLength={40}
                onChange={event => update({ name: event.target.value })} />
              <TextInput id={"stream-" + item.id} type="url" required labelText="Video-Adresse" maxLength={800}
                value={item.url} onChange={event => update({ url: event.target.value })} />
              <Button type="button" kind="secondary" onClick={() => change({ links: value.links.filter(link => link !== item) })}>Entfernen</Button>
            </div>;
          })}
          {value.links.length < 6 && <Button type="button" onClick={() => change({ links: [...value.links,
            { id: crypto.randomUUID(), name: "", url: "" }] })}>Video hinzufügen</Button>}
        </Panel>;
      }} />}
      <Controller
        control={store.form.control}
        name="selection"
        rules={{ validate: (value) => validate(section, value) }}
        render={({ field: { value, onChange }, fieldState }) => (
          <div className="grid gap-5">
            {section === "channels" && (
              <>
                <p>
                  Lieblingssender aus dem ARD-Programm wählen. Auf dem Gerät lassen sich Sendungen für heute
                  vormerken.
                </p>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {Object.entries(stations).map(([id, name]) => (
                    <Checkbox
                      key={id}
                      labelText={name}
                      checked={value.includes(id)}
                      disabled={value.length === 1 && value.includes(id)}
                      onChange={(_, checked) =>
                        onChange(checked ? [...value, id] : value.filter((other: string) => other !== id))
                      }
                    />
                  ))}
                </div>
              </>
            )}
            {section === "stop" && <Stops value={value} patientId={patient.id} change={onChange} />}
            {section === "facility" && (
              <Panel className="grid gap-4">
                <p>
                  Den iCalendar-Link (.ics) der Einrichtung eintragen. Jede Mahlzeit ist ein Termin mit dem Gericht
                  als Titel. Änderungen erscheinen automatisch auf dem Gerät.
                </p>
                {value && value.url === undefined && (
                  <Callout>Verbunden mit {value.name}. Die Kalenderadresse bleibt verborgen.</Callout>
                )}
                {value?.url !== undefined ? (
                  <>
                    <TextInput
                      labelText="Einrichtung"
                      value={value.name}
                      maxLength={80}
                      onChange={(event) => onChange({ ...value, name: event.target.value })}
                    />
                    <TextInput
                      labelText="Kalenderadresse für den Speiseplan"
                      type="url"
                      autoComplete="off"
                      value={value.url}
                      placeholder="https://…"
                      maxLength={2048}
                      onChange={(event) => onChange({ ...value, url: event.target.value })}
                    />
                  </>
                ) : (
                  <Button onClick={() => onChange({ name: value?.name ?? "", url: "" })}>
                    {value ? "Verbindung ändern" : "Einrichtung verbinden"}
                  </Button>
                )}
                {value && (
                  <Button kind="secondary" onClick={() => onChange(null)}>
                    Verbindung entfernen
                  </Button>
                )}
                {store.resultUpdateSingle.isError && (
                  <Callout kind="error">
                    Verbindung fehlgeschlagen. Bitte die Kalenderadresse und die Einrichtung des Kalenderimports
                    prüfen.
                  </Callout>
                )}
              </Panel>
            )}
            {(section === "recipes" || section === "guides") && (
              <Entries patientId={patient.id} entries={value} kitchen={section === "recipes"} change={onChange} />
            )}
            {fieldState.error && <Callout kind="error">{fieldState.error.message}</Callout>}
          </div>
        )}
      />
    </SettingsContentWrapper>
  );
}
