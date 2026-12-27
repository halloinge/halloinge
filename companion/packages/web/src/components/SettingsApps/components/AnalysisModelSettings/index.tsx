import React from "react";
import { Hint, Select, SelectItem } from "ui";
import { useLocation } from "react-router-dom";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import useSettingsForm from "helpers/useSettingsFormNew";
import { appsApi } from "ducks/appsApi";
const fields = [
  {
    key: "deviceVideo",
    label: "Einnahme-, Sturz- und Szenenerkennung",
    model: "gpt-5.4",
    name: "GPT-5.4",
  },
  {
    key: "packages",
    label: "Medikamentenpackungen lesen",
    model: "gpt-5.4",
    name: "GPT-5.4",
  },
  {
    key: "documents",
    label: "Dokumente und Scans lesen",
    model: "gpt-4o",
    name: "GPT-4o",
  },
  {
    key: "companionVideo",
    label: "Zusätzliche Videoanalyse der Companion-App",
    model: "gpt-4o",
    name: "GPT-4o",
  },
] as const;
function normalized(value: any) {
  return Object.fromEntries(
    fields.map((field) => [
      field.key,
      [field.model, "gpt-6-astra", "local-qwen-leipzig"].includes(value?.[field.key])
        ? value[field.key]
        : "default",
    ])
  );
}
export default function AnalysisModelSettings({
  patient,
  organization,
}: {
  patient: any;
  organization: string;
}) {
  const location = useLocation();
  const store = useSettingsForm({
    api: appsApi,
    id: patient.id,
    customOverviewUrl: `/${organization}/apps${location.search}`,
    prepareFormEntry: (entry) => normalized(entry?.analysisModels),
    prepareSubmit: (values) => ({ analysisModels: normalized(values) }),
  });
  return (
    <SettingsContentWrapper
      {...store}
      allowScroll
      hideDelete
      sidebarBackButtonTitle="Apps"
      submitButtonTitle="Einstellungen speichern"
      title="KI-Modelle"
    >
      <Hint>
        Wählen Sie die Modelle für diese Person. Änderungen gelten ab der
        nächsten Analyse. Die Servervorgabe verwendet das bisherige Modell,
        sofern zentral nichts anderes eingestellt wurde.
      </Hint>
      {fields.map((field) => (
        <Select
          key={field.key}
          id={`analysis-model-${field.key}`}
          labelText={field.label}
          {...store.form.register(field.key)}
        >
          <SelectItem value="default" text="Servervorgabe (Standard)" />
          <SelectItem value={field.model} text={field.name} />
          <SelectItem value="gpt-6-astra" text="GPT-6 Astra (optional)" />
          <SelectItem value="local-qwen-leipzig" text="Local Qwen (Leipzig)" />
        </Select>
      ))}
      <Hint>
        Astra kann höhere Kosten und längere Wartezeiten verursachen. Das
        Organisationsbudget gilt weiterhin für budgetierte Analysen. Stimme und
        Sprachassistent werden separat eingestellt.
      </Hint>
    </SettingsContentWrapper>
  );
}
