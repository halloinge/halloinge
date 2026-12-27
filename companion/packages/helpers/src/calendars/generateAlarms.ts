import { getUnixTime } from "date-fns";

export function generateAlarms({ events }: { events: any[]; from?: Date; to?: Date }) {
  const alarms = [];
  events.forEach((entry) => {
    const alreadyExisting = alarms.find(
      (a) => entry.caseNumber === a[0] && getUnixTime(entry.date) === a[1]
    );
    if (alreadyExisting) return;
    if (entry.caseNumber)
      alarms.push([entry.caseNumber, getUnixTime(entry.date)]);
  });

  alarms.sort((a, b) => a[0] - b[0]);
  return alarms;
}
