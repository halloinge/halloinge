import Programme from "./Programme";
import { weeklyOccurrence } from "./weeklyMeetings";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppIcon } from "ui/AppIcon";
import { IconCalendarWeek, IconPlus, IconTrash } from "@tabler/icons-react";
import {
  Actions,
  Avatar,
  Button,
  Callout,
  Checkbox,
  ComboBox,
  ConfirmAction,
  Disclosure,
  DisclosureTrigger,
  Empty,
  InlineLoading,
  LoadError,
  Modal,
  Panel,
  Select,
  SettingsConflict,
  Tag,
  TextArea,
  TextInput,
} from "ui";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import { appsApi } from "ducks/appsApi";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useLocation, useHistory } from "react-router-dom";
import styles from "../../styles.module.scss";
import { visitContacts, type VisitContact } from "./visitContacts";
import {
  calendarDateTimeInput,
  calendarIsoDateTime,
  calendarDraftStart,
  normalizeCalendarTimeZone,
} from "./calendarDateTime";
import {
  normalizePublicCalendarFeed,
  normalizePublicCalendarFilterKey,
  publicCalendarFeedStatus,
  publicCalendarRevisionConflict,
  PUBLIC_CALENDAR_FILTER_KEY_MAX_LENGTH,
  PUBLIC_CALENDAR_URL_MAX_LENGTH,
  type PublicCalendarFeedStatus,
} from "./publicCalendarFeed";

const MAX_CALENDAR_ENTRIES = 200;
const DEFAULT_CALENDAR_COLOR = "#57a5ff";

const REMINDER_OPTIONS = [
  { value: "", label: "Keine Erinnerung" },
  { value: "0", label: "Zum Termin" },
  { value: "5", label: "5 Minuten vorher" },
  { value: "10", label: "10 Minuten vorher" },
  { value: "15", label: "15 Minuten vorher" },
  { value: "30", label: "30 Minuten vorher" },
  { value: "60", label: "1 Stunde vorher" },
  { value: "120", label: "2 Stunden vorher" },
  { value: "1440", label: "1 Tag vorher" },
] as const;

type CalendarEntryDraft = {
  repeatWeeks?: string;
  id: string;
  title: string;
  meetingGuests: string[];
  visitContactId: string;
  startAt: string;
  endAt: string;
  location: string;
  notes: string;
  color: string;
  reminderMinutesBefore: string;
};

type CalendarSettingsProps = {
  patient: any;
  organization: string;
};

