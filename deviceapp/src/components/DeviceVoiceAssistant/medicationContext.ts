import type { CalendarEntry } from "../Wrapper/GlobalProvider";
import type {
  MedicationDoseDto,
  MedicationPlanDto,
  MedicationStatus,
} from "./types";

const DUE_WINDOW_MS = 20 * 60 * 1000;
const MAX_NAME_LENGTH = 120;
const MAX_DETAIL_LENGTH = 240;

function safeText(value: unknown, maxLength = MAX_DETAIL_LENGTH) {
  if (typeof value !== "string") return null;

  const normalized = value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return normalized ? normalized.slice(0, maxLength) : null;
}

function firstText(maxLength: number, ...values: unknown[]) {
  for (const value of values) {
    const text = safeText(value, maxLength);
    if (text) return text;
  }
  return null;
}

function validDate(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function localDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function medicationName(entry: CalendarEntry) {
  return (
    firstText(
      MAX_NAME_LENGTH,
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

function dosageForm(entry: CalendarEntry) {
  return firstText(
    MAX_DETAIL_LENGTH,
    entry.localMedicationData?.meta?.dosageFormText,
    entry.localMedicationData?.meta?.dosageForm,
    entry.medicationData?.meta?.dosageFormText,
    entry.medicationData?.meta?.dosageForm,
    entry.meta?.dosageFormText,
    entry.meta?.dosageForm,
  );
}

function formattedDose(entry: CalendarEntry) {
  const amount =
    typeof entry.amount === "number" && Number.isFinite(entry.amount)
      ? new Intl.NumberFormat("de-DE", {
          maximumFractionDigits: 3,
        }).format(entry.amount)
      : null;
  const unit = firstText(40, entry.unit, entry.meta?.unit);
  const dose = [amount, unit].filter((part): part is string => Boolean(part));
  return dose.length ? dose.join(" ") : null;
}

function normalizedStatus(entry: CalendarEntry) {
  return firstText(
    40,
    entry.intake?.status,
    entry.intakeStatus,
    entry.status,
  )?.toLowerCase();
}

function medicationStatus(
  entry: CalendarEntry,
  scheduledDate: Date | null,
  now: Date,
): MedicationStatus {
  const status = normalizedStatus(entry);

  if (
    validDate(entry.intake?.time) ||
    ["taken", "done", "completed", "confirmed", "eingenommen"].includes(
      status || "",
    )
  ) {
    return "taken";
  }

  if (
    [
      "missed",
      "skipped",
      "declined",
      "not_taken",
      "not-taken",
      "verpasst",
      "ausgelassen",
    ].includes(status || "")
  ) {
    return "missed";
  }

  if (!scheduledDate) return "unknown";

  const delta = scheduledDate.getTime() - now.getTime();
  if (Math.abs(delta) <= DUE_WINDOW_MS) return "due";
  return delta > 0 ? "upcoming" : "overdue";
}

export function formatMedicationEntry(
  entry: CalendarEntry,
  now = new Date(),
): MedicationDoseDto {
  const safeNow = Number.isNaN(now.getTime()) ? new Date() : now;
  const scheduledDate = validDate(entry.date);

  return {
    name: medicationName(entry),
    scheduledAt: scheduledDate?.toISOString() || null,
    scheduledTime:
      scheduledDate?.toLocaleTimeString("de-DE", {
        hour: "2-digit",
        minute: "2-digit",
      }) || null,
    timeCategory: firstText(80, entry.timeCategory),
    dose: formattedDose(entry),
    dosageForm: dosageForm(entry),
    instruction: firstText(
      MAX_DETAIL_LENGTH,
      entry.instruction,
      entry.meta?.instruction,
    ),
    emptyStomach:
      typeof entry.emptyStomach === "boolean" ? entry.emptyStomach : null,
    status: medicationStatus(entry, scheduledDate, safeNow),
  };
}

export function formatMedicationPlan(
  entries: readonly CalendarEntry[],
  now = new Date(),
): MedicationPlanDto {
  const safeNow = Number.isNaN(now.getTime()) ? new Date() : now;
  const todayKey = localDateKey(safeNow);
  const relevantEntries = entries
    .filter((entry) => {
      if (!entry || entry.bake === false) return false;
      const date = validDate(entry.date);
      return !date || localDateKey(date) === todayKey;
    })
    .map((entry, sourceIndex) => ({
      sourceIndex,
      entry: formatMedicationEntry(entry, safeNow),
    }))
    .sort((left, right) => {
      const leftTime = left.entry.scheduledAt
        ? new Date(left.entry.scheduledAt).getTime()
        : Number.POSITIVE_INFINITY;
      const rightTime = right.entry.scheduledAt
        ? new Date(right.entry.scheduledAt).getTime()
        : Number.POSITIVE_INFINITY;
      return leftTime - rightTime || left.sourceIndex - right.sourceIndex;
    })
    .map(({ entry }) => entry);

  const count = (status: MedicationStatus) =>
    relevantEntries.filter((entry) => entry.status === status).length;

  return {
    date: todayKey,
    dateLabel: safeNow.toLocaleDateString("de-DE", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }),
    entries: relevantEntries,
    summary: {
      total: relevantEntries.length,
      taken: count("taken"),
      due: count("due"),
      upcoming: count("upcoming"),
      overdue: count("overdue"),
      missed: count("missed"),
      unknown: count("unknown"),
    },
  };
}
