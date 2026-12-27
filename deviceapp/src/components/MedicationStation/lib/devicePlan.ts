import type { CalendarEntry } from "@/components/Wrapper/GlobalProvider";
const first = (...values: unknown[]) =>
  values
    .find((v): v is string => typeof v === "string" && Boolean(v.trim()))
    ?.trim() || "";
/** Preserve source text. Never extract strength or invent a dose from a product name. */
export function medicationSource(entry: CalendarEntry) {
  return {
    name: first(
      entry.meta?.medicationName,
      entry.meta?.name,
      entry.localMedicationData?.meta?.name,
      entry.localMedicationData?.name,
      entry.localMedicationData?.title,
      entry.medicationData?.meta?.name,
      entry.medicationData?.name,
      entry.medicationData?.title,
      entry.medicationData?.productName,
      entry.medicationData?.PRODUKTNAME
    ),
    form: first(
      entry.localMedicationData?.meta?.dosageFormText,
      entry.localMedicationData?.meta?.dosageForm,
      entry.medicationData?.meta?.dosageFormText,
      entry.medicationData?.meta?.dosageForm,
      entry.meta?.dosageFormText,
      entry.meta?.dosageForm
    ),
    dose: [
      entry.amount == null ? "" : String(entry.amount),
      first(entry.unit, entry.meta?.unit),
    ]
      .filter(Boolean)
      .join(" "),
    instruction: first(entry.instruction, entry.meta?.instruction),
    date: entry.date,
  };
}
