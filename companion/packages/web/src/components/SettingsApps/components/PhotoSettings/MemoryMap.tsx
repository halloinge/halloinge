import React, { useState } from "react";
import { appsApi } from "ducks/appsApi";
import { Button, Callout, ConfirmAction, NativeInput, Pressable, Disclosure, DisclosureTrigger } from "ui";
import fileBase64 from "../fileBase64";
import VoiceMessageRecorder from "./VoiceMessageRecorder";
import { point, storyImage, type Point } from "./storyImage";
import styles from "./memoryMap.module.scss";

type Person = { id: string; name: string };
type Story = { id: string; title: string; owned?: boolean; viewers?: string[]; onDevice?: boolean };
type Props = { patientId: string; organization: string };

function Pin({ coordinates }: { coordinates: Point }) {
  return <span aria-hidden style={{ top: coordinates.y * 100 + "%", left: coordinates.x * 100 + "%" }} />;
}

function Sharing({ contacts, initial, onSave, busy, ready = true }: {
  contacts: Person[]; initial?: Story; busy: boolean; ready?: boolean;
  onSave: (access: { viewers: string[]; onDevice: boolean }) => void;
}) {
  const [device, setDevice] = useState(initial?.onDevice ?? false);
  const [viewers, setViewers] = useState(initial?.viewers ?? []);
  return <fieldset disabled={busy}>
    <legend>Wer darf die Geschichte sehen und hören?</legend>
    <p>Sie selbst haben immer Zugriff. Ohne Häkchen bleibt die Geschichte privat.</p>
    <label><NativeInput type="checkbox" checked={device} onChange={event => setDevice(event.target.checked)} />
      Alle Geräte dieses Profils</label>
    {contacts.map(c => <label key={c.id}><NativeInput type="checkbox" checked={viewers.includes(c.id)}
      onChange={event => setViewers(event.target.checked ? [...viewers, c.id] : viewers.filter(id => id !== c.id))} />
      {c.name}</label>)}
    <Button type="button" disabled={!ready || busy} onClick={() => onSave({
      viewers: viewers.filter(id => contacts.some(c => c.id === id)), onDevice: device,
    })}>{initial ? "Freigabe aktualisieren" : "Geschichte speichern"}</Button>
  </fieldset>;
}

function StoryView({ patientId, id }: { patientId: string; id: string }) {
  const { currentData: story, isError } = appsApi.useGetMemoryStoryQuery({ patientId, id }, { refetchOnMountOrArgChange: true });
  if (isError) return <p>Diese Geschichte ist nicht mehr verfügbar.</p>;
  return story ? <div className={styles.story}>
    <div className={styles.map}><img alt={story.title} src={story.map || "/memory-map.svg"} /><Pin coordinates={story} /></div>
    <img className={styles.photo} src={story.photo} alt={story.title} />
    <audio controls aria-label="Erinnerung anhören" src={story.voice} />
  </div> : <p>Wird geladen …</p>;
}

