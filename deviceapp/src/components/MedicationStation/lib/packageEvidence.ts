import type {
  Medicine,
  PackageReading,
  Rect,
  StationConfig,
} from "@/lib/medicationStationSchema";
import {
  normalizeMedicationText,
  sameStrength,
  validPzn,
} from "@/lib/medicationIdentity";
import { suggestMedicine } from "./plan";

export type PackageCode = { format: string; raw: string; pzn: string | null };
export type PackageObservation = {
  id: string;
  capturedAt: number;
  sourceVersion: number;
  crop: Rect;
  images: string[];
  codes: PackageCode[];
  readings: PackageReading[];
};
export type ConfirmedPackage = PackageObservation & {
  medicineId: string;
  medicine: Medicine;
  confirmedAt: number;
  confirmation: "human-package-check";
};
export type PackageMatch = { medicineId: string | null; reason: string };

/** Never merge partly readable fields from different images/packages into an identity. */
export function matchPackage(
  observation: Pick<PackageObservation, "codes" | "readings">,
  config: StationConfig
): PackageMatch {
  const no = (reason: string): PackageMatch => ({ medicineId: null, reason });
  const codes = observation.codes;
  const views = observation.readings
    .map((r) => r.sourceImage)
    .filter((i) => i !== undefined);
  if (new Set(views).size < views.length)
    return no("Mehrere Packungen in einer Aufnahme. Zeige nur eine Packung.");
  if (codes.some((c) => !c.pzn || !validPzn(c.pzn)))
    return no("Code nicht sicher lesbar. Zeige die Code-Seite erneut.");
  const pzns = [...new Set(codes.map((c) => c.pzn!))];
  if (pzns.length > 1)
    return no("Mehrere Packungen erkannt. Zeige nur eine Packung.");
  const codeMatches = pzns.length
    ? config.medicines.filter((m) => m.pzn === pzns[0])
    : [];
  if (codeMatches.length > 1)
    return no(
      "Die Packungsnummer gehört zu mehreren Planeinträgen. Prüfe den Plan."
    );
  const textIds = new Set(
    observation.readings
      .map((r) => suggestMedicine(r, config))
      .filter((id): id is string => !!id)
  );
  if (textIds.size > 1)
    return no(
      "Die gelesenen Angaben widersprechen sich. Zeige nur eine Packung."
    );
  const medicineId = codeMatches[0]?.id ?? [...textIds][0];
  if (!medicineId)
    return no(
      pzns.length
        ? "Packungsnummer gelesen, aber kein eindeutiger Planeintrag. Beschriftung und Plan prüfen."
        : "Name, Stärke und Darreichungsform müssen lesbar zum Plan passen."
    );
  const medicine = config.medicines.find((m) => m.id === medicineId)!;
  if (pzns.length && medicine.pzn && medicine.pzn !== pzns[0])
    return no("Packungsnummer und Planeintrag stimmen nicht überein.");
  // A clear code may propose a match without text; any readable conflicting field vetoes it.
  if (
    observation.readings.some(
      (r) =>
        (r.name &&
          normalizeMedicationText(r.name) !==
            normalizeMedicationText(medicine.name)) ||
        (r.strength && !sameStrength(r.strength, medicine.strength)) ||
        (r.form &&
          normalizeMedicationText(r.form) !==
            normalizeMedicationText(medicine.form))
    )
  )
    return no(
      "Beschriftung, Code oder Ansichten widersprechen sich. Packung erneut prüfen."
    );
  return {
    medicineId,
    reason:
      "Passender Planeintrag gefunden. Vergleiche die Angaben mit der abgebildeten Packung.",
  };
}

export function usablePackage(
  evidence: ConfirmedPackage | null,
  medicineId: string,
  sourceVersion: number
) {
  return evidence?.medicineId === medicineId &&
    evidence.sourceVersion === sourceVersion &&
    evidence.confirmation === "human-package-check"
    ? evidence
    : null;
}
