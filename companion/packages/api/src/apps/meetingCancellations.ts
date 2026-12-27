import mongoose from 'mongoose';
import type { CalendarEntrySettings } from './apps.service.js';

// The key identifies one occurrence in a profile. Moving a meeting deliberately
// creates a fresh invitation, as does creating next week's entry.
const MeetingCancellation = mongoose.model('MeetingCancellation', new mongoose.Schema({
  _id: { type: String, required: true },
  startAt: { type: Date, required: true, expires: 86400 },
}));

type Occurrence = Pick<CalendarEntrySettings, 'id' | 'startAt'>;
const key = (organization: string, patient: string, entry: Occurrence) =>
  [organization, patient, entry.id, entry.startAt].join(':');

export async function changeCancellation(organization: string, patient: string,
  entries: (CalendarEntrySettings & { groupMeeting?: boolean })[],
  change: Occurrence & { cancelled: boolean }) {
  const match = entries.find(item => item.id === change.id && item.startAt === change.startAt);
  if (!match?.meetingGuests?.length || match.groupMeeting || Date.parse(change.startAt) < Date.now() - 7200000) {
    return false;
  }
  const _id = key(organization, patient, match);
  if (change.cancelled) {
    await MeetingCancellation.updateOne({ _id }, { $setOnInsert: { startAt: new Date(match.startAt) } }, { upsert: true });
  } else {
    await MeetingCancellation.deleteOne({ _id });
  }
  return true;
}

export async function applyCancellations(organization: string, patient: string, entries: CalendarEntrySettings[]) {
  const ids = entries.filter(entry => entry.meetingGuests?.length).map(entry => key(organization, patient, entry));
  if (!ids.length) return entries;
  const rows = await MeetingCancellation.find({ _id: { $in: ids } }).select('_id').lean();
  const cancelled = new Set(rows.map(row => row._id));
  return entries.map(item => cancelled.has(key(organization, patient, item)) ? { ...item, meetingCancelled: true } : item);
}
