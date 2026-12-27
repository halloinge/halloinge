/** Calendar dates are UTC carriers, never instants in the device's OS timezone. */
export function deviceDateKey(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  return ["year", "month", "day"]
    .map((type) => parts.find((part) => part.type === type)?.value)
    .join("-");
}

export function calendarDate(date: Date, timeZone: string): Date {
  return new Date(`${deviceDateKey(date, timeZone)}T00:00:00Z`);
}

export function addCalendarDays(date: Date, amount: number): Date {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + amount);
  return result;
}
