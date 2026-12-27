import MeetingActions from "./MeetingActions";
import { accessDenied, offlinePatient } from "@/lib/offlineProfile";
import { loadCalendarSnapshot } from "../CalendarReminderScheduler/calendarReminderScheduler";
import { useReadingPages } from "@/components/DeviceUI/useReadingPages";
import { useDeviceText } from "@/components/DeviceAddress/context";
import { useDeviceToday } from "@/lib/useDeviceToday";
import { addCalendarDays } from "@/lib/deviceDate";
import { useAppTimeZone } from "@/lib/useAppTimeZone";
import {
  useCallback,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { IconBell, IconCalendarEvent, IconMapPin, IconRefresh } from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import { useRegisterActiveAppControls } from "../DeviceControl";
import { useGetDeviceSettingsQuery, useGetPairedDeviceIdentityQuery } from "@/store/deviceSettingsApi";
import {
  calendarEntriesForDate,
  calendarEventColor,
  calendarReminderLabel,
  calendarVisit,
} from "@/lib/calendarEvents";
import { normalizedCallContacts } from "../VideoCall/contacts";
import type { DeviceCalendarEntry } from "@/lib/devicePairing";
import {
  AccessibleButton,
  ContentNavigation,
  ScreenState,
} from "@/components/DeviceUI";
import styles from "./mainMenu.module.scss";

type CalendarEventStyle = CSSProperties & { "--calendar-event-color": string };

const MIN_DAY_OFFSET = -365;
const MAX_DAY_OFFSET = 365;
const CALENDAR_POLL_INTERVAL_MS = 15_000;
const EMPTY_CALENDAR_ENTRIES: readonly DeviceCalendarEntry[] = [];

function navigationDateLabel(date: Date) {
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
}

function dayDifference(from: Date, to: Date) {
  const fromDay = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  const toDay = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate());
  return Math.round((toDay - fromDay) / 86_400_000);
}

function calendarEventTime(entry: DeviceCalendarEntry, timeZone: string) {
  if (entry.allDay) return "Ganztägig";
  return new Intl.DateTimeFormat("de-DE", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(entry.startAt));
}

function calendarEventTimeRange(entry: DeviceCalendarEntry, timeZone: string) {
  const start = calendarEventTime(entry, timeZone);
  if (entry.allDay || !entry.endAt) return start;
  const end = new Date(entry.endAt);
  if (Number.isNaN(end.getTime())) return start;
  return `${start}–${new Intl.DateTimeFormat("de-DE", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(end)}`;
}

