import { useSelector } from "react-redux";
import { devicesApi } from "ducks/devices";
import { Link } from "react-router-dom";
import IntakeBackgroundCapture from "./IntakeBackgroundCapture";
import IntakeEvaluation from "./IntakeEvaluation";
import IntakeReport from "./IntakeReport";
import IntakeStatus from "./IntakeStatus";
import IntakeTimeframe from "./IntakeTimeframe";
import IntakeTestControls from "./IntakeTestControls";
import React, { useState } from "react";
import { useLocation, useParams } from "react-router-dom";
import {
  Actions,
  Callout,
  Button,
  Checkbox,
  Empty,
  Hint,
  InlineLoading,
  Panel,
  Select,
  TextInput,
} from "ui";
import { Controller } from "react-hook-form";
import { appsApi } from "ducks/appsApi";
import useSettingsForm from "helpers/useSettingsFormNew";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import styles from "./intakeTests.module.scss";

const sections = ["Einnahmeberichte", "Auswertung & Export", "Gerätetests", "Einstellungen"] as const;

export default function IntakeSettings({
  patient,
  children,
}: {
  patient: any;
  children?: React.ReactNode;
}) {
  const { organization } = useParams<{ organization: string }>();
  const location = useLocation();
  const [section, setSection] = useState<(typeof sections)[number]>("Einnahmeberichte");
  const store = useSettingsForm({
    api: appsApi,
    id: patient.id,
    customOverviewUrl: `/${organization}/apps${location.search}`,
    prepareFormEntry: (entry) => ({
      triggerSource: entry?.intakeDetection?.triggerSource || "anabox",
      withoutAnaboxTrigger: entry?.intakeDetection?.withoutAnaboxTrigger === true,
      puckAddress: entry?.intakeDetection?.puckAddress || "",
      dailyTimes: (entry?.intakeDetection?.dailyTimes || []).join(", "),
      timeZone: entry?.intakeDetection?.timeZone || "Europe/Berlin",
      enabled: entry?.intakeDetection?.enabled === true,
      saveAllFrames: entry?.intakeDetection?.saveAllFrames === true,
      generatePreviews: entry?.intakeDetection?.generatePreviews === true,
      enableMediaPipe: entry?.intakeDetection?.enableMediaPipe === true,
      mediaPipeAllFrames: entry?.intakeDetection?.mediaPipeAllFrames === true,
      timeoutMinutes: entry?.intakeDetection?.timeoutMinutes || 60,
    }),
    prepareSubmit: (values) => ({
      intakeDetection: {
        triggerSource: values.triggerSource,
        withoutAnaboxTrigger: Boolean(values.withoutAnaboxTrigger),
        puckAddress: values.puckAddress || null,
        dailyTimes: [...new Set(String(values.dailyTimes || "").split(/[,;\s]+/).filter(Boolean))],
        timeZone: values.timeZone,
        enabled: Boolean(values.enabled),
        saveAllFrames: Boolean(values.saveAllFrames),
        generatePreviews: Boolean(values.generatePreviews),
        enableMediaPipe: Boolean(values.enableMediaPipe),
        mediaPipeAllFrames: Boolean(values.mediaPipeAllFrames),
        timeoutMinutes: Number(values.timeoutMinutes),
      },
    }),
  });
  const { control, watch, setValue } = store.form;
  const { currentData: devices = [] } = devicesApi.useSearchDevicesQuery({ patient: patient.id });
  const device = devices.find((d: any) => d.kind === "avatarmediki");
  const live = useSelector((state: any) => device?.id ? state.deviceLive?.[device.id] : undefined);
  const pucks = (live?.state?.bluetooth?.devices || []).filter((d: any) => d.kind === "puck" && d.remembered);
  const isPuck = watch("triggerSource") === "puck";
  const withoutAnaboxTrigger = !isPuck && watch("withoutAnaboxTrigger");
  const connection = appsApi.useGetAnaboxConnectionQuery(
    { patientId: patient.id },
    { pollingInterval: 15_000 }
  );
  const history = appsApi.useGetMedicationIntakesQuery(
    { patientId: patient.id },
    { pollingInterval: 5_000 }
  );
  const regularIntakes = (history.data || []).filter(
    (entry: any) => !entry.isTest
  );
  return (
    <SettingsContentWrapper
      {...store}
      allowScroll
      components={{ SidebarContentBody: React.Fragment }}
      hideForm={section !== "Einstellungen"}
      hideSubmitButton={section !== "Einstellungen"}
      beforeForm={
        <Actions className={styles.sectionNav} role="group" aria-label="Bereiche der Einnahmeerkennung">
          {sections.map(item => (
            <Button kind={section === item ? "primary" : "secondary"} type="button" key={item} aria-pressed={section === item} onClick={() => setSection(item)}>
              {item}
            </Button>
          ))}
        </Actions>
      }
      sidebarBackButtonTitle="Apps"
      title="Einnahmeerkennung"
      hideDelete
      afterContent={
        <>
          <div hidden={section !== "Auswertung & Export"}>
            <IntakeEvaluation key={`evaluation-${patient.id}`} patientId={patient.id}
              patientName={`${patient.meta?.firstName || ""} ${patient.meta?.lastName || ""}`.trim()} />
          </div>
          <div hidden={section !== "Gerätetests"}>
            <IntakeBackgroundCapture key={`background-${patient.id}`} patientId={patient.id} />
            <IntakeTestControls key={patient.id} patientId={patient.id} />
          </div>
          <div hidden={section !== "Einnahmeberichte"}>
            <section
              className={styles.records}
              aria-label="Einnahmezeiten und Rückmeldungen"
            >
              <h3>Einnahmezeiten und Rückmeldungen</h3>
              <Hint>
                Die überwachten Einnahmen mit Kameraauswertung und vollständigem
                Gesprächsverlauf.
              </Hint>
              {history.isError ? (
                <Callout
                  kind="error"
                  title="Einnahmezeiten konnten nicht geladen werden."
                />
              ) : history.isLoading ? (
                <InlineLoading description="Einnahmezeiten werden geladen …" />
              ) : !regularIntakes.length ? (
                <Empty title="Noch keine überwachten Einnahmezeiten" />
              ) : (
                regularIntakes.map((entry: any) => (
                  <Panel as="article" key={entry.key} className={styles.test}>
                    <header className={styles.testHeader}>
                      <h4>
                        {new Date(entry.scheduledAt).toLocaleString("de-DE")}
                      </h4>
                      <IntakeStatus entry={entry} />
                    </header>
                    <p className={styles.testMeta}>{entry.names?.join(", ")}</p>
                    {entry.feedback?.conclusion && <p className={styles.testMeta}>
                      Gesprächsrückmeldung: {entry.feedback.conclusion}
                    </p>}
                    <IntakeReport entry={entry} patientId={patient.id} />
                  </Panel>
                ))
              )}
            </section>
            {children}
          </div>
        </>
      }
    >
      {!isPuck && (connection.isLoading ? (
        <InlineLoading description="ANABOX-Verbindung wird geprüft …" />
      ) : (
        <Callout
          kind={
            connection.isError
              ? "error"
              : connection.data?.connected
              ? "success"
              : "warning"
          }
          role="status"
          title={
            connection.isError
              ? "ANABOX-Verbindung konnte nicht geprüft werden."
              : connection.data?.connected
              ? "ANABOX smart verbunden"
              : "Keine ANABOX smart verbunden"
          }
          subtitle={
            !connection.isError && !connection.data?.connected
              ? "Bitte zuerst unter Medikationsplan verbinden."
              : undefined
          }
        />
      ))}
      <div className={styles.triggerSettings}>
        <Select id="intake-trigger-source" labelText="Einnahmeplan und Auslöser" value={watch("triggerSource")} onChange={e => setValue("triggerSource", e.target.value, { shouldDirty: true })}>
          <option value="anabox">{withoutAnaboxTrigger ? "ANABOX smart – nur Einnahmeplan" : "ANABOX smart – Becherentnahme"}</option>
          <option value="puck">Puck.js – Bewegung oder Taste am Medikamentenspender</option>
        </Select>
        {!isPuck && <>
          <Checkbox
            id="intake-without-anabox-trigger"
            labelText="Ohne ANABOX smart als Auslöser arbeiten"
            checked={watch("withoutAnaboxTrigger")}
            onChange={event => setValue("withoutAnaboxTrigger", event.target.checked, { shouldDirty: true })}
          />
          <Hint>
            Die Einnahmezeiten kommen weiterhin aus dem Medikationsplan. Die Kamera und YOLO
            laufen ab der Einnahmezeit über den gesamten eingestellten Zeitraum, auch ohne
            Becherentnahme-Signal. Am Ende wird die relevanteste Bildfolge mit Vor- und Nachlauf
            ausgewertet. Pro Einnahme bleibt das OpenAI-Budget auf höchstens das Dreifache
            einer regulären Erstprüfung begrenzt.
          </Hint>
        </>}
        {isPuck && <>
          <p>Verwende einen normalen Medikamentenspender mit befestigtem Puck. Die folgenden täglichen Zeiten ersetzen den ANABOX-Zeitplan für die Einnahmeerkennung.</p>
          <Link to={`/${organization}/apps/bluetooth${location.search}`}>Puck verbinden und testen</Link>
          <Controller name="puckAddress" control={control} rules={{ validate: value => !watch("enabled") || Boolean(value) || "Bitte einen Puck wählen." }} render={({ field, fieldState }) => <>
            <Select id="intake-puck" labelText="Puck für diesen Patienten" {...field} invalid={!!fieldState.error} invalidText={fieldState.error?.message}><option value="">Puck auswählen</option>
              {field.value && !pucks.some((p: any) => p.address === field.value) && <option value={field.value}>Gespeicherter Puck · {field.value} (Status nicht verfügbar)</option>}
              {pucks.map((p: any) => <option value={p.address} key={p.address}>{p.name} · {p.address.slice(-8)} · {live?.online && p.connected ? "Verbunden" : "Nicht verbunden"}</option>)}
            </Select>
          </>} />
          <Controller name="dailyTimes" control={control} rules={{ validate: value => {
            const times = String(value || "").split(/[,;\s]+/).filter(Boolean);
            return ((!watch("enabled") || times.length > 0) && times.length <= 24 && times.every(t => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t))) || "Bitte Uhrzeiten im Format 08:00, 12:00, 18:00 eingeben (maximal 24).";
          } }} render={({ field, fieldState }) => <>
            <TextInput id="intake-daily-times" labelText="Tägliche Einnahmezeiten" {...field} placeholder="08:00, 12:00, 18:00" invalid={!!fieldState.error} invalidText={fieldState.error?.message} />
          </>} />
          <Controller name="timeZone" control={control} rules={{ validate: value => { try { new Intl.DateTimeFormat("de", { timeZone: value }); return Boolean(value) || "Bitte eine Zeitzone angeben."; } catch { return "Bitte eine gültige Zeitzone angeben, z. B. Europe/Berlin."; } } }} render={({ field, fieldState }) => <>
            <TextInput id="intake-timezone" labelText="Zeitzone der Einnahmezeiten" {...field} placeholder="Europe/Berlin" invalid={!!fieldState.error} invalidText={fieldState.error?.message} />
          </>} />
          <p>Bewegungen außerhalb einer fälligen Einnahmezeit und Signale im Bluetooth-Testmodus lösen keine Einnahme aus. Die Kameraauswertung und Rückfrage bleiben aktiv.</p>
        </>}
      </div>
      <Checkbox
        id="intake-detection-enabled"
        labelText="Einnahmeerkennung aktivieren"
        checked={watch("enabled")}
        onChange={(event) =>
          setValue("enabled", event.target.checked, { shouldDirty: true })
        }
      />
      <Hint>
        {withoutAnaboxTrigger
          ? "Die Kamera beobachtet den gesamten Zeitraum im Hintergrund. YOLO wählt die wichtigste zusammenhängende Bildfolge aus; bei unklarem Ergebnis folgt nach der Auswertung eine Rückfrage."
          : "Ab der geplanten Einnahmezeit läuft die Kamera im Hintergrund. Bis zur Auslösung bleiben nur die letzten 30 Sekunden im Arbeitsspeicher. Nach dem Signal werden weitere 50 Sekunden aufgenommen und ausgewertet."}
      </Hint>
      <Checkbox
        id="intake-generate-previews"
        labelText="Skelettbilder mit Langzeitbelichtung mitgenerieren"
        checked={watch("generatePreviews")}
        onChange={(event) => setValue("generatePreviews", event.target.checked, { shouldDirty: true })}
      />
      <Hint>
        Für neue Aufnahmen und Kameratests wird der gespeicherte Hintergrund des Geräts verwendet.
        Unter „Gerätetests“ kannst du ihn separat aufnehmen. Ohne passenden Hintergrund werden bis zu zehn Bilder
        der letzten fünf Sekunden verwendet, maximal 500 Pixel breit. Der Tab „Skelettbilder“ zeigt
        die YOLO-Überlagerungen und die Auswahl für DeepAI mit Begründung.
        Die Erzeugung läuft parallel zur Auswertung. Falls die Zusammenrechnung
        nicht möglich ist, wird das letzte Kamerabild verwendet.
      </Hint>
      <Checkbox
        id="intake-save-all-frames"
        labelText="Alle Frames speichern"
        checked={watch("saveAllFrames")}
        onChange={(event) => setValue("saveAllFrames", event.target.checked, { shouldDirty: true })}
      />
      <Hint>
        Speichert jedes aufgenommene Einzelbild neuer Einnahmen und Kameratests als verkleinertes JPG
        mit maximal 1000 Pixel Breite. Im Tab „Skelettbilder“ erscheinen diese Kamerabilder statt der
        Langzeitbelichtung. Das Skelett-Overlay lässt sich dort ein- und ausblenden.
        Die Bilder enthalten die aufgenommene Person und Umgebung; Größe und Qualität werden bei
        vielen Bildern weiter reduziert. Diese Option funktioniert auch ohne Langzeitbelichtung.
        Ohne ANABOX-Auslöser werden nur Bilder der ausgewählten Bildfolge gespeichert,
        nicht des gesamten Beobachtungszeitraums.
      </Hint>
      <Checkbox
        id="intake-enable-mediapipe"
        labelText="Finger und Gesicht mit MediaPipe mitgenerieren"
        checked={watch("enableMediaPipe")}
        onChange={(event) => setValue("enableMediaPipe", event.target.checked, { shouldDirty: true })}
      />
      <Hint>
        Ergänzt für neue Aufnahmen und Kameratests Finger, Lippen und Augen in den Skelettbildern
        und der Animation. Erzeugt auch bei ausgeschalteter Langzeitbelichtungsoption Skelettbilder.
        Bei „Alle Frames speichern“ werden die Details über den jeweiligen Kamerabildern angezeigt.
        Standardmäßig werden bis zu 30 Originalbilder nach der Hauptauswertung
        zusätzlich verarbeitet; DeepAI-Bilder werden bevorzugt. Die Aufnahme und das
        Gespräch warten darauf nicht. Die Einnahmeentscheidung bleibt unverändert.
      </Hint>
      <Checkbox
        id="intake-mediapipe-all-frames"
        labelText="Alle Vorschauframes mit MediaPipe verarbeiten"
        checked={watch("mediaPipeAllFrames")}
        disabled={!watch("enableMediaPipe")}
        onChange={(event) => setValue("mediaPipeAllFrames", event.target.checked, { shouldDirty: true })}
      />
      <Hint>
        Verarbeitet jedes aufgenommene Vorschau-Einzelbild statt einer Auswahl von maximal 30 Bildern.
        Ohne das 45-Sekunden-Gesamtlimit: Die Bilder werden nacheinander im Hintergrund verarbeitet.
        Das benötigt mehr Rechenzeit; die vollständigen Details erscheinen nach Abschluss.
        Bei Abbruch oder wiederholten Dienstfehlern können Bilder ohne Details bleiben.
      </Hint>
      <Controller
        name="timeoutMinutes"
        control={control}
        rules={{
          required: "Bitte einen Gesamtzeitraum eingeben.",
          validate: value => (Number.isInteger(value) && value >= 1 && value <= 180)
            || "Der Gesamtzeitraum muss zwischen 1 Minute und 3 Stunden liegen.",
        }}
        render={({ field, fieldState }) => (
          <IntakeTimeframe withoutAnaboxTrigger={withoutAnaboxTrigger} value={field.value} onChange={field.onChange} onBlur={field.onBlur}
            inputRef={field.ref} error={fieldState.error?.message} />
        )}
      />
    </SettingsContentWrapper>
  );
}
