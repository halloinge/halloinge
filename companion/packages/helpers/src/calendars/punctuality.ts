import { differenceInMinutes, isPast } from "date-fns";

export function punctuality({ difference, caseDate }) {
  let punctualityKey = "noaction";

  if (isPast(caseDate)) {
    if (Math.abs(difference) > 60 * 3 || difference === undefined) {
      punctualityKey = "unpunctual";
    }
    if (Math.abs(difference) <= 60 * 2) {
      punctualityKey = "slightlyUnpunctual";
    }
    if (Math.abs(difference) < 30) {
      punctualityKey = "punctual";
    }
    if (
      differenceInMinutes(new Date(), caseDate) < 60 &&
      difference === undefined
    ) {
      punctualityKey = "waitingForIntake";
    }
  }
  // Check future
  else {
    if (Math.abs(difference) <= 60 * 3) {
      punctualityKey = "slightlyUnpunctual";
    }
    if (Math.abs(difference) < 30) {
      punctualityKey = "punctual";
    }
  }
  return punctualityKey;
}
