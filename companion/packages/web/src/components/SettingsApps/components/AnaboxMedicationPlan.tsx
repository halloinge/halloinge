import React, { useMemo, useState } from "react";
import { AppIcon } from "ui/AppIcon";
import { IconLinkOff } from "@tabler/icons-react";
import {
  Anchor,
  Callout,
  ConfirmAction,
  InlineLoading,
  Panel,
  Select,
  SelectItem,
  TextInput,
} from "ui";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import { appsApi } from "ducks/appsApi";
import { useForm } from "react-hook-form";
import { useLocation } from "react-router-dom";
import styles from "../styles.module.scss";

type OrganizationOption = {
  organizationId: string;
  organizationName: string;
};

type UserOption = {
  organizationId: string;
  userId: string;
  userName: string;
};

type ConnectionFormValues = {
  apiKey: string;
  externalOrganizationId: string;
  externalUserId: string;
};

type MedicationEntry = {
  id: string;
  name: string;
  amount: number;
  unit: string | null;
  date: string | null;
  timeCategory: string;
  emptyStomach: boolean;
  instruction: string | null;
  reason: string | null;
  manufacturer: string | null;
};

const categoryNames: Record<string, string> = {
  morning: "Morgens",
  noon: "Mittags",
  evening: "Abends",
  night: "Nachts",
  bedtime: "Vor dem Schlafengehen",
  onDemand: "Bei Bedarf",
  notSet: "Weitere Einnahmen",
};

const errorText = (error: any): string =>
  error?.data?.message ||
  error?.error ||
  error?.message ||
  "Die ANABOX-smart-Verbindung konnte nicht hergestellt werden.";

