import { deviceText, type AddressMode } from "../../lib/deviceAddress";
export type IntakeQuestionEvidence = {
  analysis?: { tookMedication: boolean; probability: number | null };
  problem?: string;
};

type QuestionOccurrence = { scheduledAt: string; cupRemovedAt?: string | null };

// This score selects wording only. It never confirms an intake or changes the
// observation window, recognition threshold, or the patient's medication plan.
export function getIntakeQuestion(
  occurrence: QuestionOccurrence,
  evidence: IntakeQuestionEvidence = {},
  now = new Date(),
  addressMode: AddressMode = "formal",
) {
  const score = evidence.analysis?.probability;
  const probability = !evidence.problem && typeof score === "number" &&
    Number.isFinite(score) && score >= 0 && score <= 100 ? score : null;
  const likelyTaken = !evidence.problem &&
    (evidence.analysis?.tookMedication === true || (probability !== null && probability >= 50));
  const scheduled = Date.parse(occurrence.scheduledAt);
  const removed = Date.parse(occurrence.cupRemovedAt || "");
  const validRemoval = Number.isFinite(removed) && removed <= now.getTime();
  // A later cup removal is only a timing hint, never proof of swallowing.
  // Ignore sub-minute differences; this is display precision, not a tolerance.
  const removalDelayMinutes = validRemoval && Number.isFinite(scheduled)
    ? Math.trunc((removed - scheduled) / 60_000) : null;
  const openingQuestion = likelyTaken
    ? removalDelayMinutes !== null && removalDelayMinutes > 0
      ? "Hast du deine Medikamente etwas später als geplant genommen?"
      : "Hast du deine Medikamente bereits genommen?"
    : probability !== null && probability < 50
      ? "Hast du deine Medikamente schon genommen oder bisher noch nicht?"
      : "Hast du deine Medikamente genommen?";
  return { probability, likelyTaken, removalDelayMinutes, openingQuestion: deviceText(openingQuestion, addressMode) };
}
