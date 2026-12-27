import React, { useState } from "react";
import {
  Callout,
  InlineLoading,
  LoadError,
  Panel,
  Select,
  SelectItem,
  SettingsIntro,
  Stack,
} from "ui";
import { AppIcon } from "ui/AppIcon";
import { IconSearch } from "@tabler/icons-react";
import { useForm } from "react-hook-form";
import { useLocation } from "react-router-dom";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import { appsApi } from "ducks/appsApi";
import { PHOTO_HUNT_TASKS, photoHuntTask, type PhotoHuntTaskId } from "./tasks";
import styles from "./settings.module.scss";

type PhotoHuntSettingsProps = {
  patient: any;
  organization: string;
};

export default function PhotoHuntSettings({
  patient,
  organization,
}: PhotoHuntSettingsProps) {
  const routeLocation = useLocation();
  const form = useForm<{ taskId?: PhotoHuntTaskId }>();
  const settings = appsApi.useGetSingleAppsQuery(patient.id, {
    pollingInterval: 15_000,
  });
  const [updateApps, updateState] = appsApi.useUpdateSingleAppsMutation();
  const [notice, setNotice] = useState("");
  const [sendError, setSendError] = useState("");
  const current = settings.data?.photoHunt as
    | {
        taskId: PhotoHuntTaskId;
        status: "ready" | "active" | "completed";
      }
    | undefined;
  const selectedTask = photoHuntTask(
    form.watch("taskId") || current?.taskId || PHOTO_HUNT_TASKS[0].id,
  );

  const sendForLater = async () => {
    setNotice("");
    setSendError("");
    try {
      await updateApps({
        id: patient.id,
        values: {
          organization,
          photoHunt: { taskId: selectedTask.id, status: "ready" },
        },
      }).unwrap();
      setNotice(
        `„${selectedTask.companionLabel}“ wartet jetzt auf ${patient.meta?.firstName || "die Person"}.`,
      );
      await settings.refetch();
    } catch {
      setSendError("Die Aufgabe konnte noch nicht gesendet werden.");
    }
  };

  const statusText =
    current?.status === "completed"
      ? "Die letzte Aufgabe wurde gefunden."
      : current?.status === "active"
        ? "Die Aufgabe wird gerade gesucht."
        : current?.status === "ready"
          ? "Eine Aufgabe wartet auf dem Tablet."
          : "";

  return (
    <SettingsContentWrapper
      allowScroll
      hideDelete
      form={form}
      handleSubmit={form.handleSubmit}
      onSubmit={sendForLater}
      loadingCrud={updateState.isLoading}
      hideSubmitButton={settings.isLoading || (settings.isError && !settings.data)}
      overviewUrl={`/${organization}/apps${routeLocation.search}`}
      sidebarBackButtonTitle="Apps"
      submitButtonTitle="Für später senden"
      mobileSubmitButtonTitle="Senden"
      title="Foto-Schatzsuche"
    >
      {settings.isLoading ? (
        <InlineLoading description="Foto-Schatzsuche wird geladen …" />
      ) : settings.isError && !settings.data ? (
        <LoadError title="Foto-Schatzsuche konnte nicht geladen werden." onReload={() => void settings.refetch()} />
      ) : (
        <Stack>
          <SettingsIntro icon={<AppIcon icon={IconSearch} />} title="Den Alltag spielerisch entdecken">
            <p>Wähle eine ruhige Suchaufgabe und sende sie für später auf das Tablet.</p>
            <small>Es gibt keine falschen Funde und keinen Zeitdruck.</small>
          </SettingsIntro>

          {sendError ? (
            <Callout kind="error" title="Senden fehlgeschlagen" subtitle={sendError} />
          ) : notice ? (
            <Callout kind="success" title="Aufgabe gesendet" subtitle={notice} />
          ) : null}

          {statusText ? (
            <Callout title={current && photoHuntTask(current.taskId).companionLabel}>{statusText}</Callout>
          ) : null}

          <Select
            id="photo-hunt-task"
            labelText="Was soll gefunden werden?"
            {...form.register("taskId")}
            value={selectedTask.id}
            disabled={updateState.isLoading}
          >
            {PHOTO_HUNT_TASKS.map((task) => (
              <SelectItem key={task.id} value={task.id} text={task.companionLabel} />
            ))}
          </Select>

          <Panel as="section" className={styles.preview} aria-label="Aufgabenvorschau" aria-live="polite">
            <img src={selectedTask.image} alt={selectedTask.imageAlt} />
            <div>
              <span>Aufgabe auf dem Tablet</span>
              <h3>{selectedTask.prompt}</h3>
            </div>
          </Panel>
        </Stack>
      )}
    </SettingsContentWrapper>
  );
}
