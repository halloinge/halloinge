import { ByWeekday, RRule, RRuleSet } from "rrule";
import { alignDSTDate } from "./alignDSTDate";
import { addMinutes, getDate, getMonth, getYear, set } from "date-fns";
import { isDST } from "./isDST";

/**
 * Interface for individual events to be processed.
 */
interface IEvent {
  date: string;
  rrule?: {
    freq?: string;
    interval?: number;
    byweekday?: /*ByWeekday |*/ ByWeekday[];
    until?: string;
    exclude?: string[];
  };
  bake?: boolean;
  id?: string;
  _id?: string;
}

/**
 * Interface for the function's input parameters.
 */
interface ICalendarFuturePointsParams {
  events?: IEvent[];
  from: Date;
  to: Date;
  bake?: boolean;
}

/**
 * Interface for the return type of the function.
 */
interface IProcessedEvent {
  date: Date;
  originalId?: string;
  [key: string]: any;
}

/**
 * Generates an array of events between a given range (from-to) considering recurring rules and exclusions.
 */
export default function calendarFuturePoints({
  events = [],
  from,
  to,
  bake,
}: ICalendarFuturePointsParams): IProcessedEvent[] {
  // Include events with bake
  const eventsWithBake =
    bake !== undefined ? events.filter((e) => e.bake === bake) : events;

  return eventsWithBake.reduce((result, cur) => {
    const currentDate = new Date(cur.date);

    if (!cur.date || !from || !to) {
      console.error("Time needs to be defined");
      return [];
    }
    const rruleSet = new RRuleSet();

    if (cur.rrule?.freq !== "" && cur.rrule?.freq && cur.bake === false) {
      rruleSet.rrule(
        new RRule({
          freq: RRule[cur.rrule?.freq],
          interval: cur.rrule?.interval || 1,
          byweekday:
            cur.rrule?.byweekday && cur.rrule?.byweekday.length >= 1
              ? cur.rrule?.byweekday
              : undefined,
          dtstart: currentDate,
          until:
            cur.rrule.until && new Date(cur.rrule.until) < to
              ? new Date(cur.rrule.until)
              : to,
        }),
      );

      /* Exclusions for recurring events */
      if (cur.rrule.exclude) {
        cur.rrule.exclude.forEach((f) => {
          const fDate = new Date(f);
          const newFrom = new Date(cur.date);
          const excludeDate = set(newFrom, {
            year: getYear(fDate),
            month: getMonth(fDate),
            date: getDate(fDate),
          });

          // TODO: Check timezone alignment
          rruleSet.exdate(
            addMinutes(
              excludeDate,
              -isDST({
                currentDate: newFrom,
                futureDate: excludeDate,
              }),
            ),
          );
        });
      }
    } else rruleSet.rdate(currentDate);

    const recurings = rruleSet.between(from, to);

    const calendarDataRecuring = recurings.map((date) => {
      return {
        ...cur,
        originalId: cur.id || cur._id,
        date: alignDSTDate({ currentDate, futureDate: date }),
      };
    });

    // Generate alarms for empty trays to
    return [...result, ...calendarDataRecuring];
  }, []);
}
