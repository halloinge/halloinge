import React, { useEffect, useRef, useState } from "react";
import { appsApi } from "ducks/appsApi";
import { Actions, Button, Callout, ConfirmAction, Panel, Stack, TextInput } from "ui";
import { calendarDateTimeInput, calendarDraftStart, calendarIsoDateTime, normalizeCalendarTimeZone } from "../CalendarSettings/calendarDateTime";
import fileBase64 from "../fileBase64";
import styles from "./videoGreetings.module.scss";

type Greeting = { id: string; sendAt: string };
type Patient = { id: string; timezone?: string; name?: string; meta?: { firstName?: string; lastName?: string } };
const stop = (stream?: MediaStream | null) => stream?.getTracks().forEach(track => track.stop());
const LIMIT = 8 * 1024 * 1024;

export default function VideoGreetings({ patient }: { patient: Patient }) {
  const patientId = patient.id;
  const timeZone = normalizeCalendarTimeZone(patient.timezone);
  const title = [patient.meta?.firstName, patient.meta?.lastName].filter(Boolean).join(" ") || patient.name || "das gewählte Profil";
  const { currentData, isError } = appsApi.useGetVideoGreetingsQuery({ patientId }, { pollingInterval: 30000 });
  const [send, state] = appsApi.useChangeVideoGreetingMutation();
  const [date, setDate] = useState(() => calendarDraftStart(timeZone));
  const [editing, setEditing] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [clip, setClip] = useState<Blob | null>(null);
  const [url, setUrl] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [phase, setPhase] = useState<"idle" | "request" | "record" | "preview">("idle");
  const live = useRef<HTMLVideoElement>(null);
  const recording = useRef<MediaRecorder | null>(null);
  const generation = useRef(0);
  const timer = useRef<number | undefined>(undefined);

  function release() {
    generation.current++;
    window.clearInterval(timer.current);
    const current = recording.current;
    if (current?.state === "recording") current.stop();
    stop(current?.stream);
    recording.current = null;
  }
  useEffect(() => release, []);
  useEffect(() => {
    if (!clip) { setUrl(""); return; }
    const preview = URL.createObjectURL(clip);
    setUrl(preview);
    return () => URL.revokeObjectURL(preview);
  }, [clip]);

  const reset = () => {
    release();
    setEditing(""); setClip(null); setPhase("idle"); setError(""); setSeconds(0);
  };
  const supported = typeof MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
  const start = async () => {
    const current = ++generation.current;
    setError(""); setStatus(""); setPhase("request");
    let stream: MediaStream | undefined;
    try {
      const mimeType = ["video/webm;codecs=vp8,opus", "video/mp4", "video/webm"].find(type => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error();
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: { facingMode: "user", width: 640, height: 480 } });
      if (current !== generation.current) { stop(stream); return; }
      if (live.current) live.current.srcObject = stream;
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 1000000 });
      recording.current = recorder;
      const parts: Blob[] = [];
      let size = 0;
      recorder.ondataavailable = ({ data }) => {
        if (current !== generation.current) return;
        parts.push(data); size += data.size;
        if (size > LIMIT && recorder.state === "recording") recorder.stop();
      };
      recorder.onstop = () => {
        stop(stream);
        if (current !== generation.current) return;
        window.clearInterval(timer.current);
        if (!size || size > LIMIT) { reset(); setError("Bitte nimm einen kürzeren Gruß auf."); return; }
        setClip(new Blob(parts, { type: mimeType.split(";")[0] }));
        setPhase("preview");
      };
      recorder.onerror = () => {
        if (current === generation.current) { reset(); setError("Aufnahme fehlgeschlagen. Bitte versuche es erneut."); }
      };
      recorder.start(500);
      setPhase("record");
      const began = Date.now();
      timer.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - began) / 1000);
        setSeconds(elapsed);
        if (elapsed >= 30 && recorder.state === "recording") recorder.stop();
      }, 250);
    } catch {
      stop(stream);
      if (current === generation.current) { reset(); setError("Bitte erlaube den Zugriff auf Kamera und Mikrofon und versuche es erneut."); }
    }
  };

  const sendAt = calendarIsoDateTime(date, timeZone);
  const valid = sendAt && Date.parse(sendAt) > Date.now() && Date.parse(sendAt) < Date.now() + 366 * 86400000;
  const change = async (remove?: string) => {
    if (busy || (!remove && (!valid || (!editing && !clip)))) return;
    const current = generation.current;
    setBusy(true); setError(""); setStatus("");
    try {
      const action = remove ? { action: "remove", id: remove } : editing ? { action: "move", id: editing, sendAt }
        : { action: "schedule", sendAt, contentType: clip!.type,
          data: await fileBase64(new File([clip!], "greeting", { type: clip!.type })) };
      if (current !== generation.current) return;
      await send({ patientId, ...action }).unwrap();
      if (current !== generation.current) return;
      setStatus(remove ? "Videogruß entfernt." : editing ? "Versandzeit geändert." : "Videogruß eingeplant.");
      reset();
    } catch {
      setError("Änderung nicht gespeichert. Bitte prüfe die Versandzeit und versuche es erneut.");
    } finally { setBusy(false); }
  };
  const entries: Greeting[] = Array.isArray(currentData?.results) ? currentData.results : [];
  const idle = phase === "idle" && !editing;
  return <Panel as="section" aria-label="Videogrüße">
    <Stack>
      <h3>Videogruß für {title}</h3>
      <p>Wähle die Person oben im Profilmenü. Bis zu 30 Sekunden, mit Vorschau. Die Uhrzeit gilt für {timeZone}.</p>
      {isError ? <Callout kind="error">Deine Videogrüße konnten nicht geladen werden.</Callout>
        : currentData && !currentData.ready && <p>Bitte hinterlege dich unter Anrufe als Videokontakt mit Foto. Dieses Foto erscheint vor dem Abspielen.</p>}
      {idle && currentData?.ready && (supported ?
        <Button type="button" disabled={busy} onClick={() => void start()}>Videogruß aufnehmen</Button>
        : <p>Dieser Browser unterstützt keine Videoaufnahme.</p>)}
      <video hidden={phase !== "record"} className={styles.capture} ref={live} muted playsInline autoPlay aria-label="Kamerabild" />
      {phase === "request" && <p role="status">Bitte Kamera und Mikrofon freigeben.</p>}
      {phase === "record" && <Button type="button" onClick={() => {
        if (recording.current?.state === "recording") recording.current.stop();
      }}>Aufnahme stoppen · {seconds} von 30 Sekunden</Button>}
      {phase === "preview" && url && <video className={styles.capture} src={url} controls playsInline aria-label="Videogruß ansehen" />}
      {(phase === "preview" || editing) && <>
        <TextInput id="greeting-send-at" type="datetime-local" value={date} labelText="Tag und Uhrzeit"
          onChange={event => setDate(event.currentTarget.value)} />
        {!valid && <p>Wähle einen Zeitpunkt innerhalb der nächsten zwölf Monate.</p>}
        <Button type="button" onClick={() => void change()} disabled={busy || !valid || !currentData?.ready}>
          {busy ? "Wird gespeichert …" : editing ? "Neue Uhrzeit speichern" : "Videogruß einplanen"}
        </Button>
      </>}
      {!idle && <Button type="button" kind="tertiary" disabled={busy} onClick={reset}>{editing ? "Abbrechen" : "Aufnahme verwerfen"}</Button>}
      {status && <p role="status">{status}</p>}
      {error && <Callout kind="error">{error}</Callout>}
      {idle && entries.map(entry => {
        const planned = Date.parse(entry.sendAt) > Date.now();
        return <div key={entry.id}>
          <p>{planned ? "Geplant" : "Versandtermin erreicht"} · {new Date(entry.sendAt).toLocaleString("de-DE", { timeZone, dateStyle: "long", timeStyle: "short" })}</p>
          <Actions>
            {planned && currentData.ready && <Button type="button" kind="secondary" disabled={busy} onClick={() => {
              setDate(calendarDateTimeInput(entry.sendAt, timeZone)); setEditing(entry.id); setStatus(""); setError("");
            }}>Zeit ändern</Button>}
            <ConfirmAction disabled={busy || state.isLoading} heading="Videogruß unwiderruflich löschen?" confirmLabel="Löschen"
              onConfirm={() => void change(entry.id)}>{planned ? "Versand absagen" : "Videogruß löschen"}</ConfirmAction>
          </Actions>
        </div>;
      })}
    </Stack>
  </Panel>;
}