function StoryEditor({ patientId, organization }: Props) {
  const list = appsApi.useGetMemoryStoriesQuery({ patientId }, { pollingInterval: 30000, refetchOnMountOrArgChange: true });
  const [write, status] = appsApi.useWriteMemoryStoryMutation();
  const [selected, setSelected] = useState("");
  const [title, setTitle] = useState("");
  const [location, setLocation] = useState<Point | null>(null);
  const [photo, setPhoto] = useState("");
  const [map, setMap] = useState("");
  const [voice, setVoice] = useState<Blob | null>(null);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const [revision, setRevision] = useState(0);
  const contacts: Person[] = list.currentData?.contacts || [];
  const save = async (data: Record<string, unknown>) => {
    setError("");
    try {
      if (data.action === "create" && voice) {
        data.voice = "data:" + voice.type + ";base64," + await fileBase64(new File([voice], "story"));
      }
      await write({ patientId, ...data }).unwrap();
      status.reset();
      if (data.action === "create") {
        setTitle(""); setPhoto(""); setMap(""); setVoice(null); setLocation(null);
        setRevision(r => r + 1);
      }
      setSelected("");
      await list.refetch();
    } catch { setError("Speichern fehlgeschlagen. Prüfen Sie die Freigabe und versuchen Sie es erneut."); }
  };
  const upload = async (file: File, isMap: boolean) => {
    setError(""); setReading(true);
    if (isMap) { setMap(""); setLocation(null); } else setPhoto("");
    try {
      const url = await storyImage(file, isMap);
      if (isMap) setMap(url); else setPhoto(url);
    } catch { setError("Bitte ein Bild mit höchstens 12 MB auswählen."); }
    finally { setReading(false); }
  };
  if (list.isError) return <Callout kind="error">Geschichten sind nicht verfügbar. Bitte den Zugang prüfen.</Callout>;
  if (!list.currentData) return <p>Geschichten werden geladen …</p>;
  return <>
    {error && <Callout kind="error" role="alert">{error}</Callout>}
    {revision > 0 && <p role="status">Die Geschichte wurde gespeichert.</p>}
    {list.currentData.results.map((story: Story) => <div key={story.id} className={styles.story}>
      <Button kind="secondary" type="button" aria-expanded={selected === story.id}
        onClick={() => setSelected(story.id === selected ? "" : story.id)}>{story.title}</Button>
      {selected === story.id && <>
        <StoryView patientId={patientId} id={story.id} />
        {story.owned && <>
          <Sharing initial={story} contacts={contacts} busy={status.isLoading}
            onSave={access => void save({ action: "share", id: story.id, ...access })} />
          <ConfirmAction heading="Geschichte dauerhaft löschen?" confirmLabel="Löschen"
            onConfirm={() => void save({ action: "delete", id: story.id })}>Geschichte löschen</ConfirmAction>
        </>}
      </>}
    </div>)}
    <fieldset key={revision} disabled={reading || status.isLoading}>
      <legend>Neue Erinnerung</legend>
      <label>Ort oder Titel <NativeInput maxLength={90} value={title} onChange={event => setTitle(event.target.value)} /></label>
      <label>Eigener Ortsplan (optional)
        <NativeInput type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
          const file = event.target.files?.[0];
          if (file) void upload(file, true);
        }} /></label>
      <p>Tippen Sie auf den Ort oder bewegen Sie die Markierung mit den Pfeiltasten.</p>
      <Pressable type="button" className={styles.map} aria-label="Ort auf Karte markieren"
        onClick={event => {
          const rect = event.currentTarget.getBoundingClientRect();
          setLocation(event.detail === 0 ? location || point(.5, .5) :
            point((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height));
        }} onKeyDown={event => {
          if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
          event.preventDefault();
          const { x, y } = location || point(.5, .5);
          setLocation(point(x + (event.key === "ArrowRight" ? .01 : event.key === "ArrowLeft" ? -.01 : 0),
            y + (event.key === "ArrowDown" ? .01 : event.key === "ArrowUp" ? -.01 : 0)));
        }}>
        <img src={map || "/memory-map.svg"} alt={map ? "Eigener Ortsplan" : "Deutschland"} />
        {location && <Pin coordinates={location} />}
      </Pressable>
      <label>Foto auswählen <NativeInput type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
        const file = event.target.files?.[0];
        if (file) void upload(file, false);
      }} /></label>
      {photo && <img src={photo} alt="Vorschau" className={styles.photo} />}
      <VoiceMessageRecorder patientId={patientId} organization={organization} onStory={setVoice} />
      <Sharing contacts={contacts} busy={status.isLoading} ready={Boolean(location && title.trim() && photo && voice)}
        onSave={access => void save({ action: "create", title, ...location, photo, map: map || undefined, ...access })} />
    </fieldset>
  </>;
}

export default function MemoryMap(props: Props) {
  const [open, setOpen] = useState(false);
  return <Disclosure className={styles.editor} onToggle={event => setOpen(event.currentTarget.open)}>
    <DisclosureTrigger>Landkarte voller Erinnerungen</DisclosureTrigger>
    {open && <StoryEditor {...props} />}
  </Disclosure>;
}
