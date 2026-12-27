import React from "react";
import { Checkbox, Select } from "ui";
import { Controller } from "react-hook-form";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import TimezoneSelect from "components/inputs/TimezoneSelect";
import { appsApi } from "ducks/appsApi";
import useSettingsForm from "helpers/useSettingsFormNew";
import { useLocation } from "react-router-dom";

type ClockSettingsProps = {
  patient: any;
  organization: string;
};

export default function ClockSettings({
  patient,
  organization,
}: ClockSettingsProps) {
  const location = useLocation();
  const localTimeZone =
    Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Berlin";
  const store = useSettingsForm({
    api: appsApi,
    id: patient.id,
    customOverviewUrl: `/${organization}/apps${location.search}`,
    prepareFormEntry: (entryData) => ({
      displayMode: entryData?.clock?.displayMode ?? "digital",
      textSize: entryData?.clock?.textSize ?? "extra-large",
      showSeconds: entryData?.clock?.showSeconds ?? true,
      showDate: entryData?.clock?.showDate ?? true,
      showWeekday: entryData?.clock?.showWeekday ?? true,
      dateFormat: entryData?.clock?.dateFormat ?? "long",
      timeZone:
        entryData?.clock?.timeZone || patient?.timezone || localTimeZone,
    }),
    prepareSubmit: (values) => ({
      clock: {
        displayMode: values.displayMode,
        timeZone: values.timeZone,
        textSize: values.textSize,
        showSeconds: values.showSeconds,
        showDate: values.showDate,
        showWeekday: values.showWeekday,
        dateFormat: values.dateFormat,
      },
    }),
  });
  const { control } = store.form;

  return (
    <SettingsContentWrapper
      {...store}
      allowScroll
      hideDelete
      sidebarBackButtonTitle="Apps"
      submitButtonTitle="Uhreinstellungen speichern"
      title="Uhr"
    >
      <Controller
        control={control}
        name="displayMode"
        render={({ field }) => (
          <Select {...field} id="clock-display-mode" labelText="Uhranzeige">
            <option value="digital">Digital (Standard)</option>
            <option value="analog">Analog – runde Uhr mit Zeigern</option>
          </Select>
        )}
      />
      <Controller
        control={control}
        name="timeZone"
        rules={{ required: true }}
        render={({ field: { onChange, value } }) => (
          <TimezoneSelect
            value={value}
            labelText="Zeitzone"
            helperText="Die Umstellung zwischen Sommer- und Winterzeit erfolgt automatisch."
            onChange={(option) => onChange(option.utc[0])}
          />
        )}
      />
      <Controller
        control={control}
        name="textSize"
        render={({ field }) => (
          <Select {...field} id="clock-text-size" labelText="Schriftgröße">
            <option value="large">Groß</option>
            <option value="extra-large">Extra groß (Standard)</option>
          </Select>
        )}
      />
      {([
        ["showSeconds", "Sekunden anzeigen"],
        ["showWeekday", "Wochentag anzeigen"],
        ["showDate", "Datum anzeigen"],
      ] as const).map(([name, label]) => (
        <Controller
          key={name}
          control={control}
          name={name}
          render={({ field: { value, onChange } }) => (
            <Checkbox
              id={`clock-${name}`}
              labelText={label}
              checked={Boolean(value)}
              onChange={(event) => onChange(event.currentTarget.checked)}
            />
          )}
        />
      ))}
      <Controller
        control={control}
        name="dateFormat"
        render={({ field }) => (
          <Select {...field} id="clock-date-format" labelText="Datumsformat">
            <option value="long">13. September 2026</option>
            <option value="numeric">13.09.2026</option>
          </Select>
        )}
      />
    </SettingsContentWrapper>
  );
}
