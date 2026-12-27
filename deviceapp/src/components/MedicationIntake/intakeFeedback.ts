export type ReportedIntake = "taken" | "not_taken" | "unclear";

// Only the explicit, internal summary field is interpreted. Never infer an
// intake from a completed conversation, a category, or a free-text substring.
export function parseIntakeFeedback(conclusion: string): {
  conclusion: string;
  reportedIntake: ReportedIntake;
} {
  const markers = [...conclusion.matchAll(/\bEINNAHMESTATUS:\s*(\S+)/g)];
  const value = markers.length === 1 ? markers[0][1] : null;
  return {
    conclusion: conclusion.replace(/\bEINNAHMESTATUS:\s*\S+/g, "").replace(/\s+/g, " ").trim(),
    reportedIntake: value === "taken" || value === "not_taken" ? value : "unclear",
  };
}

export const INTAKE_SUMMARY_INSTRUCTION = `
Ergänze bei DONE für die konkret besprochene Einnahme ein internes Feld:
EINNAHMESTATUS: taken / not_taken / unclear
Wähle genau einen dieser Werte. taken gilt nur, wenn die Person ausdrücklich sagt,
dass sie diese Einnahme bereits durchgeführt hat. Eine Absicht, ein Danke, eine
Verabschiedung, ein Kameraergebnis oder die Bestätigung des Assistenten reichen
nicht. not_taken gilt bei ausdrücklicher Verneinung. Bei widersprüchlichen,
fehlenden oder zeitlich nicht zuordenbaren Antworten verwende unclear.
Dieses Feld gehört nur in die interne Textzusammenfassung und wird nie vorgelesen.`;
