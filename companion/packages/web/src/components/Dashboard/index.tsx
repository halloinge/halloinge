import HelmetTitle from "components/HelmetMeta/HelmetTitle";
import CallbackRequest from "./CallbackRequest";
import FamilyMailboxPreview from "./FamilyMailboxPreview";
import React, { useMemo, useState } from "react";
import { AppIcon } from "ui/AppIcon";
import {
  IconCalendarWeek,
  IconChevronDown,
  IconChevronRight,
  IconClipboardCheck,
  IconMapPin,
  IconMessage,
  IconPills,
  IconSunHigh,
  IconVideo,
} from "@tabler/icons-react";
import {
  Actions,
  Button,
  Callout,
  Empty,
  Hint,
  InlineLoading,
  LoadError,
  NativeSelect,
  Panel,
} from "ui";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import { useHistory, useLocation, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import Avatar from "components/Avatar";
import { useBatteryStatus } from "components/Battery";
import ButtonRouter from "components/ButtonRouter";
import { useVideoCall } from "components/VideoCall";
import { UserNameNew } from "components/UserName";
import { agendaDays, entriesOnDay, meetingReminderDue } from "./agenda";
import { normalizeCalendarTimeZone } from "components/SettingsApps/components/CalendarSettings/calendarDateTime";
import { remoteDeviceDiagnostics } from "components/SettingsApps/components/DeviceDiagnostics/deviceDiagnostics";
import { appsApi } from "ducks/appsApi";
import { devicesApi } from "ducks/devices";
import type { LiveDeviceState } from "ducks/deviceLive";
import { useUsersRequest } from "helpers/useUsers";
import styles from "./styles.module.scss";

type CalendarEntry = {
  meetingCancelled?: boolean;
  id: string;
  title: string;
  startAt: string;
  endAt?: string;
  location?: string;
  color?: string;
  reminderMinutesBefore?: number | null;
  allDay?: boolean;
};

function relativeTime(value: Date, locale: string): string {
  const seconds = Math.round((value.getTime() - Date.now()) / 1000);
  const ranges: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ["year", 31_536_000],
    ["month", 2_592_000],
    ["week", 604_800],
    ["day", 86_400],
    ["hour", 3_600],
    ["minute", 60],
  ];
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });

  for (const [unit, size] of ranges) {
    if (Math.abs(seconds) >= size) {
      return formatter.format(Math.round(seconds / size), unit);
    }
  }

  return formatter.format(0, "minute");
}

function displayName(user: any): string {
  return (
    `${user?.meta?.firstName || ""} ${user?.meta?.lastName || ""}`.trim() ||
    user?.name ||
    user?.email ||
    ""
  );
}

