import { getCoachExercise, type CoachExerciseId, type CoachState } from "./movementCoachEngine";

const STAR_PRAISE = [
  "Super getroffen!",
  "Klasse, noch ein Stern!",
  "Wunderbar, weiter so!",
  "Toll gemacht!",
  "Ja, den hast du!",
  "Stark, ein weiterer Stern!",
  "Großartig, fast geschafft!",
];
const STAR_RESET_CUES = [
  "Lass die Hände kurz sinken, dann geht's weiter!",
  "Senke die Hände kurz ab. Der nächste Stern wartet!",
  "Die Hände noch nach unten, dann kommt der nächste Stern!",
];

export function coachStartSpeech(exerciseId: CoachExerciseId): string {
  return exerciseId === "star-reach"
    ? "Los geht's! Hol dir den leuchtenden Stern!"
    : `Los geht's. ${getCoachExercise(exerciseId).instruction}`;
}

export function coachSuccessSpeech(exerciseId: CoachExerciseId, repetition: number): string {
  const exercise = getCoachExercise(exerciseId);
  if (repetition >= exercise.repetitions) {
    return exerciseId === "star-reach"
      ? `${repetition}! Alle Sterne gesammelt. Großartig gemacht!`
      : `${repetition}. Geschafft. Großartig gemacht!`;
  }
  if (exerciseId !== "star-reach") {
    return `${repetition}. Sehr gut. ${exercise.resetInstruction}`;
  }
  const praise = STAR_PRAISE[(repetition - 1) % STAR_PRAISE.length];
  // Explain the return movement once; later reminders depend on the actual pose.
  return `${repetition}! ${praise}${repetition === 1 ? " Lass die Hände nach jedem Stern kurz sinken." : ""}`;
}

export function coachGuidanceDelayMs(state: CoachState, feedback: string): number {
  return state.exerciseId === "star-reach" && state.repetitions > 0 &&
    state.stage === "reset" && feedback === getCoachExercise("star-reach").resetInstruction
    ? 5_000
    : 1_400;
}

export function coachGuidanceSpeech(state: CoachState, feedback: string, variation: number): string {
  if (state.exerciseId !== "star-reach") return feedback;
  if (state.stage === "reset" && feedback === getCoachExercise("star-reach").resetInstruction) {
    return STAR_RESET_CUES[variation % STAR_RESET_CUES.length];
  }
  const hand = feedback === "Linke Hand zum Stern" ? "linken Hand"
    : feedback === "Rechte Hand zum Stern" ? "rechten Hand"
    : feedback === "Eine Hand zum Stern" ? "Hand deiner Wahl" : null;
  if (!hand) return feedback;
  const cues = [
    `Greife mit der ${hand} zum Stern!`,
    `Hol dir den Stern mit der ${hand}!`,
    `Weiter geht's! Mit der ${hand} zum Stern.`,
  ];
  return cues[variation % cues.length];
}

export function exerciseSpeechTexts(exerciseId: CoachExerciseId): string[] {
  const exercise = getCoachExercise(exerciseId);
  return [
    "Drei", "Zwei", "Eins",
    coachStartSpeech(exerciseId),
    ...Array.from({ length: exercise.repetitions }, (_, index) =>
      coachSuccessSpeech(exerciseId, index + 1)),
    ...(exerciseId === "star-reach" ? STAR_RESET_CUES : []),
  ];
}
