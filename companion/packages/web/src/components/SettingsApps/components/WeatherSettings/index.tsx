import React from "react";
import { Controller } from "react-hook-form";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import { appsApi } from "ducks/appsApi";
import useSettingsForm from "helpers/useSettingsFormNew";
import { Trans } from "react-i18next";
import { useLocation } from "react-router-dom";
import LocationSelect from "./LocationSelect";

export default function WeatherSettings({
  patient,
  organization,
}: {
  patient: any;
  organization: string;
}) {
  const routeLocation = useLocation();
  const store = useSettingsForm({
    api: appsApi,
    id: patient.id,
    customOverviewUrl: `/${organization}/apps${routeLocation.search}`,
    prepareFormEntry: (entryData) => ({
      location: entryData?.weather?.location || "",
    }),
    prepareSubmit: (values) => ({
      weather: { location: values.location.trim() },
    }),
  });
  const { control } = store.form;

  return (
    <SettingsContentWrapper
      {...store}
      allowScroll
      hideDelete
      sidebarBackButtonTitle="Apps"
      title={<Trans>Weather</Trans>}
    >
      <Controller
        control={control}
        name="location"
        rules={{ required: "Bitte einen Ort auswählen oder eingeben.", maxLength: 160 }}
        render={({ field, fieldState }) => (
          <LocationSelect
            {...field}
            patientId={patient.id}
            error={fieldState.error?.message}
          />
        )}
      />
    </SettingsContentWrapper>
  );
}