export default function Dashboard() {
  const { organization } = useParams<{ organization: string }>();
  const history = useHistory();
  const location = useLocation();
  const { i18n, t } = useTranslation();
  const users = useUsersRequest();
  const peopleLoading = users.isFetching && !users.currentData;
  const [offset, setOffset] = useState(0);
  const patients = useMemo(
    () =>
      (users.currentData || []).filter(
        (user: any) => user.category === "patient"
      ),
    [users.currentData]
  );
  const requestedPatient =
    new URLSearchParams(location.search).get("patient")?.trim() || null;
  const patient = requestedPatient
    ? patients.find(({ id }) => id === requestedPatient)
    : patients[0];

  const {
    currentData: patientDevices = [],
    isFetching: devicesLoading,
    isError: devicesError,
  } = devicesApi.useSearchDevicesQuery(
    { patient: patient?.id },
    { skip: !patient?.id }
  );
  const avatarMediKi = patientDevices.find(
    (device: any) => device?.kind === "avatarmediki"
  );
  const deviceId = avatarMediKi?.id as string | undefined;
  const deviceIdentity = avatarMediKi?.id || avatarMediKi?.deviceId;
  const deviceDetails = devicesApi.useGetSingleDevicesQuery(deviceId, {
    skip: !deviceId,
    pollingInterval: 60_000,
    refetchOnFocus: true,
    refetchOnReconnect: true,
  });
  const lastSeen = devicesApi.useGetDeviceLastSeenQuery(deviceId, {
    skip: !deviceId,
    pollingInterval: 60_000,
    refetchOnFocus: true,
    refetchOnReconnect: true,
  });
  const liveDevice = useSelector((state: any) =>
    deviceId
      ? (state.deviceLive?.[deviceId] as LiveDeviceState | undefined)
      : undefined
  );
  const liveDiagnostics = remoteDeviceDiagnostics(liveDevice?.state);
  const {
    callState,
    participants,
    isSignalingReady,
    startCall,
    inviteParticipant,
  } = useVideoCall();
  const deviceOnline = liveDevice?.online === true;
  const deviceStatusKnown = Boolean(liveDevice) && isSignalingReady;
  const callInProgress = !["idle", "ended", "error"].includes(callState.phase);
  const deviceCallId = deviceIdentity
    ? `device.${String(deviceIdentity).toLowerCase()}`
    : "";
  const canInviteDevice =
    callState.phase === "active" &&
    !participants.some(({ id }) => id === deviceCallId);
  const canStartCall = Boolean(
    deviceIdentity &&
      deviceOnline &&
      isSignalingReady &&
      (!callInProgress || canInviteDevice)
  );

  const batteryValue = deviceDetails.currentData?.deviceStatus?.batLevel;
  const rawBatteryLevel =
    batteryValue == null ? Number.NaN : Number(batteryValue);
  const batteryDataAvailable = Number.isFinite(rawBatteryLevel);
  const lastReachableAt = deviceDetails.currentData?.deviceStatus
    ?.lastReachableAgo
    ? new Date(deviceDetails.currentData.deviceStatus.lastReachableAgo)
    : null;
  const lastReachableDays =
    lastReachableAt && !Number.isNaN(lastReachableAt.getTime())
      ? Math.floor((Date.now() - lastReachableAt.getTime()) / 86_400_000)
      : Number.NaN;
  const batteryStatus = useBatteryStatus({
    currentDeviceClass: avatarMediKi?.kind,
    level: batteryDataAvailable ? rawBatteryLevel : undefined,
    lastSeen: lastReachableDays,
  });
  const batteryPercentage =
    liveDiagnostics.battery.percent ??
    (batteryDataAvailable
      ? Math.max(0, Math.round(batteryStatus.levelScaled))
      : null);
  const lowBattery = batteryPercentage !== null && batteryPercentage < 30;

  const lastSeenAtValue =
    lastSeen.currentData?.lastSeenAt ||
    deviceDetails.currentData?.deviceStatus?.lastReachableAgo ||
    undefined;
  const lastSeenAt = lastSeenAtValue ? new Date(lastSeenAtValue) : null;
  const hasLastSeenAt = Boolean(
    lastSeenAt && !Number.isNaN(lastSeenAt.getTime())
  );

  const appointments = appsApi.useGetCalendarQuery(
    { patientId: patient?.id },
    { skip: !patient?.id, pollingInterval: 30000, refetchOnReconnect: true, refetchOnFocus: true }
  );
  const timeZone = normalizeCalendarTimeZone(patient?.timezone);
  const days = agendaDays(new Date(), timeZone, i18n.language);
  const selected = days[offset];
  const calendarEntries = useMemo(
    () =>
      ((appointments.currentData?.entries || []) as CalendarEntry[])
        .filter((entry) => Number.isFinite(Date.parse(entry.startAt)))
        .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt)),
    [appointments.currentData]
  );
  const invitations: string[] = appointments.isError ? [] : appointments.currentData?.invitationIds ?? [];
  const now = Date.now();
  const starting = calendarEntries.filter(entry => meetingReminderDue(entry, invitations, now));
  const selectedEntries = entriesOnDay(calendarEntries, selected.key, timeZone);
  const nextAppointment =
    offset === 0 && !selectedEntries.length
      ? calendarEntries.find((entry) => Date.parse(entry.startAt) > Date.now())
      : undefined;
  const visibleAppointments = nextAppointment
    ? [nextAppointment]
    : selectedEntries.slice(0, 4);
  const dateLabel = new Intl.DateTimeFormat(i18n.language, {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());
  const timeFormatter = new Intl.DateTimeFormat(i18n.language, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  });
  const photoDateFormatter = new Intl.DateTimeFormat(i18n.language, {
    timeZone,
    day: "numeric",
    month: "short",
  });

  const attentionMessages: string[] = [];
  if (!devicesLoading && !devicesError && patient && !avatarMediKi) {
    attentionMessages.push(t("No Hallo Inge device is assigned to this patient."));
  } else if (avatarMediKi) {
    if (deviceStatusKnown && !deviceOnline) {
      attentionMessages.push(t("Hallo Inge is currently offline."));
    }
    if (lowBattery) {
      attentionMessages.push(
        t("Battery is low at {{count}}%.", { count: batteryPercentage })
      );
    }
  }
  const needsAttention = attentionMessages.length > 0;

  const selectPatient = (id: string) => {
    setOffset(0);
    const search = new URLSearchParams(location.search);
    search.set("patient", id);
    history.replace({ pathname: location.pathname, search: search.toString() });
  };

  const deviceStatusLabel = devicesLoading
    ? t("Checking device...")
    : devicesError
    ? t("Device status unavailable")
    : !avatarMediKi
    ? t("Not assigned")
    : !deviceStatusKnown
    ? t("Checking device...")
    : deviceOnline
    ? t("Device online")
    : t("Device offline");
  const appPath = (app: string) =>
    "/" +
    organization +
    "/apps/" +
    app +
    "?patient=" +
    encodeURIComponent(patient?.id);
  const compose = (app: "photos" | "calendar") => ({
    pathname: "/" + organization + "/apps/" + app,
    search: "?patient=" + encodeURIComponent(patient.id),
    state: {
      compose: true,
      day: app === "calendar" && offset > 0 ? selected.key : undefined,
    },
  });
  const calendarPath = appPath("calendar");
  const photosPath = appPath("photos");
  const devicePath =
    "/" + organization + "/devices" + (deviceId ? "/" + deviceId : "");
  const careLinks = [
    { id: "medication-plan", icon: IconPills, title: t("Medication plan") },
    {
      id: "medication-intake",
      icon: IconClipboardCheck,
      title: t("Intake detection"),
    },
    { id: "daily-routines", icon: IconSunHigh, title: t("Daily routines") },
  ];

  return (
    <main className={styles.dashboard}>
      <HelmetTitle>Today</HelmetTitle>
      <div className={styles.content}>
        <header className={styles.heading}>
          <h1>{t("Today")}</h1>
          {patient && <p>{dateLabel}</p>}
        </header>
        {peopleLoading ? (
          <InlineLoading description={t("Loading patients...")} />
        ) : users.isError ? (
          <LoadError title={t("Failed to load people.")} onReload={() => users.refetch()} retryLabel={t("Retry")} />
        ) : !patient ? (
          <Empty
            title={t(
              requestedPatient ? "Patient not found" : "No patient found"
            )}
            button={
              <ButtonRouter
                isLink
                to={
                  requestedPatient
                    ? "/" + organization + "/dashboard"
                    : "/" + organization + "/users/new"
                }
              >
                {t(requestedPatient ? "Back to overview" : "Add patient")}
              </ButtonRouter>
            }
          >
            {!requestedPatient && t("Create a patient to see their day.")}
          </Empty>
        ) : (
          <>
            <Panel as="section" className={styles.summary} aria-label={t("Patient")}>
              <div className={styles.patient}>
                <Avatar kind="large" user={patient} />
                <div className={styles.identity}>
                  <div className={styles.name}>
                    <h2>
                      <UserNameNew user={patient} />
                    </h2>
                    {patients.length > 1 && (
                      <>
                        <AppIcon icon={IconChevronDown} />
                        <NativeSelect
                          id="dashboard-patient"
                          aria-label={t("Select patient")}
                          value={patient.id}
                          onChange={(event) =>
                            selectPatient(event.target.value)
                          }
                        >
                          {patients.map((person) => (
                            <option key={person.id} value={person.id}>
                              {displayName(person) || t("Unnamed user")}
                            </option>
                          ))}
                        </NativeSelect>
                      </>
                    )}
                  </div>
                  <Link
                    className={styles.deviceStatus}
                    to={devicePath}
                    data-online={deviceStatusKnown && deviceOnline}
                  >
                    <span />
                    {deviceStatusLabel}
                  </Link>
                </div>
              </div>

              <Actions className={styles.quickActions}
                role="group"
                aria-label={t("Quick actions")}>
                <Button
                  disabled={!canStartCall}
                  aria-describedby={
                    !canStartCall ? "dashboard-call-status" : undefined
                  }
                  onClick={() => {
                    if (!canStartCall || !deviceIdentity) return;
                    const contact = {
                      id: deviceCallId,
                      name: displayName(patient),
                    };
                    if (callState.phase === "active")
                      inviteParticipant(contact);
                    else void startCall(contact);
                  }}
                >
                  <AppIcon icon={IconVideo} />
                  {canInviteDevice
                    ? t("Add to call")
                    : callInProgress
                    ? t("Call in progress")
                    : t("Call")}
                </Button>
                <ButtonRouter
                  isLink
                  kind="secondary"
                  to={compose("photos")}
                  aria-label={t("Send a message")}
                >
                  <AppIcon icon={IconMessage} />
                  {t("Message")}
                </ButtonRouter>
                <ButtonRouter
                  isLink
                  kind="secondary"
                  to={compose("calendar")}
                  aria-label={t("Add appointment")}
                >
                  <AppIcon icon={IconCalendarWeek} />
                  {t("Appointment")}
                </ButtonRouter>
              </Actions>
              {!canStartCall && (
                <Hint id="dashboard-call-status">
                  {callInProgress
                    ? t("Call in progress")
                    : !deviceOnline
                    ? t("Available when the device is online")
                    : t("Call service is connecting...")}
                </Hint>
              )}
            </Panel>

            {starting.map(meeting => <div role="status" key={meeting.id}>
              <Callout kind="info" title={"Videorunde · " + meeting.title}>
                {displayName(patient)} lädt dich um {timeFormatter.format(new Date(meeting.startAt))} ein.
                Bleib erreichbar, bis das Tablet anruft.
              </Callout>
            </div>)}

            <CallbackRequest key={patient.id} patientId={patient.id} name={displayName(patient)} />

            {needsAttention && (
              <Callout kind="warning" title={t("Device needs attention")}
                actions={<ButtonRouter
                  isLink
                  kind="tertiary"
                  to={`/${organization}/devices${
                    deviceId ? `/${deviceId}` : ""
                  }`}
                >
                  {t("Manage device")}
                </ButtonRouter>}>
                <p>{attentionMessages.join(" ")}</p>
                  {deviceStatusKnown &&
                    !deviceOnline &&
                    hasLastSeenAt &&
                    lastSeenAt && (
                      <p>
                        {t("Device last online")}:{" "}
                        {relativeTime(lastSeenAt, i18n.language)}
                      </p>
                    )}
              </Callout>
            )}

            <div className={styles.dashboardGrid}>
              <Panel as="section" className={styles.today}
                aria-labelledby="dashboard-today-title">
                <header className={styles.sectionHeader}>
                  <h2 id="dashboard-today-title">{t("Schedule")}</h2>
                  <ButtonRouter isPlain to={calendarPath}>
                    {t("Calendar")}
                  </ButtonRouter>
                </header>
                <div
                  className={styles.days}
                  role="group"
                  aria-label={t("Schedule")}
                >
                  {days.map((day, index) => (
                    <Button kind="secondary"
                      type="button"
                      key={day.key}
                      aria-label={day.label}
                      aria-pressed={index === offset}
                      aria-current={index === 0 ? "date" : undefined}
                      onClick={() => setOffset(index)}
                    >
                      {day.weekday}
                      <strong>{day.number}</strong>
                    </Button>
                  ))}
                </div>
                {appointments.isFetching && !appointments.currentData ? (
                  <InlineLoading description={t("Loading appointments...")} />
                ) : appointments.isError ? (
                  <LoadError onReload={() => appointments.refetch()} retryLabel={t("Retry")}>
                    {t("The appointments could not be loaded.")}
                  </LoadError>
                ) : (
                  <>
                    {!selectedEntries.length && (
                      <Empty compact>
                        {t(
                          offset === 0
                            ? "No appointments today"
                            : "No appointments on this day"
                        )}
                      </Empty>
                    )}
                    {!selectedEntries.length && nextAppointment && (
                      <h3 className={styles.nextHeading}>
                        {t("Next appointment")}
                      </h3>
                    )}
                    <ol className={styles.appointments} aria-live="polite">
                      {visibleAppointments.map((entry) => (
                        <li className={styles.appointment} key={entry.id}>
                          <span
                            className={styles.color}
                            style={
                              entry.color
                                ? { backgroundColor: entry.color }
                                : undefined
                            }
                          />
                          <div className={styles.time}>
                            {!selectedEntries.length && (
                              <span className={styles.appointmentDate}>
                                {photoDateFormatter.format(
                                  new Date(entry.startAt)
                                )}
                              </span>
                            )}
                            {entry.allDay
                              ? t("All day")
                              : timeFormatter.format(new Date(entry.startAt))}
                          </div>
                          <div className={styles.appointmentContent}>
                            <h3>{entry.title}</h3>
                            {entry.meetingCancelled ? <p>Diese Videorunde wurde abgesagt.</p> :
                              invitations.includes(entry.id) && <p>Du bist zur Videorunde eingeladen.</p>}
                            {entry.location && (
                              <p className={styles.meta}>
                                <AppIcon
                                  icon={IconMapPin}
                                />
                                {entry.location}
                              </p>
                            )}
                          </div>
                        </li>
                      ))}
                    </ol>
                    {selectedEntries.length > 4 && (
                      <ButtonRouter
                        className={styles.agendaLink}
                        isPlain
                        to={calendarPath}
                      >
                        {t("View all appointments")}
                      </ButtonRouter>
                    )}
                  </>
                )}
              </Panel>

              <Panel as="section" className={styles.photoCard}
                aria-labelledby="dashboard-photos-title">
                <header className={styles.sectionHeader}>
                  <h2 id="dashboard-photos-title">{t("Family mailbox")}</h2>
                  <ButtonRouter isPlain to={photosPath}>
                    {t("View all")}
                  </ButtonRouter>
                </header>
                <FamilyMailboxPreview
                  key={patient.id}
                  patientId={patient.id}
                  path={photosPath}
                />
              </Panel>
            </div>
            <section className={styles.care}>
              <h2>{t("Everyday care")}</h2>
              <Panel>
                {careLinks.map(({ id, icon, title }) => (
                  <Link key={id} to={appPath(id)}>
                    <AppIcon icon={icon} />
                    <span>{title}</span>
                    <AppIcon icon={IconChevronRight} />
                  </Link>
                ))}
              </Panel>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
