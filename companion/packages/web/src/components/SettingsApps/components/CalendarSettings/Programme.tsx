import React, { useState } from "react";
import { appsApi } from "ducks/appsApi";
import { useVideoCall } from "components/VideoCall";
import { Button, Checkbox, ConfirmAction, Disclosure, DisclosureTrigger, Panel, Select, TextInput } from "ui";
import { calendarDraftStart, calendarIsoDateTime } from "./calendarDateTime";
import styles from "../../styles.module.scss";

type Person = { id: string; name: string };
type Meeting = { id: string; title: string; startAt: string; hosting: boolean; moderator?: string; patients?: string[] };
type ProgrammeData = { manage: boolean; patients: Person[]; moderators: Person[]; events: Meeting[] };

export default function Programme({ patientId, timeZone }: { patientId: string; timeZone: string }) {
  const { currentData, isError } = appsApi.useGetProgrammeQuery({ patientId }, { pollingInterval: 60000 });
  const [send, state] = appsApi.useChangeProgrammeMutation();
  const data = currentData as ProgrammeData | undefined;
  const { callState, joinProgramme } = useVideoCall();
  const [title, setTitle] = useState("");
  const [start, setStart] = useState(() => calendarDraftStart(timeZone));
  const [moderator, setModerator] = useState("");
  const [patients, setPatients] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  if (isError || !Array.isArray(data?.events) || !Array.isArray(data.patients) || !Array.isArray(data.moderators) || (!data.manage && !data.events.length)) return null;
  const startAt = calendarIsoDateTime(start, timeZone);
  const change = async (id?: string) => {
    try {
      await send(id ? { patientId, action: "cancel", id } :
        { patientId, action: "invite", patients, title, moderator, startAt }).unwrap();
      if (!id) setTitle("");
      setMessage(id ? "Treffen abgesagt." : "Einladungen sind im Treffpunkt verfügbar.");
    } catch {
      setMessage("Bitte prüfe die Uhrzeit und ob die Moderation bei allen als Videokontakt freigegeben ist.");
    }
  };
  const date = new Intl.DateTimeFormat("de-DE", {
    weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone,
  });
  const names = (ids: string[], people: Person[]) => people.filter(p => ids.includes(p.id)).map(p => p.name).join(", ");
  return <Panel className={styles.publicCalendarFeed}>
    <h3>Treffpunkt · Wochenprogramm</h3>
    <p>Ein Treffen dauert eine Stunde. Die Gruppe kann sich ab fünf Minuten vor Beginn sehen und hören. Zeiten in {timeZone}.</p>
    {data.events.map(item => <article key={item.id}>
      <strong>{date.format(new Date(item.startAt))} · {item.title}</strong>
      {data.manage && <p>Mit {names(item.patients || [], data.patients)}. Moderation übernimmt {names([item.moderator || ""], data.moderators)}.</p>}
      {item.hosting && <Button type="button" disabled={callState.phase !== "idle"}
        onClick={() => void joinProgramme(item.id, item.title)}>Als Moderation teilnehmen</Button>}
      {data.manage && <ConfirmAction heading="Treffen für alle absagen?" confirmLabel="Treffen absagen"
        disabled={state.isLoading} onConfirm={() => void change(item.id)}>Absagen</ConfirmAction>}
    </article>)}
    {data.manage && <Disclosure>
      <DisclosureTrigger>Treffen hinzufügen</DisclosureTrigger>
      <p>Wähle bis zu sieben Profile und eine Person, die bei allen als Videokontakt freigegeben ist. Die Moderation sieht die Einladung hier im Kalender.</p>
      <TextInput id="programme-title" labelText="Titel des Gruppentreffens" value={title} maxLength={120} onChange={e => setTitle(e.currentTarget.value)} />
      <TextInput id="programme-start" labelText="Beginn des Gruppentreffens" type="datetime-local" value={start} onChange={e => setStart(e.currentTarget.value)} />
      <Select id="programme-host" labelText="Moderation" value={moderator} onChange={e => setModerator(e.currentTarget.value)}>
        <option value="">Bitte auswählen</option>
        {data.moderators.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </Select>
      {data.patients.map(p => <Checkbox id={"invite-" + p.id} key={p.id} labelText={p.name}
        checked={patients.includes(p.id)} disabled={patients.length >= 7 && !patients.includes(p.id)}
        onChange={() => setPatients(ids => ids.includes(p.id) ? ids.filter(id => id !== p.id) : [...ids, p.id])} />)}
      <Button type="button" disabled={state.isLoading || !title.trim() || !startAt || !moderator || !patients.length}
        onClick={() => void change()}>Gruppe einladen</Button>
    </Disclosure>}
    {message && <p role="status">{message}</p>}
  </Panel>;
}
