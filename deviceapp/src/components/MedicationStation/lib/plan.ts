import type {
  PackageReading,
  StationConfig,
} from "@/lib/medicationStationSchema";
import type { Track } from "./tracker";
import {
  normalizeMedicationText,
  sameStrength,
} from "@/lib/medicationIdentity";
export function normalizeText(value: string) {
  return normalizeMedicationText(value);
}
/** A visible-text match is a suggestion, never a confirmed pharmaceutical identity. */
export function suggestMedicine(
  pack: PackageReading,
  config: StationConfig
): string | null {
  // Self-reported model confidence is not a calibrated probability of correctness.
  if (!pack.readable || !pack.name || !pack.strength || !pack.form) return null;
  const matches = config.medicines.filter(
    (m) =>
      normalizeText(m.name) === normalizeText(pack.name) &&
      sameStrength(m.strength, pack.strength) &&
      normalizeText(m.form) === normalizeText(pack.form)
  );
  return matches.length === 1 ? matches[0].id : null;
}
export function reconcile(config: StationConfig, tracks: Track[]) {
  return config.zones.map((zone) => {
    const present = tracks.filter(
      (t) => t.zoneId === zone.id && t.state !== "lost"
    );
    const unknown = present.filter(
      (t) => t.state !== "visible" || t.needsReview || !t.medicineId
    );
    const expected = config.doses.filter((d) => d.zoneId === zone.id);
    const known = present.filter(
      (t) => t.state === "visible" && !t.needsReview && t.medicineId
    );
    const rows = config.medicines.map((medicine) => ({
      medicine,
      expected: expected.find((d) => d.medicineId === medicine.id)?.units ?? 0,
      observed: known
        .filter((t) => t.medicineId === medicine.id)
        .reduce((sum, t) => sum + t.portion, 0),
    }));
    const unexpected = known.filter(
      (t) => !config.medicines.some((m) => m.id === t.medicineId)
    ).length;
    const matches = rows.every((r) => r.expected === r.observed);
    return {
      zone,
      rows,
      unknown: unknown.length + unexpected,
      count: present.length,
      status:
        unknown.length || unexpected
          ? ("unclear" as const)
          : matches && expected.length
            ? ("matches" as const)
            : present.length
              ? ("mismatch" as const)
              : ("empty" as const),
    };
  });
}
