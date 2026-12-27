import { useReadingPages } from "@/components/DeviceUI/useReadingPages";
import { useDeviceToday } from "@/lib/useDeviceToday";
import { addCalendarDays, deviceDateKey } from "@/lib/deviceDate";
import { useAppTimeZone } from "@/lib/useAppTimeZone";
import {
  useCallback,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { IconCircleCheck, IconClock, IconPills } from "@tabler/icons-react";
import {
  type CalendarEntry,
  useGlobal,
} from "../Wrapper/GlobalProvider";
import { useRegisterActiveAppControls } from "../DeviceControl";
import { AppIcon, ContentNavigation } from "@/components/DeviceUI";
import styles from "./medicationPlan.module.scss";

type MedicationColorStyle = CSSProperties & { "--medication-color": string };

const MIN_DAY_OFFSET = -365;
const MAX_DAY_OFFSET = 365;

function isSameLocalDay(value: string | undefined, referenceDate: Date, timeZone: string) {
  const date = validDate(value);
  return Boolean(date && deviceDateKey(date, timeZone) === referenceDate.toISOString().slice(0, 10));
}

function entriesForDay(entries: CalendarEntry[], date: Date, timeZone: string) {
  return entries
    .filter((entry) => isSameLocalDay(entry.date, date, timeZone) && entry.bake !== false)
    .sort(
      (left, right) =>
        (validDate(left.date)?.getTime() || 0) -
        (validDate(right.date)?.getTime() || 0),
    );
}

function dateLabels(date: Date) {
  return {
    weekday: new Intl.DateTimeFormat("de-DE", {
      timeZone: "UTC",
      weekday: "long",
    }).format(date),
    date: new Intl.DateTimeFormat("de-DE", {
      timeZone: "UTC",
      day: "numeric",
      month: "long",
    }).format(date),
    year: date.getUTCFullYear(),
  };
}

function validDate(value: string | undefined) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function firstText(...values: unknown[]) {
  return values
    .map((value) => String(value || "").trim())
    .find(Boolean);
}

function medicationName(entry: CalendarEntry) {
  return (
    firstText(
      entry.meta?.medicationName,
      entry.meta?.name,
      entry.localMedicationData?.meta?.name,
      entry.localMedicationData?.meta?.medicationName,
      entry.localMedicationData?.name,
      entry.localMedicationData?.title,
      entry.medicationData?.meta?.name,
      entry.medicationData?.meta?.medicationName,
      entry.medicationData?.name,
      entry.medicationData?.title,
      entry.medicationData?.productName,
      entry.medicationData?.PRODUKTNAME,
    ) || "Medikament"
  );
}

function medicationColor(entry: CalendarEntry) {
  const color = firstText(
    entry.localMedicationData?.meta?.color,
    entry.medicationData?.meta?.color,
    entry.meta?.medicationColor,
    entry.meta?.color,
  );

  if (!color) return "#3a84ff";
  if (/^#[0-9a-f]{3,8}$/i.test(color)) return color;
  if (/^[0-9a-f]{3,8}$/i.test(color)) return `#${color}`;
  return "#3a84ff";
}

function entryDetails(entry: CalendarEntry) {
  const amount =
    entry.amount === 0 || entry.amount ? String(entry.amount).trim() : "";
  const unit = firstText(entry.unit, entry.meta?.unit) || "";
  const dose = [amount, unit].filter(Boolean).join(" ");
  const form =
    firstText(
      entry.localMedicationData?.meta?.dosageFormText,
      entry.localMedicationData?.meta?.dosageForm,
      entry.medicationData?.meta?.dosageFormText,
      entry.medicationData?.meta?.dosageForm,
      entry.meta?.dosageFormText,
      entry.meta?.dosageForm,
    ) || "";
  const instruction =
    firstText(entry.instruction, entry.meta?.instruction) || "";

  return [dose, form, instruction].filter(Boolean).join(" · ");
}

function isTaken(entry: CalendarEntry) {
  const status = firstText(
    entry.intake?.status,
    entry.intakeStatus,
    entry.status,
  )?.toLowerCase();
  return (
    Boolean(entry.intake?.time) ||
    ["taken", "done", "completed", "confirmed"].includes(status || "")
  );
}

function isCurrent(entry: CalendarEntry) {
  const date = validDate(entry.date);
  if (!date || isTaken(entry)) return false;
  return Math.abs(date.getTime() - Date.now()) <= 20 * 60 * 1000;
}

export default function MedicationPlan() {
  const { calendarEntries } = useGlobal();
  const { timeZone } = useAppTimeZone();
  const today = useDeviceToday(timeZone);
  const [dayOffset, setDayOffset] = useState(0);
  const dayOffsetRef = useRef(0);


  const getMedicationPlanState = useCallback(
    (offset = dayOffsetRef.current) => {
      const selectedDate = addCalendarDays(today, offset);
      const labels = dateLabels(selectedDate);
      const selectedEntries = entriesForDay(calendarEntries, selectedDate, timeZone);
      return {
        date: `${labels.weekday}, ${labels.date} ${labels.year}`,
        dayOffset: offset,
        count: selectedEntries.length,
        isToday: offset === 0,
        hasPrevious: offset > MIN_DAY_OFFSET,
        hasNext: offset < MAX_DAY_OFFSET,
        entries: selectedEntries.slice(0, 16).map((entry) => {
          const date = validDate(entry.date);
          return {
            time: date
              ? date.toLocaleTimeString("de-DE", {
                  timeZone,
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : null,
            medication: medicationName(entry),
            details: entryDetails(entry) || null,
            status: isTaken(entry)
              ? "eingenommen"
              : isCurrent(entry)
                ? "jetzt"
                : "geplant",
          };
        }),
      };
    },
    [calendarEntries, today, timeZone],
  );

  const showPreviousDay = useCallback(() => {
    const previousOffset = dayOffsetRef.current;
    const nextOffset = Math.max(MIN_DAY_OFFSET, previousOffset - 1);
    dayOffsetRef.current = nextOffset;
    setDayOffset(nextOffset);
    const state = getMedicationPlanState(nextOffset);
    return {
      message:
        nextOffset === previousOffset
          ? "Im Medikationsplan kann kein früherer Tag angezeigt werden."
          : `Im Medikationsplan wird jetzt ${state.date} angezeigt.`,
      state,
    };
  }, [getMedicationPlanState]);

  const showNextDay = useCallback(() => {
    const previousOffset = dayOffsetRef.current;
    const nextOffset = Math.min(MAX_DAY_OFFSET, previousOffset + 1);
    dayOffsetRef.current = nextOffset;
    setDayOffset(nextOffset);
    const state = getMedicationPlanState(nextOffset);
    return {
      message:
        nextOffset === previousOffset
          ? "Im Medikationsplan kann kein späterer Tag angezeigt werden."
          : `Im Medikationsplan wird jetzt ${state.date} angezeigt.`,
      state,
    };
  }, [getMedicationPlanState]);

  const showToday = useCallback(() => {
    dayOffsetRef.current = 0;
    setDayOffset(0);
    const state = getMedicationPlanState(0);
    return {
      message: `Im Medikationsplan wird jetzt ${state.date} angezeigt.`,
      state,
    };
  }, [getMedicationPlanState]);

  useRegisterActiveAppControls({
    id: "medication_plan",
    label: "Medikationsplan",
    next: showNextDay,
    previous: showPreviousDay,
    actions: [
      {
        id: "show_today",
        description: "Springt im Medikationsplan zum heutigen Tag.",
        execute: showToday,
      },
    ],
    getState: getMedicationPlanState,
    getNavigation: () => {
      const offset = dayOffsetRef.current;
      return {
        kind: "date",
        current: null,
        total: null,
        currentLabel: getMedicationPlanState(offset).date,
        previousLabel:
          offset > MIN_DAY_OFFSET
            ? getMedicationPlanState(offset - 1).date
            : null,
        nextLabel:
          offset < MAX_DAY_OFFSET
            ? getMedicationPlanState(offset + 1).date
            : null,
        hasPrevious: offset > MIN_DAY_OFFSET,
        hasNext: offset < MAX_DAY_OFFSET,
      };
    },
  });

  const selectedDate = addCalendarDays(today, dayOffset);
  const entries = entriesForDay(calendarEntries, selectedDate, timeZone);
  const { weekday, date: dateLabel, year } = dateLabels(selectedDate);
  const isToday = dayOffset === 0;
  const pages = useReadingPages<HTMLOListElement>(`${dayOffset}:${entries.length}`);

  return (
    <main className={styles.plan}>
      <section
        className={styles.schedule}
        aria-label={isToday ? "Heutige Einnahmen" : `Einnahmen am ${dateLabel}`}
      >
        <header className={styles.scheduleHeading}>
          <h1>{isToday ? "Heutige Einnahmen" : "Einnahmen an diesem Tag"}</h1>
        </header>

        {entries.length ? (
          <ol ref={pages.ref} className={styles.medicationList}>
            {entries.map((entry, index) => {
              const date = validDate(entry.date) as Date;
              const taken = isTaken(entry);
              const current = isCurrent(entry);
              const details = entryDetails(entry);
              const style: MedicationColorStyle = {
                "--medication-color": medicationColor(entry),
              };

              return (
                <li
                  key={entry.id || `${entry.date}-${index}`}
                  className={`${styles.medicationRow} ${
                    current ? styles.medicationRowCurrent : ""
                  }`}
                  style={style}
                >
                  <span className={styles.colorBar} aria-hidden="true" />
                  <time className={styles.intakeTime} dateTime={entry.date}>
                    {date.toLocaleTimeString("de-DE", {
                      timeZone,
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                  <span className={styles.medicationCopy}>
                    <strong>{medicationName(entry)}</strong>
                    {details ? <small>{details}</small> : null}
                  </span>
                  <span
                    className={`${styles.intakeStatus} ${
                      taken ? styles.intakeStatusTaken : ""
                    }`}
                  >
                    <AppIcon icon={taken ? IconCircleCheck : current ? IconPills : IconClock} />
                    {taken ? "Eingenommen" : current ? "Jetzt" : "Geplant"}
                  </span>
                </li>
              );
            })}
          </ol>
        ) : (
          <div className={styles.emptyPlan}>
            <AppIcon icon={IconPills} />
            <h3>
              {isToday
                ? "Heute sind keine Einnahmen geplant."
                : "An diesem Tag sind keine Einnahmen geplant."}
            </h3>
          </div>
        )}
      </section>

      <ContentNavigation
        ariaLabel="Tage im Medikationsplan"
        onPrevious={pages.previous ?? showPreviousDay}
        onNext={pages.next ?? showNextDay}
        previousDisabled={!pages.previous && dayOffset <= MIN_DAY_OFFSET}
        nextDisabled={!pages.next && dayOffset >= MAX_DAY_OFFSET}
        previousAriaLabel={pages.previous ? "Frühere Einnahmen an diesem Tag" : "Vorherigen Tag im Medikationsplan anzeigen"}
        nextAriaLabel={pages.next ? "Spätere Einnahmen an diesem Tag" : "Nächsten Tag im Medikationsplan anzeigen"}
        status={
          <>
            <strong>{isToday ? "Heute" : weekday}</strong>
            <span>
              {dateLabel} {year}{pages.total > 1 && ` · ${pages.page} von ${pages.total}`}
            </span>
          </>
        }
        statusAriaLabel={pages.total > 1 ? undefined : `${weekday}, ${dateLabel} ${year}`}
      />
    </main>
  );
}