function newEntryId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (token) => {
    const random = Math.floor(Math.random() * 16);
    const value = token === "x" ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

function entryDraft(value: any, timeZone: string): CalendarEntryDraft | null {
  if (!value || typeof value !== "object") return null;
  const startAt = calendarDateTimeInput(value.startAt, timeZone);
  if (typeof value.id !== "string" || !startAt) return null;
  return {
    id: value.id,
    title: typeof value.title === "string" ? value.title : "",
    meetingGuests: Array.isArray(value.meetingGuests) ? value.meetingGuests : [],
    visitContactId: typeof value.visitContactId === "string" ? value.visitContactId : "",
    startAt,
    endAt: calendarDateTimeInput(value.endAt, timeZone),
    location: typeof value.location === "string" ? value.location : "",
    notes: typeof value.notes === "string" ? value.notes : "",
    color:
      typeof value.color === "string" && /^#[0-9a-f]{6}$/i.test(value.color)
        ? value.color
        : DEFAULT_CALENDAR_COLOR,
    reminderMinutesBefore:
      typeof value.reminderMinutesBefore === "number"
        ? String(value.reminderMinutesBefore)
        : "",
  };
}

function calendarSettingsContext(value: any, timeZone: string): string {
  const entries = Array.isArray(value?.calendar?.entries)
    ? value.calendar.entries
    : [];
  return `${timeZone}\n${JSON.stringify(entries)}`;
}

function entryDrafts(value: any, timeZone: string): CalendarEntryDraft[] {
  return Array.isArray(value?.calendar?.entries)
    ? value.calendar.entries
        .map((entry: unknown) => entryDraft(entry, timeZone))
        .filter(
          (entry: CalendarEntryDraft | null): entry is CalendarEntryDraft =>
            Boolean(entry),
        )
        .sort((left: CalendarEntryDraft, right: CalendarEntryDraft) =>
          left.startAt.localeCompare(right.startAt),
        )
    : [];
}

function isPublicCalendarConflict(error: unknown): boolean {
  return Boolean(
    error &&
    typeof error === "object" &&
    "status" in error &&
    (error as { status?: unknown }).status === 409,
  );
}

export default function CalendarSettings({
  patient,
  organization,
}: CalendarSettingsProps) {
  const { t } = useTranslation();
  const routeLocation = useLocation<{ compose?: boolean; day?: string }>();
  const history = useHistory();
  const compose = useRef(routeLocation.state?.compose === true);
  const titleToFocus = useRef<string>();
  const calendarForm = useForm<{ calendarDirty: boolean }>({
    defaultValues: { calendarDirty: false },
  });
  const settings = appsApi.useGetSingleAppsQuery(patient.id);
  const currentSettings = settings.currentData;
  const visitors = React.useMemo(
    () => visitContacts(currentSettings?.call?.contacts),
    [currentSettings?.call?.contacts],
  );
  const patientTimeZone = normalizeCalendarTimeZone(patient.timezone);
  const delivery = appsApi.useGetCalendarReceiptsQuery(
    { patientId: patient.id },
    { pollingInterval: 30000, refetchOnFocus: true },
  );
  const receiptDate = (iso: string) => new Intl.DateTimeFormat("de-DE", {
    dateStyle: "medium", timeStyle: "short", timeZone: patientTimeZone,
  }).format(new Date(iso));
  const publicFeedQuery = appsApi.useGetPublicCalendarFeedStatusQuery({
    patientId: patient.id,
  });
  // Never fall back to `data`: RTK Query may retain it from the previous
  // patient while the new patient-scoped request is loading.
  const publicFeed = React.useMemo(
    () => publicCalendarFeedStatus(publicFeedQuery.currentData),
    [publicFeedQuery.currentData],
  );
  const [updateApps, updateState] = appsApi.useUpdateSingleAppsMutation();
  const [connectPublicFeed, connectPublicFeedState] =
    appsApi.useConnectPublicCalendarFeedMutation();
  const [disconnectPublicFeed, disconnectPublicFeedState] =
    appsApi.useDisconnectPublicCalendarFeedMutation();
  const [refreshPublicFeed, refreshPublicFeedState] =
    appsApi.useRefreshPublicCalendarFeedMutation();
  const [pendingRemoval, setPendingRemoval] = useState<CalendarEntryDraft | null>(null);
  const [entries, setEntries] = useState<CalendarEntryDraft[]>([]);
  const [publicFeedUrl, setPublicFeedUrl] = useState("");
  const [publicFeedFilterKey, setPublicFeedFilterKey] = useState("");
  const [publicFeedFilterEnabled, setPublicFeedFilterEnabled] = useState(false);
  const [publicFeedError, setPublicFeedError] = useState("");
  const [publicFeedSaved, setPublicFeedSaved] = useState(false);
  const [publicFeedHasRemoteChanges, setPublicFeedHasRemoteChanges] =
    useState(false);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false);
  const [hasRemoteChanges, setHasRemoteChanges] = useState(false);
  const dirtyRef = useRef(false);
  const publicFeedDirtyRef = useRef(false);
  const loadedPublicFeedRevisionRef = useRef<string | null>(null);
  const loadedContextRef = useRef<string | null>(null);

  const { reset, setValue } = calendarForm;
  const loadCurrentSettings = useCallback(() => {
    if (!currentSettings) return;
    const nextContext = calendarSettingsContext(
      currentSettings,
      patientTimeZone,
    );
    if (dirtyRef.current) {
      if (loadedContextRef.current !== nextContext) {
        setHasRemoteChanges(true);
      }
      return;
    }

    const contextChanged = loadedContextRef.current !== nextContext;
    loadedContextRef.current = nextContext;
    setEntries(entryDrafts(currentSettings, patientTimeZone));
    reset({ calendarDirty: false });
    setHasRemoteChanges(false);
    if (contextChanged) setSaved(false);
    setSaveError("");
  }, [currentSettings, patientTimeZone, reset]);

  useEffect(() => {
    loadCurrentSettings();
  }, [loadCurrentSettings]);

  const applyPublicFeedStatus = useCallback(
    (status: PublicCalendarFeedStatus) => {
      loadedPublicFeedRevisionRef.current = status.revision;
      setPublicFeedFilterEnabled(Boolean(status.filterKey));
      setPublicFeedFilterKey(status.filterKey || "");
      setPublicFeedHasRemoteChanges(false);
    },
    [],
  );

  useEffect(() => {
    if (!publicFeed) return;
    if (publicFeedDirtyRef.current) {
      if (
        publicCalendarRevisionConflict(
          loadedPublicFeedRevisionRef.current,
          publicFeed,
          true,
        )
      ) {
        setPublicFeedHasRemoteChanges(true);
      }
      return;
    }
    applyPublicFeedStatus(publicFeed);
  }, [applyPublicFeedStatus, publicFeed]);

  const markDirty = useCallback(() => {
    dirtyRef.current = true;
    setValue("calendarDirty", true, { shouldDirty: true });
    setSaved(false);
    setSaveError("");
  }, [setValue]);

  const markPublicFeedDirty = () => {
    publicFeedDirtyRef.current = true;
    setPublicFeedSaved(false);
    setPublicFeedError("");
  };

  const updateEntry = (
    id: string,
    field: keyof CalendarEntryDraft,
    value: string,
  ) => {
    setEntries((current) =>
      current.map((entry) =>
        entry.id === id ? { ...entry, [field]: value } : entry,
      ),
    );
    markDirty();
  };

  const addEntry = useCallback(() => {
    // When launched from Today, the initial entries update can still be queued.
    const count = compose.current ? entryDrafts(currentSettings, patientTimeZone).length : entries.length;
    if (count >= MAX_CALENDAR_ENTRIES) {
      setSaveError(
        `Es können höchstens ${MAX_CALENDAR_ENTRIES} Termine gespeichert werden.`,
      );
      return;
    }
    const id = newEntryId();
    const startAt = calendarDraftStart(
      patientTimeZone,
      compose.current ? routeLocation.state?.day : undefined,
    );
    titleToFocus.current = id;
    setEntries((current) => [
      ...current,
      {
        id,
        title: "",
        meetingGuests: [],
        visitContactId: "",
        startAt,
        endAt: "",
        location: "",
        notes: "",
        color: DEFAULT_CALENDAR_COLOR,
        reminderMinutesBefore: "15",
      },
    ]);
    markDirty();
  }, [currentSettings, entries.length, markDirty, patientTimeZone, routeLocation.state?.day]);

  useEffect(() => {
    if (!compose.current || !currentSettings) return;
    history.replace({ ...routeLocation, state: undefined });
    addEntry();
    compose.current = false;
  }, [addEntry, currentSettings, history, routeLocation]);

  useEffect(() => {
    if (!titleToFocus.current) return;
    const field = document.getElementById("calendarsettings-field-4-" + titleToFocus.current);
    if (!field) return;
    titleToFocus.current = undefined;
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: "center" });
  }, [entries]);

  function repeatMeeting(entry: CalendarEntryDraft) {
    const weeks = Number(entry.repeatWeeks ?? 4);
    if (![4, 8, 12, 26, 52].includes(weeks)) return;
    const copies: CalendarEntryDraft[] = [];
    for (let week = 1; week < weeks; week++) {
      const startAt = weeklyOccurrence(entry.startAt, week, patientTimeZone);
      const endAt = entry.endAt ? weeklyOccurrence(entry.endAt, week, patientTimeZone) : "";
      if (!startAt || endAt === null) {
        setSaveError("Diese Uhrzeit gibt es wegen der Zeitumstellung nicht. Bitte wähle eine andere Zeit.");
        return;
      }
      if (!entries.some(other => other.startAt === startAt && other.title === entry.title)) {
        copies.push({ ...entry, startAt, endAt, id: newEntryId() });
      }
    }
    if (entries.length + copies.length > MAX_CALENDAR_ENTRIES) {
      setSaveError("Der Kalender ist dafür zu voll. Wähle einen kürzeren Zeitraum.");
      return;
    }
    if (!copies.length) {
      setSaveError("Diese Termine sind bereits eingetragen.");
      return;
    }
    setEntries(current => [...current, ...copies]);
    markDirty();
  }

  const save = async () => {
    setSaved(false);
    setSaveError("");

    if (hasRemoteChanges) {
      setSaveError(
        "Der Kalender wurde inzwischen an anderer Stelle geändert. Laden Sie zuerst den aktuellen Stand.",
      );
      return;
    }

    const normalized = [];
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index];
      const title = entry.title.trim();
      const startAt = calendarIsoDateTime(entry.startAt, patientTimeZone);
      const endAt = calendarIsoDateTime(entry.endAt, patientTimeZone);
      if (!title) {
        setSaveError(
          `Bitte geben Sie für Termin ${index + 1} einen Titel ein.`,
        );
        return;
      }
      if (!startAt) {
        setSaveError(
          `Bitte geben Sie für „${title}“ einen gültigen Beginn ein.`,
        );
        return;
      }
      if (entry.endAt && !endAt) {
        setSaveError(`Bitte geben Sie für „${title}“ ein gültiges Ende ein.`);
        return;
      }
      if (endAt && new Date(endAt).getTime() < new Date(startAt).getTime()) {
        setSaveError(
          `Das Ende von „${title}“ darf nicht vor dem Beginn liegen.`,
        );
        return;
      }

      normalized.push({
        id: entry.id,
        title,
        ...(entry.meetingGuests.length ? { meetingGuests: entry.meetingGuests } : {}),
        ...(entry.visitContactId ? { visitContactId: entry.visitContactId } : {}),
        startAt,
        ...(endAt ? { endAt } : {}),
        ...(entry.location.trim() ? { location: entry.location.trim() } : {}),
        ...(entry.notes.trim() ? { notes: entry.notes.trim() } : {}),
        color: entry.color,
        reminderMinutesBefore:
          entry.reminderMinutesBefore === ""
            ? null
            : Number(entry.reminderMinutesBefore),
      });
    }

    normalized.sort((left, right) => left.startAt.localeCompare(right.startAt));
    try {
      const savedSettings = await updateApps({
        id: patient.id,
        values: {
          organization,
          calendar: { entries: normalized },
        },
      }).unwrap();
      dirtyRef.current = false;
      const savedFallback = {
        calendar: { entries: normalized },
      };
      loadedContextRef.current = calendarSettingsContext(
        savedSettings || savedFallback,
        patientTimeZone,
      );
      setEntries(entryDrafts(savedSettings || savedFallback, patientTimeZone));
      reset({ calendarDirty: false });
      setHasRemoteChanges(false);
      setSaved(true);
    } catch {
      setSaveError("Der Kalender konnte nicht gespeichert werden.");
    }
  };

  const savePublicFeed = async () => {
    setPublicFeedError("");
    setPublicFeedSaved(false);

    if (publicFeedHasRemoteChanges) {
      setPublicFeedError(
        "Die Kalenderverbindung wurde inzwischen geändert. Laden Sie zuerst den aktuellen Stand.",
      );
      return;
    }
    if (!publicFeed) {
      setPublicFeedError(
        "Der aktuelle Verbindungsstatus fehlt. Laden Sie ihn vor dem Speichern erneut.",
      );
      return;
    }

    const url = publicFeedUrl.trim();
    if (!publicFeed.configured && !url) {
      setPublicFeedError(
        "Bitte geben Sie zum Einrichten einen öffentlichen ICS-Link ein.",
      );
      return;
    }

    const filterKey = normalizePublicCalendarFilterKey(publicFeedFilterKey);
    if (filterKey.error) {
      setPublicFeedError(filterKey.error);
      return;
    }
    if (publicFeedFilterEnabled && !filterKey.value) {
      setPublicFeedError(
        "Bitte geben Sie einen Filter-Key ein oder wählen Sie alle Feed-Termine.",
      );
      return;
    }

    let normalizedUrl: string | undefined;
    if (url) {
      const connection = normalizePublicCalendarFeed(
        url,
        publicFeedFilterEnabled ? filterKey.value || "" : "",
      );
      if (connection.error) {
        setPublicFeedError(connection.error);
        return;
      }
      normalizedUrl = connection.value?.url;
    }

    try {
      const response = await connectPublicFeed({
        patientId: patient.id,
        organization,
        ...(normalizedUrl ? { url: normalizedUrl } : {}),
        filterKey: publicFeedFilterEnabled ? filterKey.value : null,
        expectedRevision: publicFeed.revision,
      }).unwrap();
      const savedStatus = publicCalendarFeedStatus(response);
      if (!savedStatus) {
        throw new Error("Invalid public calendar status");
      }
      // The source URL is deliberately write-only. Never keep or reconstruct
      // it from the response or RTK Query cache after submission.
      setPublicFeedUrl("");
      loadedPublicFeedRevisionRef.current = savedStatus.revision;
      publicFeedDirtyRef.current = false;
      applyPublicFeedStatus(savedStatus);
      setPublicFeedSaved(true);
      await publicFeedQuery.refetch();
    } catch (error) {
      if (isPublicCalendarConflict(error)) {
        setPublicFeedHasRemoteChanges(true);
        setPublicFeedError(
          "Die Kalenderverbindung wurde inzwischen an anderer Stelle geändert. Ihr Entwurf bleibt erhalten.",
        );
      } else {
        setPublicFeedError(
          "Der öffentliche Kalender konnte nicht verbunden oder aktualisiert werden.",
        );
      }
    } finally {
      // Remove the write-only URL from RTK Query's mutation state as soon as
      // the request has completed.
      connectPublicFeedState.reset();
    }
  };

  const removePublicFeed = async () => {
    if (!publicFeed?.revision || publicFeedHasRemoteChanges) {
      setPublicFeedError(
        "Laden Sie vor dem Trennen den aktuellen Stand der Kalenderverbindung.",
      );
      return;
    }
    setPublicFeedError("");
    setPublicFeedSaved(false);
    try {
      await disconnectPublicFeed({
        patientId: patient.id,
        expectedRevision: publicFeed.revision,
      }).unwrap();
      setPublicFeedUrl("");
      setPublicFeedFilterKey("");
      setPublicFeedFilterEnabled(false);
      publicFeedDirtyRef.current = false;
      loadedPublicFeedRevisionRef.current = null;
      setPublicFeedHasRemoteChanges(false);
      await publicFeedQuery.refetch();
    } catch (error) {
      if (isPublicCalendarConflict(error)) {
        setPublicFeedHasRemoteChanges(true);
        setPublicFeedError(
          "Die Kalenderverbindung wurde inzwischen an anderer Stelle geändert.",
        );
      } else {
        setPublicFeedError(
          "Die Verbindung zum öffentlichen Kalender konnte nicht getrennt werden.",
        );
      }
    }
  };

  const refreshPublicCalendar = async () => {
    setPublicFeedError("");
    setPublicFeedSaved(false);
    try {
      await refreshPublicFeed({
        patientId: patient.id,
        organization,
      }).unwrap();
      await publicFeedQuery.refetch();
    } catch {
      setPublicFeedError(
        "Der öffentliche Kalender konnte nicht aktualisiert werden.",
      );
    }
  };

  const loadCurrentPublicFeed = async () => {
    setPublicFeedUrl("");
    setPublicFeedSaved(false);
    setPublicFeedError("");
    publicFeedDirtyRef.current = false;
    if (publicFeed) applyPublicFeedStatus(publicFeed);

    const result = await publicFeedQuery.refetch();
    const refreshedStatus = publicCalendarFeedStatus(result.data);
    if (refreshedStatus) {
      applyPublicFeedStatus(refreshedStatus);
    } else {
      setPublicFeedError(
        "Der aktuelle Stand der Kalenderverbindung konnte nicht geladen werden.",
      );
    }
  };

  const publicFeedBusy =
    connectPublicFeedState.isLoading ||
    disconnectPublicFeedState.isLoading ||
    refreshPublicFeedState.isLoading;
  const publicFeedStatusLabel =
    publicFeed?.status === "ok"
      ? "Aktuell"
      : publicFeed?.status === "stale"
        ? "Veraltet"
        : publicFeed?.status === "error"
          ? "Fehler"
          : "Nicht verbunden";
  const publicFeedLastSync = publicFeed?.lastSyncedAt
    ? new Intl.DateTimeFormat("de-DE", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: patientTimeZone,
      }).format(new Date(publicFeed.lastSyncedAt))
    : "Noch nicht synchronisiert";

  return (
    <SettingsContentWrapper
      allowScroll
      disabled={hasRemoteChanges}
      form={calendarForm}
      handleSubmit={calendarForm.handleSubmit}
      hideDelete
      hideSubmitButton={
        settings.isLoading || (!currentSettings && settings.isError)
      }
      isDirtyAlt={calendarForm.formState.isDirty || dirtyRef.current}
      loadingCrud={updateState.isLoading}
      mobileSubmitButtonTitle="Speichern"
      onSubmit={save}
      overviewUrl={`/${organization}/apps${routeLocation.search}`}
      sidebarBackButtonTitle="Apps"
      submitButtonTitle="Kalender speichern"
      title="Kalender"
    >
      {pendingRemoval && (
        <Modal
          open
          danger
          modalHeading="Termin entfernen?"
          primaryButtonText="Entfernen"
          secondaryButtonText="Abbrechen"
          onRequestClose={() => setPendingRemoval(null)}
          onRequestSubmit={() => {
            setEntries(current => current.filter(entry => entry.id !== pendingRemoval.id));
            setPendingRemoval(null);
            markDirty();
          }}
        >
          <p>„{pendingRemoval.title || "Unbenannter Termin"}“ wird beim Speichern aus dem Kalender entfernt.</p>
        </Modal>
      )}
      {settings.isLoading ? (
        <InlineLoading description={t("Loading apps...")} />
      ) : settings.isError && !currentSettings ? (
        <LoadError title="Kalender konnte nicht geladen werden" onReload={() => void settings.refetch()}>
          Bitte prüfen Sie die Verbindung und versuchen Sie es erneut.
        </LoadError>
      ) : (
        <>
          <p role="status">
            {delivery.isError
              ? "Der Empfang am Gerät lässt sich gerade nicht prüfen."
              : delivery.currentData?.lastReceivedAt
                ? "Kalender zuletzt am Gerät empfangen am " + receiptDate(delivery.currentData.lastReceivedAt)
                : delivery.isLoading ? "Gerätestatus wird geladen …" : "Noch keine Rückmeldung vom Gerät."}
          </p>
          <Programme key={patient.id} patientId={patient.id} timeZone={patientTimeZone} />
          <Panel className={styles.publicCalendarFeed}>
            <div>
              <h3>Öffentlichen Kalender anbinden</h3>
              <p>
                Binden Sie einen öffentlich erreichbaren ICS-Kalender an. Die
                Adresse wird nach dem Speichern aus Sicherheitsgründen nicht
                mehr angezeigt.
              </p>
            </div>
            {publicFeedQuery.isLoading && !publicFeed ? (
              <InlineLoading description="Kalenderverbindung wird geladen …" />
            ) : (publicFeedQuery.isError || publicFeedQuery.currentData) &&
              !publicFeed ? (
              <LoadError onReload={() => void publicFeedQuery.refetch()}>
                Der Verbindungsstatus konnte nicht geladen werden.
              </LoadError>
            ) : publicFeed ? (
              <div className={styles.publicCalendarFeedStatus} role="status">
                <div>
                  <Tag type={{ disabled: "gray", ok: "success", stale: "warning", error: "error" }[publicFeed.status]}>
                    {publicFeedStatusLabel}
                  </Tag>
                  <strong>
                    {publicFeed.configured
                      ? publicFeed.host || "Kalenderquelle verbunden"
                      : "Keine Kalenderquelle verbunden"}
                  </strong>
                </div>
                {publicFeed.configured ? (
                  <dl>
                    <div>
                      <dt>Importierte Termine</dt>
                      <dd>{publicFeed.eventCount}</dd>
                    </div>
                    <div>
                      <dt>Letzter Abruf</dt>
                      <dd>{publicFeedLastSync}</dd>
                    </div>
                  </dl>
                ) : null}
                {publicFeed.errorCode ? (
                  <Callout
                    kind="error"
                    role="alert"
                    title={
                      <>
                        {" "}
                        {publicFeed.errorCode === "INVALID_FEED"
                          ? "Die Quelle enthält keinen gültigen ICS-Kalender."
                          : "Die Kalenderquelle ist derzeit nicht erreichbar."}{" "}
                      </>
                    }
                  />
                ) : null}
              </div>
            ) : null}
            <div className={styles.publicCalendarFeedFields}>
              <TextInput
                type="url"
                inputMode="url"
                value={publicFeedUrl}
                maxLength={PUBLIC_CALENDAR_URL_MAX_LENGTH}
                placeholder="https://kalender.example.org/termine.ics"
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => {
                  setPublicFeedUrl(event.currentTarget.value);
                  markPublicFeedDirty();
                }}
                id={`calendarsettings-field-1`}
                labelText={
                  publicFeed?.configured
                    ? "Neuer ICS-Link (nur zum Ersetzen)"
                    : "Öffentlicher ICS-Link"
                }
                helperText={
                  publicFeed?.configured
                    ? "Leer lassen, um die gespeicherte Quelle beizubehalten."
                    : "Nur HTTPS-Adressen mit einem öffentlichen Hostnamen sind zulässig."
                }
              />
              <div className={styles.publicCalendarFilterFields}>
                <Checkbox
                  checked={publicFeedFilterEnabled}
                  onChange={(event) => {
                    setPublicFeedFilterEnabled(event.currentTarget.checked);
                    markPublicFeedDirty();
                  }}
                  id={`calendarsettings-field-2`}
                  wrapperClassName={styles.publicCalendarFilterToggle}
                  labelText="Nur Termine mit Filter-Key anzeigen"
                />
                {publicFeedFilterEnabled ? (
                  <TextInput
                    type="text"
                    value={publicFeedFilterKey}
                    maxLength={PUBLIC_CALENDAR_FILTER_KEY_MAX_LENGTH}
                    placeholder="z. B. patient-erika"
                    autoComplete="off"
                    spellCheck={false}
                    aria-describedby="public-calendar-filter-help"
                    onChange={(event) => {
                      setPublicFeedFilterKey(event.currentTarget.value);
                      markPublicFeedDirty();
                    }}
                    id={`calendarsettings-field-3`}
                    labelText="Filter-Key"
                  />
                ) : (
                  <p>
                    Alle Termine des öffentlichen Kalenders werden angezeigt.
                  </p>
                )}
              </div>
            </div>
            <p
              id="public-calendar-filter-help"
              className={styles.publicCalendarFeedHint}
            >
              Ist ein Filter-Key gesetzt, werden nur Termine angezeigt, bei
              denen ein <code>CATEGORIES</code>-Wert oder der Wert von
              <code>X-AVATARMEDIKI-KEY</code> exakt diesem Key entspricht. Ohne
              Key werden alle Termine des Feeds angezeigt. So kann derselbe
              Kalender für mehrere Patient:innen verwendet werden. Der Key ist
              nur ein Auswahlmerkmal und kein Passwort. Erinnerungen aus dem
              ICS-Feed werden nicht übernommen.
            </p>
            {publicFeedHasRemoteChanges ? (
              <SettingsConflict title="Die Kalenderverbindung wurde zwischenzeitlich geändert" onReload={() => void loadCurrentPublicFeed()}>
                Ihr Entwurf bleibt erhalten. Laden Sie den aktuellen Stand, bevor Sie speichern oder die Verbindung trennen.
              </SettingsConflict>
            ) : null}
            {publicFeedError ? (
              <Callout
                kind="error"
                role="alert"
                title={<> {publicFeedError} </>}
              />
            ) : null}
            <Actions>
              <Button
                type="button"
                onClick={() => void savePublicFeed()}
                disabled={publicFeedBusy || publicFeedHasRemoteChanges}
              >
                {connectPublicFeedState.isLoading
                  ? "Speichern …"
                  : publicFeed?.configured
                    ? publicFeedUrl.trim()
                      ? "Verbindung ersetzen"
                      : "Filter speichern"
                    : "Kalender verbinden"}
              </Button>
              {publicFeed?.configured ? (
                <>
                  <Button
                    type="button"
                    onClick={() => void refreshPublicCalendar()}
                    disabled={publicFeedBusy}
                  >
                    {refreshPublicFeedState.isLoading
                      ? "Aktualisieren …"
                      : "Jetzt aktualisieren"}
                  </Button>
                  <ConfirmAction onConfirm={() => void removePublicFeed()}
                    disabled={publicFeedBusy || publicFeedHasRemoteChanges}
                  heading="Soll die Verbindung zum öffentlichen Kalender wirklich getrennt werden?" confirmLabel="Trennen">
                    {disconnectPublicFeedState.isLoading
                      ? "Trennen …"
                      : "Verbindung trennen"}
                  </ConfirmAction>
                </>
              ) : null}
              {publicFeedSaved ? (
                <Callout kind="success">
                  Kalenderverbindung gespeichert.
                </Callout>
              ) : null}
            </Actions>
          </Panel>

          <Actions className={styles.calendarSettingsToolbar}>
            <div>
              <h3>Termine</h3>
              <p>
                {entries.length} von {MAX_CALENDAR_ENTRIES} Terminen
              </p>
            </div>
            <Button
              type="button"
              onClick={addEntry}
              disabled={entries.length >= MAX_CALENDAR_ENTRIES}
              icon={<AppIcon icon={IconPlus} />}
            >
              Termin hinzufügen
            </Button>
          </Actions>

          {entries.length ? (
            <div className={styles.calendarSettingsList}>
              {entries.map((entry, index) => (
                <Panel as="article" key={entry.id} className={styles.calendarSettingsCard}>
                  <header>
                    <strong>Termin {index + 1}</strong>
                    {delivery.currentData?.receipts?.filter((item: {
                      id: string; startAt: string; reminderMinutesBefore: number;
                    }) => item.id === entry.id && item.startAt === calendarIsoDateTime(entry.startAt, patientTimeZone)
                      && String(item.reminderMinutesBefore) === entry.reminderMinutesBefore)
                      .slice(0, 1).map((item: { acknowledgedAt: string }) => (
                        <Tag key={entry.id} type="success">Erinnerung bestätigt am {receiptDate(item.acknowledgedAt)}</Tag>
                      ))}
                    <Button
                      small
                      kind="danger"
                      type="button"
                      onClick={() => setPendingRemoval(entry)}
                      aria-label={`Termin ${
                        entry.title || index + 1
                      } entfernen`}
                    >
                      <AppIcon icon={IconTrash} />
                    </Button>
                  </header>

                  <div className={styles.calendarSettingsGrid}>
                    <TextInput
                      type="text"
                      value={entry.title}
                      maxLength={160}
                      required
                      onChange={(event) =>
                        updateEntry(
                          entry.id,
                          "title",
                          event.currentTarget.value,
                        )
                      }
                      id={`calendarsettings-field-4-${entry.id}`}
                      className={styles.calendarTitleField}
                      labelText="Titel"
                    />
                    <div className={styles.calendarTitleField}>
                      <label htmlFor={`visit-contact-${entry.id}`}>Besuch mit Kontaktfoto (optional)</label>
                      <ComboBox<VisitContact>
                        inputId={`visit-contact-${entry.id}`}
                        isClearable
                        people
                        options={visitors}
                        value={visitors.find(({ value }) => value === entry.visitContactId) ??
                          (entry.visitContactId ? { value: entry.visitContactId, label: "Kontakt entfernt" } : null)}
                        placeholder="Kein Besuch ausgewählt"
                        noOptionsMessage={() => visitors.length
                          ? "Kein passender Kontakt"
                          : "Lege zuerst unter Anrufe einen Kontakt an."}
                        formatOptionLabel={(option) => (
                          <span className={styles.patientOption}>
                            <Avatar kind="medium" image={option.image} />
                            {option.label}
                          </span>
                        )}
                        onChange={(option) => updateEntry(entry.id, "visitContactId", option?.value ?? "")}
                      />
                    </div>
                    <Disclosure className={styles.calendarTitleField}>
                      <DisclosureTrigger>Videorunde {entry.meetingGuests.length ? "· " + entry.meetingGuests.length + " Gäste" : "(optional)"}</DisclosureTrigger>
                      <p>Wähle bis zu sieben freigegebene Videokontakte. Der erste Gast nimmt den Anruf an, dann klingelt es bei den anderen.</p>
                      {visitors.filter(v => /^[a-f0-9]{24}$/i.test(v.value)).map(v => {
                        const checked = entry.meetingGuests.includes(v.value);
                        return <Checkbox key={v.value} id={entry.id + v.value}
                          labelText={v.label + (entry.meetingGuests[0] === v.value ? " · zuerst anrufen" : "")}
                          checked={checked} disabled={!checked && entry.meetingGuests.length >= 7}
                          onChange={() => {
                            const meetingGuests = checked ? entry.meetingGuests.filter(id => id !== v.value)
                              : [...entry.meetingGuests, v.value];
                            setEntries(current => current.map(item => item.id !== entry.id ? item :
                              { ...item, meetingGuests, reminderMinutesBefore: meetingGuests.length && !item.meetingGuests.length
                                ? "5" : item.reminderMinutesBefore }));
                            markDirty();
                          }} />;
                      })}
                      {!visitors.length && <p>Füge zuerst unter Anrufe einen Videokontakt hinzu.</p>}
                      {!!entry.meetingGuests.length && <>
                        <Select labelText="Wöchentlich mit diesen Gästen" id={"weekly-" + entry.id}
                          value={entry.repeatWeeks ?? "4"}
                          onChange={event => {
                            const repeatWeeks = event.currentTarget.value;
                            setEntries(current => current.map(item => item.id === entry.id ? { ...item, repeatWeeks } : item));
                          }}>
                          {[4, 8, 12, 26, 52].map(weeks => <option key={weeks} value={weeks}>{weeks} Wochen ab diesem Termin</option>)}
                        </Select>
                        <Button type="button" disabled={!entry.title.trim() || !entry.startAt}
                          onClick={() => repeatMeeting(entry)}>Wöchentliche Termine anlegen</Button>
                        <p>Jeder Termin lässt sich einzeln bearbeiten oder am Gerät absagen. Zum Übernehmen den Kalender speichern.</p>
                      </>}
                    </Disclosure>
                    <TextInput
                      type="datetime-local"
                      value={entry.startAt}
                      required
                      onChange={(event) =>
                        updateEntry(
                          entry.id,
                          "startAt",
                          event.currentTarget.value,
                        )
                      }
                      id={`calendarsettings-field-5-${entry.id}`}
                      labelText="Beginn"
                    />
                    <TextInput
                      type="datetime-local"
                      value={entry.endAt}
                      min={entry.startAt || undefined}
                      onChange={(event) =>
                        updateEntry(
                          entry.id,
                          "endAt",
                          event.currentTarget.value,
                        )
                      }
                      id={`calendarsettings-field-6-${entry.id}`}
                      labelText="Ende (optional)"
                    />
                    <Select
                      value={entry.reminderMinutesBefore}
                      onChange={(event) =>
                        updateEntry(
                          entry.id,
                          "reminderMinutesBefore",
                          event.currentTarget.value,
                        )
                      }
                      id={`calendarsettings-field-7-${entry.id}`}
                      labelText="Erinnerung"
                    >
                      {REMINDER_OPTIONS.map((option) => (
                        <option
                          key={option.value || "none"}
                          value={option.value}
                        >
                          {option.label}
                        </option>
                      ))}
                    </Select>
                    <TextInput
                      type="text"
                      value={entry.location}
                      maxLength={240}
                      onChange={(event) =>
                        updateEntry(
                          entry.id,
                          "location",
                          event.currentTarget.value,
                        )
                      }
                      id={`calendarsettings-field-8-${entry.id}`}
                      labelText="Ort (optional)"
                    />
                    <TextInput
                      id={`calendar-color-${entry.id}`}
                      labelText="Farbe"
                      type="color"
                      value={entry.color}
                      onChange={(event) =>
                        updateEntry(
                          entry.id,
                          "color",
                          event.currentTarget.value,
                        )
                      }
                    />
                    <TextArea
                      value={entry.notes}
                      maxLength={1000}
                      rows={3}
                      onChange={(event) =>
                        updateEntry(
                          entry.id,
                          "notes",
                          event.currentTarget.value,
                        )
                      }
                      id={`calendarsettings-field-9-${entry.id}`}
                      className={styles.calendarNotesField}
                      labelText="Notiz (optional)"
                    />
                  </div>
                </Panel>
              ))}
            </div>
          ) : (
            <Empty title="Noch keine Termine" icon={<AppIcon icon={IconCalendarWeek} />}>
              Fügen Sie den ersten persönlichen Termin hinzu.
            </Empty>
          )}

          {saveError ? (
            <Callout
              kind="error"
              role="alert"
              title={<> {saveError} </>}
            />
          ) : null}
          {saved ? (
            <Callout
              kind="success"
              role="status"
              title={
                <>
                  {" "}
                  Kalender gespeichert. Das Gerät erhält die Änderung
                  automatisch.
                </>
              }
            />
          ) : null}
          {hasRemoteChanges ? (
            <SettingsConflict title="Der Kalender wurde zwischenzeitlich geändert" onReload={() => {
                  dirtyRef.current = false;
                  loadCurrentSettings();
                }}>
                Ihr Entwurf bleibt erhalten. Laden Sie den aktuellen Stand, bevor Sie weiter bearbeiten oder speichern.
              </SettingsConflict>
          ) : null}
        </>
      )}
    </SettingsContentWrapper>
  );
}
