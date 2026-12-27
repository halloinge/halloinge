import { de } from "date-fns/locale";
import { formatDistanceStrict } from "date-fns";

interface PunctualityList {
  key?: string;
  difference?: number;
  distanceFormated?: string;
}

export const punctualityList = ({
  key,
  difference,
  distanceFormated,
}: PunctualityList) => {
  const data = {
    noaction: {
      icon: null,
      className: "noAction",
    },
    taken: {
      icon: "faCheck",
      className: "trayTaken",
    },
    punctual: {
      icon: "faCheck",
      className: "trayPunctual",
    },
    waitingForIntake: {
      icon: "faLoader",
      className: "trayWaitingForIntake",
      text: "Waiting for intake",
    },
    slightlyUnpunctual: {
      icon: "faCheck",
      className: "traySlightlyUnpunctual",

      text: distanceFormated,
    },
    unpunctual: {
      icon: "faTimes",
      className: "trayUnpunctual",
      text: difference ? distanceFormated : "not taken",
    },
  };
  return data[key];
};

export const intakeTimePunctualityLookUp = ({
  punctualityKey,
  difference,
  intakeTime,
  caseDate,
}) => {
  const distanceSuffix = difference > 0 ? "zu spät" : "zu früh";
  const distanceFormated =
    intakeTime && caseDate
      ? formatDistanceStrict(intakeTime, caseDate, {
          locale: de,
        }) + ` ${distanceSuffix}`
      : undefined;

  return punctualityList({ key: punctualityKey, distanceFormated, difference });
};
