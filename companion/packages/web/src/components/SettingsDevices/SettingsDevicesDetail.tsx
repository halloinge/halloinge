import React from "react";
import { Callout, TextInput } from "ui";
import { Trans, useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import { useParams } from "react-router-dom";
import { pickValues as pick } from "ui/platform";

import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import UserSelect from "components/inputs/UserSelect";
import DeviceIcon from "components/DeviceIcon";
import DeviceIdFormatted from "./DeviceIdFormatted";
import useSettingsForm from "helpers/useSettingsFormNew";
import { devicesApi } from "ducks/devices";
import type { LiveDeviceState } from "ducks/deviceLive";
import { deviceByKind } from "helpers/devices/deviceList";
import { format } from "date-fns";
import { useLocaleDate } from "ui/useLocaleDate";
import styles from "./settingsDevicesDetail.module.scss";
import DeviceReconnectCallout from "./DeviceReconnectCallout";

function UpdateEntrySuccess() {
  return <Trans>Hallo Inge was updated successfully</Trans>;
}

export default function SettingsDevicesDetail() {
  const params = useParams<{ organization?: string }>();
  const { t } = useTranslation();
  const store = useSettingsForm({
    api: devicesApi,
    prepareFormEntry: (values) =>
      values
        ? pick(values, "deviceId", "organization", "meta", "patient", "kind")
        : values,
    prepareSubmit: (values) => {
      const payload = pick(
        values,
        "deviceId",
        "organization",
        "meta",
        "patient"
      );
      if (payload.patient === "") payload.patient = null;
      return payload;
    },
  });
  const { entryData, form } = store;
  const device = deviceByKind(entryData?.kind);
  const localeDate = useLocaleDate();
  const isAvatarMediKi = entryData?.kind === "avatarmediki";
  const devices = devicesApi.useGetAllDevicesQuery(
    { organizationId: params.organization },
    { skip: !params.organization }
  );
  const lastSeen = devicesApi.useGetDeviceLastSeenQuery(entryData?.id, {
    skip: !entryData?.id || !isAvatarMediKi,
    pollingInterval: 60_000,
    refetchOnFocus: true,
    refetchOnReconnect: true,
  });
  const liveState = useSelector((state: any) =>
    entryData?.id && isAvatarMediKi
      ? (state.deviceLive?.[entryData.id] as LiveDeviceState | undefined)
      : undefined
  );

  const lastSeenAt = lastSeen.currentData?.lastSeenAt
    ? new Date(lastSeen.currentData.lastSeenAt)
    : null;
  const hasValidLastSeenAt = lastSeenAt && !Number.isNaN(lastSeenAt.getTime());

  const filterPatients = (patients) =>
    (patients || []).map((patient) => ({
      ...patient,
      disabled: Boolean(
        devices.data?.some(
          (candidate) =>
            candidate.id !== entryData?.id && candidate.patient === patient.id
        )
      ),
    }));

  return (
    <SettingsContentWrapper
      {...store}
      components={{ UpdateEntrySuccess }}
      deleteValidationQuestionValue={entryData?.meta?.name || t("delete")}
      title={<Trans>Edit Hallo Inge</Trans>}
    >
      <Callout
        icon={
          <DeviceIcon
            className={styles.deviceIconDetails}
            device={entryData?.kind}
          />
        }
        kind="info"
        title={entryData?.meta?.name || device?.name || "Hallo Inge"}
        subtitle={
          <span className={styles.deviceSummary}>
            <DeviceIdFormatted title="ID:" kind={entryData?.kind}>
              {entryData?.deviceId}
            </DeviceIdFormatted>
            {isAvatarMediKi && (
              <span className={styles.lastSeen}>
                <Trans>Last API contact</Trans>:{" "}
                {lastSeen.isLoading ? (
                  <Trans>Loading...</Trans>
                ) : hasValidLastSeenAt ? (
                  <time dateTime={lastSeenAt.toISOString()}>
                    {format(lastSeenAt, "Pp", localeDate)}
                  </time>
                ) : lastSeen.isError ? (
                  <Trans>Not available</Trans>
                ) : (
                  <Trans>No API contact yet</Trans>
                )}
              </span>
            )}
            {isAvatarMediKi && liveState && (
              <span className={styles.lastSeen}>
                <Trans>Live status</Trans>:{" "}
                {liveState.online ? (
                  <Trans>Connected</Trans>
                ) : (
                  <Trans>Offline</Trans>
                )}
                {typeof liveState.state?.view === "string"
                  ? ` · ${liveState.state.view}`
                  : ""}
              </span>
            )}
          </span>
        }
      />
      {isAvatarMediKi && entryData?.id && (
        <DeviceReconnectCallout
          key={entryData.id}
          deviceId={entryData.id}
          liveState={liveState}
          lastSeenAt={lastSeen.currentData?.lastSeenAt}
        />
      )}
      <TextInput
        helperText={<Trans>A description for the device</Trans>}
        labelText={<Trans>Name</Trans>}
        {...form.register("meta.name")}
      />
      <UserSelect
        category="patient"
        control={form.control}
        filterData={filterPatients}
        helperText={<Trans>Assign this Hallo Inge to a patient</Trans>}
        name="patient"
      />
    </SettingsContentWrapper>
  );
}
