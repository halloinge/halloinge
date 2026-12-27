export const MEETING_CHANGE = "inge-meeting-change";
const skippedMeetingsStorageName = "inge.skipped-meetings.v1";

// Changing the reminder lead time must not reactivate a skipped occurrence.
export function meetingOccurrence(entry: { id: string; startAt: string }): string {
  return entry.id.toLowerCase() + ":" + entry.startAt;
}

function skippedKeys(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(skippedMeetingsStorageName) || "[]");
    if (Array.isArray(value)) return value.filter(item => typeof item === "string").slice(-200);
  } catch { /* Denied or corrupt local storage must not suppress a reminder. */ }
  return [];
}

export function isSkipped(occurrence: string) {
  return skippedKeys().includes(occurrence);
}

export function skipOccurrence(occurrence: string, skip: boolean) {
  const next = skippedKeys().filter(item => item !== occurrence);
  if (skip) next.push(occurrence);
  try {
    localStorage.setItem(skippedMeetingsStorageName, JSON.stringify(next.slice(-200)));
    window.dispatchEvent(new Event(MEETING_CHANGE));
    return true;
  } catch { return false; }
}
