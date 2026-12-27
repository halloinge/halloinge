/**
 * Adjusts the `futureDate` to account for potential Daylight Saving Time (DST) shifts
 * between `currentDate` and `futureDate`.
 *
 * @param currentDate - The reference date.
 * @param futureDate - The date that might need adjustment based on DST shifts.
 * @returns If there's a DST shift between the dates, returns the `futureDate` adjusted by the offset.
 *          Otherwise, returns the unmodified `futureDate`.
 */

import { addMinutes } from "date-fns";
import { DSTArgs, isDST } from "./isDST";

export function alignDSTDate({ currentDate, futureDate }: DSTArgs): Date {
  return isDST({ currentDate, futureDate }) !== 0
    ? addMinutes(futureDate, isDST({ currentDate, futureDate }))
    : futureDate;
}
