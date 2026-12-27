import { useEffect, useState } from "react";
import { outboxFor } from "@/lib/pendingChanges";
import { usePendingChange } from "@/lib/usePendingChange";
import type { DeviceCalendarEntry } from "@/lib/devicePairing";
import { AccessibleButton, ActionGroup } from "@/components/DeviceUI";
import { useVideoCall } from "../VideoCall";
import { isSkipped, meetingOccurrence, skipOccurrence } from "../CalendarReminderScheduler/meetingSkip";
import styles from "./mainMenu.module.scss";

export default function MeetingActions({ entry, patientId, refresh }: {
  entry: DeviceCalendarEntry; patientId?: string | null; refresh: () => void;
}) {
  const { contacts, callState, startMeeting, joinProgramme } = useVideoCall();
  const [skipped, setSkipped] = useState(() => isSkipped(meetingOccurrence(entry)));
  const guests = (entry.meetingGuests ?? []).flatMap(id =>
    contacts.filter(contact => contact.kind === "memo" && contact.id === id));
  const [failed, setFailed] = useState(false);
  const resource = { kind: "meeting" as const, id: entry.id, startAt: entry.startAt };
  const pending = usePendingChange(patientId, resource);
  const [confirmed, setCancelled] = useState(!!entry.meetingCancelled);
  const cancelled = pending ?? confirmed;
  const [saving, setSaving] = useState(false);
  const [replyError, setReplyError] = useState(false);
  useEffect(() => {
    if (!patientId) return;
    return outboxFor(patientId).subscribe((item, saved) => {
      if (item.kind !== "meeting" || item.id !== entry.id || item.startAt !== entry.startAt) return;
      if (saved) setCancelled(item.value);
      setReplyError(!saved);
    });
  }, [patientId, entry.id, entry.startAt]);
  const localOnly = entry.groupMeeting || skipped || (!patientId && !cancelled);
  const changeMeeting = async () => {
    if (saving || !patientId) return;
    setSaving(true);
    setReplyError(false);
    try {
      const result = await outboxFor(patientId).submit(resource, !cancelled);
      if (result === "failed") throw new Error();
    } catch { setReplyError(true); }
    finally { setSaving(false); refresh(); }
  };
  return <>
    {!guests.length && <p>Die Videokontakte sind zurzeit nicht verfügbar.</p>}
    <p className={styles.calendarVisit}>{guests.map(guest => (
      <span key={guest.id}>{guest.image && <img alt="" src={guest.image} />} {guest.name} </span>
    ))}</p>
    {entry.groupMeeting && <p>Die Gruppe sieht und hört Sie, wenn Sie teilnehmen. Das Treffen öffnet fünf Minuten vor Beginn.</p>}
    {pending !== undefined ? <p role="status">{pending ? "Absage vorgemerkt." : "Rücknahme vorgemerkt."} Die Gäste sehen die Änderung erst nach der nächsten Verbindung.</p> : !localOnly && <p role="status">{cancelled
      ? "Diese Videorunde ist abgesagt. Die anderen Termine bleiben bestehen."
      : "Eine Absage sehen die Gäste in ihrem Kalender. Sie gilt nur für diesen Termin."}</p>}
    <ActionGroup>
      {!!guests.length && !skipped && !cancelled && <AccessibleButton
        intent="primary"
        disabled={saving || callState.phase !== "idle"}
        onClick={() => void (entry.groupMeeting ? joinProgramme(entry.id, entry.title) : startMeeting(guests.map(person => person.id))).then(ok => setFailed(!ok))}
      >Teilnehmen</AccessibleButton>}
      {localOnly ? <AccessibleButton onClick={() => {
        const saved = skipOccurrence(meetingOccurrence(entry), !skipped);
        setFailed(!saved);
        if (saved) setSkipped(!skipped);
      }}>{skipped ? "Aussetzen rückgängig machen" : "Nur diesmal aussetzen"}</AccessibleButton> :
        <AccessibleButton disabled={saving || !patientId} onClick={() => void changeMeeting()}>
          {saving ? "Wird gespeichert …" : cancelled ? "Absage zurücknehmen" : "Nur diesen Termin absagen"}
        </AccessibleButton>}
    </ActionGroup>
    {skipped && <p role="status">Die Erinnerung entfällt diesmal auf diesem Gerät. Die Gäste erhalten keine Absage.</p>}
    {replyError && <p role="alert">Die Änderung konnte nicht bestätigt werden. Bitte prüfe die Verbindung und den Kalender.</p>}
    {failed && <p role="alert">Das hat nicht geklappt. Bitte erneut versuchen.</p>}
  </>;
}
