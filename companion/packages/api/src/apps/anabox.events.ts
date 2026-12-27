import { withDates, getTrayLayoutMode } from '@halloinge/helpers';

/** Match physical removals only; manual intakeTime is not a camera trigger. */
export function matchAnaboxRemovals(occurrences: any[], device: any, timezone: string, events: any[], now: Date, timeoutMinutes = 60) {
  if (getTrayLayoutMode(device) !== 'default') {
    throw new Error('ANABOX rotating tray layout requires an explicit filling window');
  }
  const formatter = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short' });
  const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const categories = withDates({ device });
  const candidates = occurrences.map(entry => {
    const date = new Date(entry.date);
    const index = categories.findIndex((category: any) => category.key === entry.timeCategory);
    return { at: date.getTime(), key: date.toISOString(), cup: index < 0 ? null : index * 7 + weekdays.indexOf(formatter.format(date)) + 1 };
  });
  const matched = new Map<string, string>();
  for (const event of events) {
    // CaseTrigger reports both directions. Only an explicit removal may start
    // observation; never fall back to alarm fields on an insertion/malformed event.
    const isCaseTrigger = event?.EventType === 'CaseTrigger';
    if (isCaseTrigger && event.CaseStatus !== 0) continue;
    if (!isCaseTrigger && event?.EventType != null && event.EventType !== 'alarm') continue;
    const cup = isCaseTrigger ? event.CaseNumber : Number(event?.EventMessage?.off);
    const timestamp = event?.EventTimestamp;
    const at = typeof timestamp === 'number' ? timestamp : typeof timestamp === 'string' ? Date.parse(timestamp) : NaN;
    if (!Number.isInteger(cup) || cup < 1 || cup > 28 || !Number.isFinite(at) || at > now.getTime()) continue;
    // Never use an earlier opening or borrow an event from a different dose/day.
    const eligible = candidates.filter(entry => entry.cup === cup && at >= entry.at && at - entry.at <= timeoutMinutes * 60_000);
    const keys = [...new Set(eligible.map(entry => entry.key))];
    if (keys.length !== 1) continue;
    const key = keys[0];
    const previous = matched.get(key);
    if (!previous || at < Date.parse(previous)) matched.set(key, new Date(at).toISOString());
  }
  return matched;
}
