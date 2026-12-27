import { getTimezoneOffset as getTimezoneOffsetDateFnsTz } from "date-fns-tz";

/**
 * Calculate the timezone offset in minutes for a given timeZone and date.
 *
 * @param timeZone - The IANA time zone name (e.g., "Europe/Berlin").
 * @param date - The date (can be a string, number, or Date object) for which the offset is to be calculated.
 * @returns The timezone offset in minutes. A positive value indicates the local time is ahead of the given timeZone.
 */

interface getTimezoneOffsetInterface {
  timezone: string;
  date: string | number | Date;
}

export function getTimezoneOffset({
  timezone,
  date,
}: getTimezoneOffsetInterface): number {
  const localDate = new Date(date);
  /*const formattedDate = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(localDate);

  const localTime = localDate.getTime();
  const zonedTime = new Date(formattedDate).getTime();
  console.log(
    "localTime - zonedTime",
    timezone,
    getTimezoneOffsetDateFnsTz(timezone, localDate) / 60000
  );*/

  return getTimezoneOffsetDateFnsTz(timezone, localDate) / 60000; //new Date(formattedDate).getTimezoneOffset();
}
