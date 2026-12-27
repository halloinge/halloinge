import React, { type Ref } from "react";
import { Hint, NumberInput } from "ui";
import styles from "./intakeTests.module.scss";

export default function IntakeTimeframe({ value, onChange, onBlur, inputRef, error, withoutAnaboxTrigger = false }: {
  value: number | "";
  onChange: (value: number | "") => void;
  onBlur?: () => void;
  inputRef?: Ref<HTMLInputElement>;
  error?: string;
  withoutAnaboxTrigger?: boolean;
}) {
  const valid = typeof value === "number" && Number.isFinite(value);
  const hours = valid ? Math.floor(value / 60) : 0;
  const minutes = valid ? value % 60 : 0;
  const delay = (part: number) => ((valid ? value : 60) * part).toLocaleString("de-DE", { maximumFractionDigits: 1 });
  return <section className={styles.timeframe} aria-label="Gesamtzeitraum ab Einnahmezeit">
    <h3>Gesamtzeitraum ab Einnahmezeit</h3>
    <Hint>Die vier Stufen richten sich nach diesem Zeitraum. Standard: 1 Stunde. Einstellbar von 1 Minute bis 3 Stunden.</Hint>
    <div className={styles.durationFields}>
    <NumberInput id="intake-timeframe-hours" labelText="Stunden" ref={inputRef}
      value={valid ? hours : ""} min={0} max={3} step={1} onBlur={onBlur}
      invalid={Boolean(error)} invalidText={error}
      onChange={(_event, next) => onChange(Number.isFinite(next) ? next * 60 + minutes : "")} />
    <NumberInput id="intake-timeframe-minutes" labelText="Zusätzliche Minuten"
      value={valid ? minutes : ""} min={0} max={59} step={1} onBlur={onBlur}
      invalid={Boolean(error)} invalidText={error}
      onChange={(_event, next) => onChange(Number.isFinite(next) ? hours * 60 + next : "")} />
    </div>
    {valid && value >= 1 && value <= 180 ? <ul className={`${styles.muted} ${styles.timeframeSteps}`}>
      <li>Ab Einnahmezeit (0 %): Info mit der geplanten Uhrzeit.</li>
      <li>Nach {delay(0.3)} Minuten (30 %): Bitte nehmen Sie Ihre Medikamente – ohne Ton.</li>
      <li>Nach {delay(0.6)} Minuten (60 %): gleiche Aufforderung mit zunehmend lauterem Ton.</li>
      <li>Nach {delay(1)} Minuten (100 %): {withoutAnaboxTrigger ? "Auswertung der Bildfolge; bei unklarem Ergebnis anschließend Rückfrage mit „Beantworten“." : "Rückfrage mit „Beantworten“."}</li>
    </ul> : null}
    <Hint>Bei erkannter Einnahme enden die Erinnerungen. Der Ton überschreitet die eingestellte Gerätelautstärke nicht; Stummschaltung bleibt wirksam.</Hint>
  </section>;
}
