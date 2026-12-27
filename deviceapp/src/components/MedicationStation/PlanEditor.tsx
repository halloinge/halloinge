import { useDeviceText } from "@/components/DeviceAddress/context";
import { downloadJson } from "./lib/download";
import { useGlobal } from "@/components/Wrapper/GlobalProvider";
import { useAppTimeZone } from "@/lib/useAppTimeZone";
import { deviceDateKey } from "@/lib/deviceDate";
import { medicationSource } from "./lib/devicePlan";
import {
  AccessibleButton,
  Button,
  Checkbox,
  TextInput,
  DataTable,
  Disclosure,
  DisclosureTrigger,
  Form,
  NativeInput,
} from "@/components/DeviceUI";
import { validPzn } from "@/lib/medicationIdentity";
import { useRef, useState } from "react";
import {
  configSchema,
  type StationConfig,
} from "@/lib/medicationStationSchema";
export default function PlanEditor({
  config,
  onChange,
  locked,
  confirmed,
  onConfirm,
}: {
  config: StationConfig;
  onChange: (config: StationConfig) => void;
  locked: boolean;
  confirmed: boolean;
  onConfirm: () => void;
}) {
  const t = useDeviceText();
  const { calendarEntries } = useGlobal();
  const { timeZone } = useAppTimeZone();
  const sourceEntries = calendarEntries
    .filter(
      (e) =>
        e.date &&
        e.bake !== false &&
        !Number.isNaN(Date.parse(e.date)) &&
        deviceDateKey(new Date(e.date), timeZone) === config.date
    )
    .map(medicationSource);
  const [name, setName] = useState(""),
    [strength, setStrength] = useState(""),
    [form, setForm] = useState("Tablette"),
    [pzn, setPzn] = useState(""),
    [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const [remember, setRemember] = useState(() => {
    try {
      return Boolean(localStorage.getItem("medistell.config"));
    } catch {
      return false;
    }
  });
  const store = (enabled: boolean) => {
    try {
      if (enabled)
        localStorage.setItem("medistell.config", JSON.stringify(config));
      else localStorage.removeItem("medistell.config");
      setRemember(enabled);
      setError("");
    } catch {
      setError(
        "Die Einstellungen konnten auf diesem Gerät nicht gespeichert werden."
      );
    }
  };
  return (
    <section className="panel plan-editor">
      <div className="section-title">
        <div>
          <span className="eyebrow">DIE GRUNDLAGE</span>
          <h1>{t("Dein Medikationsplan")}</h1>
        </div>
        <span className={`small-tag ${confirmed ? "green" : ""}`}>
          {confirmed ? "Für diese Sitzung bestätigt" : "Noch nicht bestätigt"}
        </span>
      </div>
      <p>
        {t("Angaben aus deinem aktuellen Plan übernehmen. Die App berechnet keine Therapie und ändert keine Verordnung.")}</p>
      {locked && (
        <p className="callout">
          Die aktuelle Beobachtung verwendet diesen Plan. Zum Ändern am
          Arbeitsplatz „Neu einrichten“ wählen.
        </p>
      )}
      <fieldset disabled={locked}>
        <div className="form-row">
          <label>
            Name / Kürzel{" "}
            <TextInput
              value={config.person}
              maxLength={100}
              placeholder="Optional"
              onChange={(e) => onChange({ ...config, person: e.target.value })}
            />
          </label>
          <label>
            Datum des Stellvorgangs{" "}
            <TextInput
              type="date"
              value={config.date}
              onChange={(e) => onChange({ ...config, date: e.target.value })}
            />
          </label>
        </div>
      </fieldset>
      {sourceEntries.length > 0 && (
        <Disclosure className="device-plan-source">
          <DisclosureTrigger>
            Vorhandenen Geräteplan für diesen Tag ansehen (
            {sourceEntries.length})
          </DisclosureTrigger>
          <p>
            Diese Angaben stammen aus dem Geräteplan. Übernimm ein Präparat in
            die Eingabe und ergänze die Stärke aus dem bestätigten Plan. Mengen
            werden nicht automatisch auf Fächer verteilt.
          </p>
          <div className="source-list">
            {sourceEntries.map((entry, i) => (
              <article key={i}>
                <strong>{entry.name}</strong>
                <p>
                  {entry.date
                    ? new Date(entry.date).toLocaleTimeString("de-DE", {
                        timeZone,
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : ""}{" "}
                  · {entry.dose} · {entry.form}
                </p>
                {entry.instruction && <p>{entry.instruction}</p>}
                <Button
                  disabled={locked}
                  onClick={() => {
                    setName(entry.name);
                    setForm(entry.form);
                    setStrength("");
                    setPzn("");
                  }}
                >
                  In Eingabe übernehmen
                </Button>
              </article>
            ))}
          </div>
        </Disclosure>
      )}
      <Form
        className="medicine-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (locked || !name.trim() || !strength.trim() || !form.trim())
            return;
          if (pzn && !validPzn(pzn)) {
            setError(
              "Bitte die achtstellige PZN mit führenden Nullen und Prüfziffer prüfen oder das optionale Feld leer lassen."
            );
            return;
          }
          setError("");
          onChange({
            ...config,
            medicines: [
              ...config.medicines,
              {
                id: crypto.randomUUID(),
                name: name.trim(),
                strength: strength.trim(),
                form: form.trim(),
                ...(pzn ? { pzn } : {}),
              },
            ],
          });
          setName("");
          setStrength("");
          setPzn("");
        }}
      >
        <fieldset disabled={locked || config.medicines.length >= 40}>
          <legend>Medikament hinzufügen</legend>
          <div className="form-row">
            <label>
              Präparat / Hersteller{" "}
              <TextInput
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Wie auf dem Plan"
              />
            </label>
            <label>
              Stärke{" "}
              <TextInput
                required
                maxLength={120}
                value={strength}
                onChange={(e) => setStrength(e.target.value)}
                placeholder="z. B. 10 mg"
              />
            </label>
            <label>
              Darreichungsform{" "}
              <TextInput
                required
                maxLength={120}
                value={form}
                onChange={(e) => setForm(e.target.value)}
              />
            </label>
            <label>
              Packungsnummer PZN (optional){" "}
              <TextInput
                value={pzn}
                maxLength={8}
                inputMode="numeric"
                pattern="[0-9]{8}"
                placeholder="8 Ziffern vom Plan / der Packung"
                onChange={(e) => setPzn(e.target.value.trim())}
              />
            </label>
            <AccessibleButton
              intent="primary"
              className="primary"
              type="submit"
            >
              Hinzufügen
            </AccessibleButton>
          </div>
        </fieldset>
      </Form>
      {!config.medicines.length && (
        <div className="empty">Noch keine Medikamente eingetragen.</div>
      )}
      {config.medicines.length > 0 && (
        <div className="table-scroll">
          <DataTable>
            <caption>
              Tablettenanzahl je Fach. 0,5 nur bei bestätigter Teilbarkeit und
              entsprechender Verordnung.
            </caption>
            <thead>
              <tr>
                <th>Medikament</th>
                {config.zones.map((z) => (
                  <th key={z.id}>{z.label}</th>
                ))}
                <th>Aktion</th>
              </tr>
            </thead>
            <tbody>
              {config.medicines.map((m) => (
                <tr key={m.id}>
                  <td>
                    <strong>{m.name}</strong>
                    <span className="table-sub">
                      {m.strength} · {m.form}
                      {m.pzn ? ` · PZN ${m.pzn}` : ""}
                    </span>
                  </td>
                  {config.zones.map((z) => (
                    <td key={z.id}>
                      <TextInput
                        className="dose-input"
                        aria-label={`${m.name}, ${z.label}: Anzahl`}
                        type="number"
                        min="0"
                        max="20"
                        step="0.5"
                        disabled={locked}
                        value={
                          config.doses.find(
                            (d) => d.medicineId === m.id && d.zoneId === z.id
                          )?.units ?? 0
                        }
                        onChange={(e) => {
                          const units = Number(e.target.value);
                          if (
                            !Number.isFinite(units) ||
                            units < 0 ||
                            units > 20 ||
                            units % 0.5 !== 0
                          )
                            return;
                          const doses = config.doses.filter(
                            (d) => d.medicineId !== m.id || d.zoneId !== z.id
                          );
                          onChange({
                            ...config,
                            doses: units
                              ? [
                                  ...doses,
                                  { medicineId: m.id, zoneId: z.id, units },
                                ]
                              : doses,
                          });
                        }}
                      />
                    </td>
                  ))}
                  <td>
                    <Button
                      kind="tertiary"
                      disabled={locked}
                      onClick={() =>
                        onChange({
                          ...config,
                          medicines: config.medicines.filter(
                            (a) => a.id !== m.id
                          ),
                          doses: config.doses.filter(
                            (d) => d.medicineId !== m.id
                          ),
                        })
                      }
                    >
                      Entfernen
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      )}
      {!config.zones.length && (
        <p className="callout">
          Zuerst am Arbeitsplatz Fächer im Kamerabild markieren. Danach hier die
          Anzahl pro Fach eintragen.
        </p>
      )}
      <div className="button-row">
        <AccessibleButton
          intent="primary"
          className="primary"
          disabled={
            !config.medicines.length ||
            !config.zones.length ||
            !config.doses.length ||
            !configSchema.safeParse(config).success
          }
          onClick={onConfirm}
        >
          Mit aktuellem Plan verglichen – bestätigen
        </AccessibleButton>
        <Button
          kind="secondary"
          onClick={() => downloadJson("medistell-plan.json", config)}
        >
          Plan exportieren
        </Button>
        <Button
          kind="secondary"
          disabled={locked}
          onClick={() => fileRef.current?.click()}
        >
          Plan importieren
        </Button>
      </div>
      <NativeInput
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file || locked) return;
          try {
            if (file.size > 150000) throw new Error("Datei ist zu groß.");
            const next = configSchema.parse(JSON.parse(await file.text()));
            onChange(next);
            setError("");
          } catch {
            setError(
              "Ungültiger MediStell-Plan. Bitte einen exportierten JSON-Plan verwenden."
            );
          }
        }}
      />
      <div className="toggle-row">
        <Checkbox
          id="medication-station-PlanEditor-1"
          checked={remember}
          onChange={(e) => store(e.target.checked)}
          labelText={<>Diesen Plan auf diesem Gerät merken</>}
        />
      </div>
      {remember && (
        <Button kind="tertiary" onClick={() => store(true)}>
          Gespeicherten Plan aktualisieren
        </Button>
      )}
      <p className="fine">
        Ohne diese Auswahl bleiben Plan und Beobachtung nur in dieser geöffneten
        Sitzung. Gespeicherte Pläne enthalten Gesundheitsdaten und sind für
        Personen mit Zugriff auf dieses Browserprofil lesbar.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  );
}
