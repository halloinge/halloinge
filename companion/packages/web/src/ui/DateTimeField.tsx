import { lazy, Suspense, useState, type ReactNode } from "react";
import { IconCalendar, IconChevronLeft, IconChevronRight, IconClock } from "@tabler/icons-react";
import { format, isValid, parseISO, set } from "date-fns";
import { useTranslation } from "react-i18next";
import { AppIcon } from "./AppIcon";
import { NativeSelect } from "./Controls";
import { Input, TextInput } from "./Fields";
import { Modal } from "./Overlays";
import { Button, InlineLoading } from "./Primitives";
import { useLocaleDate } from "./useLocaleDate";
import styles from "./dateTimeField.module.scss";

const Calendar = lazy(() => import("react-datepicker"));

type DateTimeFieldProps = { label: ReactNode; disabled?: boolean } & (
  | { type: "date"; value?: Date | string; initialMonth?: Date; onChange: (day: Date) => void }
  | { type: "time"; value?: string; onChange: (time: string) => void }
);

function readValue(props: DateTimeFieldProps) {
  if (!props.value) return null;
  if (props.type === "time") {
    const [hours, minutes] = props.value.split(":").map(Number);
    return set(new Date(), { hours, minutes, seconds: 0, milliseconds: 0 });
  }
  return typeof props.value === "string" ? parseISO(props.value) : props.value;
}

function calendarYears(selected: number) {
  const first = Math.min(1920, selected);
  const last = Math.max(new Date().getFullYear() + 1, selected);
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

export function DateTimeField(props: DateTimeFieldProps) {
  const { t } = useTranslation();
  const { locale } = useLocaleDate();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Date | null>(null);
  const time = props.type === "time";
  const value = readValue(props);
  const current = isValid(value) ? value : null;
  const title = time ? t("Set the time") : t("Set the date");

  return (
    <Input labelText={props.label}>
      <Button
        kind="tertiary"
        icon={<AppIcon icon={time ? IconClock : IconCalendar} />}
        aria-haspopup="dialog"
        disabled={props.disabled}
        onClick={() => {
          setDraft(current);
          setOpen(true);
        }}
      >
        {current ? format(current, time ? "HH:mm" : "P", { locale }) : title}
      </Button>
      <Modal
        open={open}
        modalHeading={title}
        primaryButtonText={t("Apply")}
        secondaryButtonText={t("Cancel")}
        primaryButtonDisabled={!draft || props.disabled}
        onRequestClose={() => setOpen(false)}
        onRequestSubmit={() => {
          if (!draft || props.disabled) return;
          if (props.type === "time") props.onChange(format(draft, "HH:mm"));
          else props.onChange(draft);
          setOpen(false);
        }}
      >
        <div className={styles.picker}>
          <TextInput
            type={props.type}
            labelText={props.label}
            value={draft ? format(draft, time ? "HH:mm" : "yyyy-MM-dd") : ""}
            onChange={(event) => {
              const input = event.target.value;
              const next = parseISO(time && input ? "2000-01-01T" + input : input);
              setDraft(isValid(next) ? next : null);
            }}
          />
          <Suspense fallback={<InlineLoading description={t("Loading...")} />}>
            <Calendar
              inline
              selected={draft}
              locale={locale}
              showTimeSelect={time}
              showTimeSelectOnly={time}
              timeIntervals={15}
              timeFormat="HH:mm"
              timeCaption={t("Time")}
              openToDate={draft ?? (props.type === "date" ? props.initialMonth : undefined)}
              onChange={(next: Date | null) => setDraft(next)}
              renderCustomHeader={({ date, changeMonth, changeYear, decreaseMonth, increaseMonth }) => (
                <div className={styles.header}>
                  <Button
                    kind="tertiary"
                    aria-label={t("Previous month", "Vorheriger Monat")}
                    onClick={decreaseMonth}
                    icon={<AppIcon icon={IconChevronLeft} />}
                  />
                  <NativeSelect
                    aria-label={t("Month", "Monat")}
                    value={date.getMonth()}
                    onChange={(event) => changeMonth(Number(event.target.value))}
                  >
                    {Array.from({ length: 12 }, (_, month) => (
                      <option key={month} value={month}>
                        {format(new Date(2000, month), "LLLL", { locale })}
                      </option>
                    ))}
                  </NativeSelect>
                  <NativeSelect
                    aria-label={t("Year", "Jahr")}
                    value={date.getFullYear()}
                    onChange={(event) => changeYear(Number(event.target.value))}
                  >
                    {calendarYears(date.getFullYear()).map((year) => <option key={year}>{year}</option>)}
                  </NativeSelect>
                  <Button
                    kind="tertiary"
                    aria-label={t("Next month", "Nächster Monat")}
                    onClick={increaseMonth}
                    icon={<AppIcon icon={IconChevronRight} />}
                  />
                </div>
              )}
            />
          </Suspense>
        </div>
      </Modal>
    </Input>
  );
}
