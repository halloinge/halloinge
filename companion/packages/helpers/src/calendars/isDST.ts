/**
 * This module provides a function to determine the difference in timezone offsets
 * between two dates to identify if one is observing DST.
 */

import { getTimezoneOffset } from "./getTimezoneOffset";

export interface DSTArgs {
  /** The current date reference */
  currentDate: Date;

  /** The target date to compare against the current date */
  futureDate: Date;
}

export function isDST({ currentDate, futureDate }: DSTArgs): number {
  const initialTimeOffset = getTimezoneOffset({
    timezone: "Europe/Berlin",
    date: currentDate,
  }); // TODO: get timezone from user
  return (
    initialTimeOffset -
    getTimezoneOffset({ timezone: "Europe/Berlin", date: futureDate })
  );
}
