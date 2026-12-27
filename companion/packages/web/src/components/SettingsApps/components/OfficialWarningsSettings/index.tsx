import React, { useEffect, useState } from "react";
import {
  Button,
  Callout,
  Checkbox,
  Hint,
  InlineLoading,
  NativeInput,
  Panel,
  Select,
  SelectItem,
  SettingsIntro,
  TextInput,
} from "ui";
import { AppIcon } from "ui/AppIcon";
import { IconMapPin, IconShieldExclamation } from "@tabler/icons-react";
import { useLocation } from "react-router-dom";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import { appsApi } from "ducks/appsApi";
import useSettingsForm from "helpers/useSettingsFormNew";
import styles from "../../styles.module.scss";

type OfficialWarningRegion = {
  districtKey: string;
  locationName: string;
  districtName: string;
  federalState: string;
  examplePostalCode: string | null;
};

const SEVERITY_OPTIONS = [
  { value: "Minor", label: "Alle amtlichen Meldungen" },
  { value: "Moderate", label: "Ab mäßiger Gefahr" },
  { value: "Severe", label: "Nur schwere und extreme Gefahren" },
  { value: "Extreme", label: "Nur extreme Gefahren" },
] as const;

export default function OfficialWarningsSettings({
  patient,
  organization,
}: {
  patient: any;
  organization: string;
}) {
  const routeLocation = useLocation();
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const store = useSettingsForm({
    api: appsApi,
    id: patient.id,
    customOverviewUrl: `/${organization}/apps${routeLocation.search}`,
    prepareFormEntry: (entryData) => ({
      enabled: entryData?.officialWarnings?.enabled === true,
      districtKey: entryData?.officialWarnings?.districtKey || "",
      locationName: entryData?.officialWarnings?.locationName || "",
      minimumSeverity: entryData?.officialWarnings?.minimumSeverity || "Minor",
    }),
    prepareSubmit: (values) => ({
      officialWarnings: {
        enabled: Boolean(values.enabled),
        districtKey: values.districtKey || null,
        locationName: values.locationName || null,
        minimumSeverity: values.minimumSeverity,
      },
    }),
  });
  const { register, setValue, watch } = store.form;
  const enabled = watch("enabled");
  const districtKey = watch("districtKey");
  const locationName = watch("locationName");

  useEffect(() => {
    const timeout = window.setTimeout(
      () => setDebouncedQuery(searchTerm.trim()),
      350,
    );
    return () => window.clearTimeout(timeout);
  }, [searchTerm]);

  useEffect(() => {
    setSearchTerm("");
    setDebouncedQuery("");
  }, [patient.id]);

  const regionSearch = appsApi.useGetOfficialWarningRegionsQuery(
    { patientId: patient.id, q: debouncedQuery },
    { skip: !enabled || Boolean(districtKey) || debouncedQuery.length < 2 },
  );
  const regions = (regionSearch.data || []) as OfficialWarningRegion[];

  const selectRegion = (region: OfficialWarningRegion) => {
    setValue("districtKey", region.districtKey, {
      shouldDirty: true,
      shouldValidate: true,
    });
    setValue("locationName", region.locationName, {
      shouldDirty: true,
      shouldValidate: true,
    });
    setSearchTerm("");
  };

  return (
    <SettingsContentWrapper
      {...store}
      allowScroll
      hideDelete
      sidebarBackButtonTitle="Apps"
      submitButtonTitle="Warnungen speichern"
      title="Amtliche Warnungen"
      wrapperClasses={styles.officialWarningsSettings}
    >
      <SettingsIntro icon={<AppIcon icon={IconShieldExclamation} />} title="Warnungen direkt auf dem Gerät">
        <p>
          Das Gerät zeigt aktuelle amtliche Meldungen aus dem Bundeswarnportal
          und der Warn-App NINA an. Dazu gehören auch über MoWaS übernommene
          KATWARN-Meldungen.
        </p>
      </SettingsIntro>

      <Checkbox
        id="official-warnings-enabled"
        labelText="Amtliche Warnungen auf dem Gerät anzeigen"
        {...register("enabled")}
      />

      <NativeInput
        type="hidden"
        {...register("districtKey", {
          validate: (value) => !enabled || /^\d{5}$/.test(value),
        })}
      />
      <NativeInput
        type="hidden"
        {...register("locationName", {
          validate: (value) => !enabled || Boolean(value.trim()),
        })}
      />

      {enabled ? (
        <>
          <Panel as="section" className={styles.officialWarningsLocation}>
            <header>
              <AppIcon icon={IconMapPin} />
              <div>
                <h3>Warngebiet</h3>
                <p>
                  Die Meldungen werden auf Ebene des Stadt- oder Landkreises
                  abgerufen.
                </p>
              </div>
            </header>
            {districtKey && locationName ? (
              <div className={styles.officialWarningsSelection}>
                <div>
                  <strong>{locationName}</strong>
                  <span>Kreisschlüssel {districtKey}</span>
                </div>
                <Button
                  type="button"
                  kind="tertiary"
                  onClick={() => {
                    setValue("districtKey", "", { shouldDirty: true });
                    setValue("locationName", "", { shouldDirty: true });
                  }}
                >
                  Anderen Ort wählen
                </Button>
              </div>
            ) : (
              <div className={styles.officialWarningsSearch}>
                <TextInput
                  id="official-warnings-location-search"
                  labelText="Ort oder Postleitzahl"
                  placeholder="z. B. Leipzig oder 04109"
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  autoComplete="postal-code"
                />
                {regionSearch.isFetching ? (
                  <InlineLoading description="Warngebiet wird gesucht …" />
                ) : regionSearch.isError ? (
                  <Callout kind="error">
                    Die Ortssuche ist gerade nicht erreichbar. Bitte versuchen
                    Sie es erneut.
                  </Callout>
                ) : debouncedQuery.length >= 2 && !regions.length ? (
                  <Hint>
                    Kein passendes Warngebiet gefunden. Prüfen Sie Ort oder
                    Postleitzahl.
                  </Hint>
                ) : null}
                {regions.length ? (
                  <div className={styles.officialWarningsResults}>
                    {regions.map((region) => (
                      <Button
                        kind="secondary"
                        type="button"
                        key={region.districtKey}
                        onClick={() => selectRegion(region)}
                      >
                        <strong>{region.locationName}</strong>
                        <span>
                          {region.districtName} · {region.federalState}
                          {region.examplePostalCode
                            ? ` · ${region.examplePostalCode}`
                            : ""}
                        </span>
                      </Button>
                    ))}
                  </div>
                ) : null}
              </div>
            )}
          </Panel>

          <Select
            id="official-warnings-minimum-severity"
            labelText="Mindestwarnstufe"
            helperText="Entwarnungen werden entsprechend derselben Warnstufe berücksichtigt."
            {...register("minimumSeverity")}
          >
            {SEVERITY_OPTIONS.map((option) => (
              <SelectItem
                key={option.value}
                value={option.value}
                text={option.label}
              />
            ))}
          </Select>
        </>
      ) : null}
    </SettingsContentWrapper>
  );
}