const intakeTime = (entry: MedicationEntry): string | null => {
  if (!entry.date) return null;
  const date = new Date(entry.date);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("de-DE", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
};

export default function AnaboxMedicationPlan({ patient, organization }: any) {
  const routeLocation = useLocation();
  const [organizations, setOrganizations] = useState<OrganizationOption[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [connectError, setConnectError] = useState("");
  const form = useForm<ConnectionFormValues>({
    defaultValues: {
      apiKey: "",
      externalOrganizationId: "",
      externalUserId: "",
    },
  });
  const status = appsApi.useGetAnaboxConnectionQuery({ patientId: patient.id });
  const [connectAnabox, connectState] = appsApi.useConnectAnaboxMutation();
  const [disconnectAnabox, disconnectState] =
    appsApi.useDisconnectAnaboxMutation();
  const plan = appsApi.useGetAnaboxMedicationPlanQuery(
    { patientId: patient.id },
    { skip: status.data?.connected !== true },
  );
  const selectedOrganizationId = form.watch("externalOrganizationId");
  const connectedOrganizationUrl = status.data?.organizationId
    ? `https://memo.wirewire.de/${encodeURIComponent(status.data.organizationId)}`
    : null;
  const connectedUserUrl = connectedOrganizationUrl && status.data?.patientId
    ? `${connectedOrganizationUrl}/calendar/user/${encodeURIComponent(status.data.patientId)}`
    : null;
  const availableUsers = users.filter(
    ({ organizationId }) => organizationId === selectedOrganizationId,
  );

  const groupedEntries = useMemo(() => {
    const groups = new Map<string, MedicationEntry[]>();
    (plan.data?.entries || []).forEach((entry: MedicationEntry) => {
      const group = entry.timeCategory || "notSet";
      groups.set(group, [...(groups.get(group) || []), entry]);
    });
    return Array.from(groups.entries());
  }, [plan.data?.entries]);

  const connect = async ({
    apiKey,
    externalOrganizationId,
    externalUserId,
  }: ConnectionFormValues) => {
    setConnectError("");
    try {
      const result = await connectAnabox({
        patientId: patient.id,
        organization,
        apiKey: apiKey.trim(),
        ...(externalOrganizationId && externalUserId
          ? { externalOrganizationId, externalUserId }
          : {}),
      }).unwrap();

      if (!result.connected) {
        const discoveredOrganizations = result.organizations || [];
        const discoveredUsers = result.users || [];
        const firstOrganizationId =
          discoveredOrganizations[0]?.organizationId || "";
        const firstUserId =
          discoveredUsers.find(
            (user: UserOption) => user.organizationId === firstOrganizationId,
          )?.userId || "";
        setOrganizations(discoveredOrganizations);
        setUsers(discoveredUsers);
        form.setValue("externalOrganizationId", firstOrganizationId);
        form.setValue("externalUserId", firstUserId);
        return;
      }

      form.reset();
      setOrganizations([]);
      setUsers([]);
    } catch (error) {
      setConnectError(errorText(error));
    }
  };

  const disconnect = async () => {
    setConnectError("");
    try {
      await disconnectAnabox({ patientId: patient.id }).unwrap();
      form.reset();
      setOrganizations([]);
      setUsers([]);
    } catch (error) {
      setConnectError(errorText(error));
    }
  };

  const onSubmit = async (values: ConnectionFormValues) => {
    if (status.data?.connected) {
      await plan.refetch();
      return;
    }
    await connect(values);
  };

  const submitButtonTitle = status.data?.connected
    ? "Aktualisieren"
    : organizations.length
      ? "Auswahl verbinden"
      : "API-Key prüfen";

  return (
    <SettingsContentWrapper
      additionalHeader={
        status.data?.connected ? (
          <ConfirmAction disabled={disconnectState.isLoading}
            kind="tertiary"
            icon={<AppIcon icon={IconLinkOff} />}
            onConfirm={() => void disconnect()}
                  heading="ANABOX smart wirklich trennen?" confirmLabel="Trennen">
            Trennen
          </ConfirmAction>
        ) : undefined
      }
      allowScroll
      form={form}
      handleSubmit={form.handleSubmit}
      hideDelete
      hideSubmitButton={status.isLoading}
      isDirtyAlt={form.formState.isDirty}
      loadingCrud={connectState.isLoading || plan.isFetching}
      mobileSubmitButtonTitle={submitButtonTitle}
      onSubmit={onSubmit}
      overviewUrl={`/${organization}/apps${routeLocation.search}`}
      sidebarBackButtonTitle="Apps"
      submitButtonTitle={submitButtonTitle}
      title="Medikationsplan"
    >
      {status.isLoading ? (
        <div>
          <InlineLoading description="ANABOX-smart-Verbindung wird geladen …" />
        </div>
      ) : !status.data?.connected ? (
        <>
          {status.isError && (
            <Callout
              kind="error"
              title="Verbindungsstatus konnte nicht geladen werden"
              subtitle={errorText(status.error)}
            />
          )}
          {connectError && (
            <Callout
              kind="error"
              title="Verbindung fehlgeschlagen"
              subtitle={connectError}
            />
          )}

          <div className={styles.anaboxForm}>
            <TextInput
              autoComplete="off"
              labelText="ANABOX-smart-API-Key"
              helperText="Den API-Key erzeugen Sie in der ANABOX-smart-App unter Konto → API für Entwickler."
              placeholder="API-Key einfügen"
              type="password"
              {...form.register("apiKey", {
                required: "Geben Sie einen API-Key ein.",
                minLength: {
                  value: 32,
                  message: "Der API-Key ist zu kurz.",
                },
              })}
            />

            {organizations.length > 0 && (
              <>
                <Select
                  labelText="Organisation"
                  {...form.register("externalOrganizationId", {
                    required: "Wählen Sie eine Organisation aus.",
                  })}
                  onChange={(event) => {
                    const organizationId = event.target.value;
                    const firstUserId =
                      users.find(
                        (user) => user.organizationId === organizationId,
                      )?.userId || "";
                    form.setValue("externalOrganizationId", organizationId, {
                      shouldDirty: true,
                    });
                    form.setValue("externalUserId", firstUserId, {
                      shouldDirty: true,
                    });
                  }}
                  value={selectedOrganizationId}
                >
                  {organizations.map((option) => (
                    <SelectItem
                      key={option.organizationId}
                      value={option.organizationId}
                      text={option.organizationName}
                    />
                  ))}
                </Select>

                <Select
                  labelText="Benutzer"
                  {...form.register("externalUserId", {
                    required: "Wählen Sie einen Benutzer aus.",
                  })}
                >
                  {availableUsers.map((option) => (
                    <SelectItem
                      key={option.userId}
                      value={option.userId}
                      text={option.userName}
                    />
                  ))}
                </Select>
              </>
            )}
          </div>
        </>
      ) : (
        <>
          <section
            className={styles.anaboxConnectionSummary}
            aria-label="ANABOX-smart-Verbindung"
          >
            <h3>Verbunden mit ANABOX smart</h3>
            <dl>
              <div>
                <dt>Organisation</dt>
                <dd>
                  {connectedOrganizationUrl ? (
                    <Anchor href={connectedOrganizationUrl} target="_blank" rel="noopener noreferrer">
                      {status.data.organizationName || status.data.organizationId}
                    </Anchor>
                  ) : "–"}
                </dd>
              </div>
              <div>
                <dt>Benutzer</dt>
                <dd>
                  {connectedUserUrl ? (
                    <Anchor href={connectedUserUrl} target="_blank" rel="noopener noreferrer">
                      {status.data.patientName || status.data.patientId}
                    </Anchor>
                  ) : status.data?.patientName || "–"}
                </dd>
              </div>
            </dl>
            {connectedUserUrl && (
              <Anchor href={connectedUserUrl} target="_blank" rel="noopener noreferrer">
                Benutzerkalender in ANABOX smart öffnen ↗
              </Anchor>
            )}
          </section>
          {connectError && (
            <Callout
              kind="error"
              title="Aktion fehlgeschlagen"
              subtitle={connectError}
            />
          )}
          {plan.isLoading || plan.isFetching ? (
            <InlineLoading description="Medikationsplan wird geladen …" />
          ) : plan.isError ? (
            <Callout
              kind="error"
              title="Medikationsplan konnte nicht geladen werden"
              subtitle={errorText(plan.error)}
            />
          ) : groupedEntries.length === 0 ? (
            <Callout
              kind="info"
              title="Kein Medikationsplan vorhanden"
              subtitle="Für diese ANABOX smart wurden keine geplanten Einnahmen gefunden."
            />
          ) : (
            <div className={styles.medicationGroups}>
              {groupedEntries.map(([category, entries]) => (
                <section className={styles.medicationGroup} key={category}>
                  <h3>{categoryNames[category] || category}</h3>
                  <div className={styles.medicationList}>
                    {entries.map((entry) => (
                      <Panel as="article" className={styles.medicationCard} key={entry.id}>
                        <div className={styles.medicationTime}>
                          {intakeTime(entry) || categoryNames[category] || "–"}
                        </div>
                        <div>
                          <h4>{entry.name}</h4>
                          {entry.manufacturer && <p>{entry.manufacturer}</p>}
                          {(entry.instruction || entry.reason) && (
                            <p>{entry.instruction || entry.reason}</p>
                          )}
                        </div>
                        <div className={styles.medicationAmount}>
                          {entry.amount} {entry.unit || "St."}
                          {entry.emptyStomach && <small>Nüchtern</small>}
                        </div>
                      </Panel>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </SettingsContentWrapper>
  );
}