function calendarEventEndTime(entry: DeviceCalendarEntry, timeZone: string) {
  if (entry.allDay || !entry.endAt) return null;
  const end = new Date(entry.endAt);
  if (Number.isNaN(end.getTime())) return null;
  return new Intl.DateTimeFormat("de-DE", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(end);
}

function syncTimeLabel(timestamp: number | undefined, timeZone: string) {
  if (!timestamp) return null;
  return new Intl.DateTimeFormat("de-DE", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(timestamp));
}

export default function CalendarApp() {
  const t = useDeviceText();
  const { timeZone } = useAppTimeZone();
  const today = useDeviceToday(timeZone);
  const [dayOffset, setDayOffset] = useState(0);
  const dayOffsetRef = useRef(0);
  const {
    data: settings,
    error,
    fulfilledTimeStamp,
    isError,
    isFetching,
    isLoading,
    refetch,
  } = useGetDeviceSettingsQuery(undefined, {
    pollingInterval: CALENDAR_POLL_INTERVAL_MS,
    refetchOnFocus: true,
    refetchOnReconnect: true,
  });
  const identity = useGetPairedDeviceIdentityQuery();
  const denied = accessDenied(error) || accessDenied(identity.error);
  const patient = denied ? null : isError || identity.isError ? offlinePatient() : identity.currentData?.patientId;
  const deviceSettings = patient && settings?.assignedPatientId === patient ? settings : null;
  const knownPatient = isError && !deviceSettings ? patient : null;
  const snapshot = knownPatient ? loadCalendarSnapshot(window.localStorage, knownPatient) : null;
  const calendarEntries =
    deviceSettings?.calendar?.entries ?? snapshot?.entries ?? EMPTY_CALENDAR_ENTRIES;
  const contacts = normalizedCallContacts(deviceSettings?.call?.contacts);
  const calendarSnapshotInvalid = !snapshot && deviceSettings === null && !isLoading;
  const hasSyncProblem = isError || calendarSnapshotInvalid;


  const calendarState = useCallback(
    (offset = dayOffsetRef.current) => {
      const displayedDate = addCalendarDays(today, offset);
      const visibleEvents = calendarEntriesForDate(
        calendarEntries,
        displayedDate.toISOString().slice(0, 10),
        timeZone,
      );
      return {
        date: [
          displayedDate.getUTCFullYear(),
          String(displayedDate.getUTCMonth() + 1).padStart(2, "0"),
          String(displayedDate.getUTCDate()).padStart(2, "0"),
        ].join("-"),
        dateLabel: navigationDateLabel(displayedDate),
        dayOffset: offset,
        eventCount: visibleEvents.length,
        events: visibleEvents.slice(0, 16).map((event) => ({
          time: calendarEventTimeRange(event, timeZone),
          ...(event.visitRescheduled ? { rescheduled: true } : {}),
          title: event.meetingCancelled ? "Abgesagt · " + event.title : event.title,
          location: event.location || null,
          notes: event.notes || null,
        })),
        syncStatus: hasSyncProblem
          ? calendarEntries.length
            ? "veraltet"
            : "nicht verfügbar"
          : isFetching
          ? "wird synchronisiert"
          : "synchronisiert",
        isToday: offset === 0,
        hasPrevious: offset > MIN_DAY_OFFSET,
        hasNext: offset < MAX_DAY_OFFSET,
      };
    },
    [calendarEntries, hasSyncProblem, isFetching, today, timeZone],
  );

  const showPreviousDay = useCallback(() => {
    const previousOffset = dayOffsetRef.current;
    const nextOffset = Math.max(MIN_DAY_OFFSET, previousOffset - 1);
    dayOffsetRef.current = nextOffset;
    setDayOffset(nextOffset);
    const state = calendarState(nextOffset);

    return {
      message:
        nextOffset === previousOffset
          ? "Im Kalender kann kein früherer Tag angezeigt werden."
          : `Im Kalender wird jetzt ${state.dateLabel} angezeigt.`,
      state,
    };
  }, [calendarState]);

  const showNextDay = useCallback(() => {
    const previousOffset = dayOffsetRef.current;
    const nextOffset = Math.min(MAX_DAY_OFFSET, previousOffset + 1);
    dayOffsetRef.current = nextOffset;
    setDayOffset(nextOffset);
    const state = calendarState(nextOffset);

    return {
      message:
        nextOffset === previousOffset
          ? "Im Kalender kann kein späterer Tag angezeigt werden."
          : `Im Kalender wird jetzt ${state.dateLabel} angezeigt.`,
      state,
    };
  }, [calendarState]);

  const showCalendarOffset = useCallback(
    (nextOffset: number) => {
      if (nextOffset < MIN_DAY_OFFSET || nextOffset > MAX_DAY_OFFSET) {
        return {
          ok: false as const,
          error: {
            code: "not_found",
            message: "Dieses Datum liegt außerhalb des verfügbaren Kalenderbereichs.",
          },
        };
      }
      dayOffsetRef.current = nextOffset;
      setDayOffset(nextOffset);
      const state = calendarState(nextOffset);
      return {
        message: `Im Kalender wird jetzt ${state.dateLabel} angezeigt.`,
        state,
      };
    },
    [calendarState],
  );

  const showToday = useCallback(
    () => showCalendarOffset(0),
    [showCalendarOffset],
  );

  const showDate = useCallback(
    ({ date }: Record<string, unknown>) => {
      const value = String(date);
      const selectedDate = new Date(`${value}T00:00:00Z`);
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        Number.isNaN(selectedDate.getTime()) ||
        selectedDate.toISOString().slice(0, 10) !== value
      ) {
        return {
          ok: false as const,
          error: {
            code: "invalid_arguments",
            message: "Nenne bitte ein gültiges Datum.",
          },
        };
      }
      return showCalendarOffset(dayDifference(today, selectedDate));
    },
    [showCalendarOffset, today],
  );

  useRegisterActiveAppControls({
    id: "calendar",
    label: "Kalender",
    next: showNextDay,
    previous: showPreviousDay,
    actions: [
      {
        id: "show_today",
        description: "Springt im Kalender zum heutigen Tag.",
        execute: showToday,
      },
      {
        id: "show_date",
        description: "Zeigt ein eindeutig genanntes Kalenderdatum.",
        parameters: {
          type: "object",
          properties: {
            date: {
              type: "string",
              description: "Datum im Format YYYY-MM-DD.",
            },
          },
          required: ["date"],
          additionalProperties: false,
        },
        parseArguments: (args) => {
          if (typeof args.date !== "string") {
            throw new Error("Das Kalenderdatum muss Text sein.");
          }
          return { date: args.date.trim() };
        },
        execute: showDate,
      },
    ],
    getState: calendarState,
    getNavigation: () => {
      const offset = dayOffsetRef.current;
      return {
        kind: "date",
        current: null,
        total: null,
        currentLabel: calendarState(offset).dateLabel,
        previousLabel:
          offset > MIN_DAY_OFFSET ? calendarState(offset - 1).dateLabel : null,
        nextLabel:
          offset < MAX_DAY_OFFSET ? calendarState(offset + 1).dateLabel : null,
        hasPrevious: offset > MIN_DAY_OFFSET,
        hasNext: offset < MAX_DAY_OFFSET,
      };
    },
  });

  const selectedDate = addCalendarDays(today, dayOffset);
  const events = calendarEntriesForDate(calendarEntries, selectedDate.toISOString().slice(0, 10), timeZone);
  const weekday = new Intl.DateTimeFormat("de-DE", {
    timeZone: "UTC",
    weekday: "long",
  }).format(selectedDate);
  const date = new Intl.DateTimeFormat("de-DE", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
  }).format(selectedDate);
  const year = selectedDate.getUTCFullYear();
  const isToday = dayOffset === 0;
  const pages = useReadingPages<HTMLOListElement>(`${dayOffset}:${events.length}`);
  const lastSyncedAt = syncTimeLabel(snapshot ? Date.parse(snapshot.savedAt) : fulfilledTimeStamp, timeZone);
  const hasCalendarData = Boolean(deviceSettings?.calendar || snapshot);
  const calendarUnavailable = hasSyncProblem && !hasCalendarData;

  return (
    <main className={styles.calendarApp}>
      <header className={styles.calendarDatePanel}>
        <div className={styles.calendarDate}>
          {isToday ? <span className={styles.todayBadge}>Heute</span> : null}
          <p>{weekday}</p>
          <h1>{date}</h1>
          <strong>{year}</strong>
          <div
            className={`${styles.calendarSyncStatus} ${
              hasSyncProblem ? styles.calendarSyncStatusError : ""
            }`}
          >
            <AppIcon icon={IconRefresh} />
            {calendarSnapshotInvalid
              ? "Synchronisationsfehler"
              : isFetching
              ? "Wird synchronisiert …"
              : isError && lastSyncedAt
              ? `Offline · Stand ${lastSyncedAt} Uhr`
              : lastSyncedAt
              ? `Synchronisiert ${lastSyncedAt} Uhr`
              : "Noch nicht synchronisiert"}
          </div>
        </div>
      </header>

      <section
        className={styles.calendarAgenda}
        aria-label="Termine am ausgewählten Tag"
        aria-live="polite"
      >
        {isLoading && !hasCalendarData ? (
          <ScreenState
            kind="loading"
            title="Kalender wird geladen"
            description={t("Deine persönlichen Termine werden synchronisiert.")}
          />
        ) : calendarUnavailable ? (
          <ScreenState
            kind="error"
            icon={<AppIcon icon={IconCalendarEvent} />}
            title={
              calendarSnapshotInvalid
                ? "Kalenderdaten fehlerhaft"
                : "Kalender nicht erreichbar"
            }
            description={
              calendarSnapshotInvalid
                ? "Die synchronisierten Termine konnten nicht verarbeitet werden."
                : t("Prüfe bitte die Verbindung und versuche es erneut.")
            }
            action={
              <AccessibleButton
                type="button"
                intent="primary"
                onClick={() => void refetch()}
                icon={<AppIcon icon={IconRefresh} />}
                iconReverse
              >
                Erneut laden
              </AccessibleButton>
            }
          />
        ) : events.length ? (
          <ol ref={pages.ref} className={styles.calendarEventList}>
            {events.map((event) => {
              const eventStyle: CalendarEventStyle = {
                "--calendar-event-color": calendarEventColor(event),
              };
              const reminderLabel =
                event.meetingCancelled || event.reminderMinutesBefore === null
                  ? null
                  : calendarReminderLabel(event.reminderMinutesBefore);
              const endTime = calendarEventEndTime(event, timeZone);
              const visit = calendarVisit(event, contacts, timeZone);

              return (
                <li
                  key={event.id}
                  className={styles.calendarEvent}
                  style={eventStyle}
                >
                  <span
                    className={styles.calendarEventColor}
                    aria-hidden="true"
                  />
                  <time
                    className={event.allDay ? styles.calendarAllDay : undefined}
                    dateTime={event.startAt}
                    aria-label={`${visit?.rescheduled ? "Neue Uhrzeit " : ""}${calendarEventTimeRange(event, timeZone)}`}
                  >
                    {visit?.rescheduled && <small className={styles.calendarNewTime}>Neue Uhrzeit</small>}
                    <span>{calendarEventTime(event, timeZone)}</span>
                    {endTime ? <small>bis {endTime}</small> : null}
                  </time>
                  <div>
                    <h3>{event.meetingCancelled && "Abgesagt · "}{event.title}</h3>
                    {event.meetingGuests?.length ? <MeetingActions
                      key={patient + ":" + event.id + event.startAt + String(!!event.meetingCancelled)}
                      entry={event} patientId={patient} refresh={refetch}
                    /> : null}
                    {visit && (
                      <p className={styles.calendarVisit}>
                        {visit.image && <img src={visit.image} alt="" />}
                        <span>
                          {visit.name || "Besuch"}
                          {visit.period && <span> · {visit.period}</span>}
                        </span>
                      </p>
                    )}
                    {event.location ? (
                      <p>
                        <AppIcon icon={IconMapPin} />
                        {event.location}
                      </p>
                    ) : null}
                    {reminderLabel ? (
                      <p className={styles.calendarReminderMeta}>
                        <AppIcon icon={IconBell} />
                        {reminderLabel}
                      </p>
                    ) : null}
                    {event.notes ? (
                      <p className={styles.calendarEventNotes}>{event.notes}</p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <ScreenState
            kind="empty"
            icon={<AppIcon icon={IconCalendarEvent} />}
            title="Keine Termine an diesem Tag"
            description="Eine Betreuungsperson kann Termine in der Companion App eintragen."
          />
        )}
      </section>

      <ContentNavigation
        ariaLabel="Kalendertage"
        onPrevious={pages.previous ?? showPreviousDay}
        onNext={pages.next ?? showNextDay}
        previousDisabled={!pages.previous && dayOffset <= MIN_DAY_OFFSET}
        nextDisabled={!pages.next && dayOffset >= MAX_DAY_OFFSET}
        previousAriaLabel={pages.previous ? "Frühere Termine an diesem Tag" : `Vorherigen Tag anzeigen: ${navigationDateLabel(
          addCalendarDays(selectedDate, -1),
        )}`}
        nextAriaLabel={pages.next ? "Spätere Termine an diesem Tag" : `Nächsten Tag anzeigen: ${navigationDateLabel(
          addCalendarDays(selectedDate, 1),
        )}`}
        status={
          <>
            <strong>{isToday ? "Heute" : weekday}</strong>
            <span>
              {date} {year}{pages.total > 1 && ` · ${pages.page} von ${pages.total}`}
            </span>
          </>
        }
        statusAriaLabel={pages.total > 1 ? undefined : navigationDateLabel(selectedDate)}
      />
    </main>
  );
}
