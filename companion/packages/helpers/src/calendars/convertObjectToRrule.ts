import { RRule } from "rrule";

export default function convertObjectToRrule({
  rruleObject,
  currentDate,
  to,
}: any) {
  const rruleSet = new RRule({
    freq: RRule[rruleObject.freq],
    interval: rruleObject.interval || 1,
    byweekday:
      rruleObject.byweekday && rruleObject.byweekday.length >= 1
        ? rruleObject.byweekday
        : undefined,
    dtstart: currentDate,
    until:
      rruleObject.until && new Date(rruleObject.until) < to
        ? new Date(rruleObject.until)
        : to,
  });

  return rruleSet;
}
