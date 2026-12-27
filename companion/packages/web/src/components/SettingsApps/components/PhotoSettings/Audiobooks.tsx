import React, { useState } from "react";
import { appsApi } from "ducks/appsApi";
import { Actions, Button, Callout, ConfirmAction, Panel, Select, SelectItem, Stack, TextInput } from "ui";

type Book = { id: string; title: string; cover: string; chapters: string[] };
type Media = { id: string; description?: string; caption: string; contentType: string };

export default function Audiobooks({ books, patientId, organization, photos, urls }: {
  books: Book[]; patientId: string; organization: string; photos: Media[]; urls: Record<string, string>;
}) {
  const [update, state] = appsApi.useUpdateSingleAppsMutation();
  const [message, setMessage] = useState("");
  const [title, setTitle] = useState("");
  const [cover, setCover] = useState("");
  const [chapters, setChapters] = useState<string[]>([]);
  const images = photos.filter(item => item.contentType.startsWith("image/"));
  const audio = photos.filter(item => item.contentType.startsWith("audio/"));
  const name = (photo: Media) => photo.description || photo.caption || "Beitrag " + (photos.indexOf(photo) + 1);
  const save = async (next: Book[]) => {
    setMessage("");
    try {
      await update({ id: patientId, values: { organization, everyday: { books: next } } }).unwrap();
      setTitle(""); setCover(""); setChapters([]);
      setMessage("Das Hörbuchregal wurde gespeichert.");
    } catch { setMessage("Speichern fehlgeschlagen. Prüfe, ob alle Bilder und Kapitel noch im Album sind."); }
  };
  return <Panel as="section">
    <Stack>
      <h3>Persönliches Hörbuchregal</h3>
      <p>Lade das Titelbild und die Kapitel zuerst ins Familienalbum. Jedes Kapitel ist eine Audiodatei bis 10 MB.
        Die ersten 30 Sekunden dienen als Hörprobe. Unter „Bedienung“ kannst du dem Buch eine NFC-Karte zuordnen.</p>
      {books.map(book => <Actions key={book.id}>
        {urls[book.cover] && <img src={urls[book.cover]} alt="" width="68" />}
        <span>{book.title} · {book.chapters.length} Kapitel</span>
        <ConfirmAction disabled={state.isLoading} heading={`„${book.title}“ aus dem Regal nehmen?`}
          confirmLabel="Entfernen" onConfirm={() => void save(books.filter(item => item.id !== book.id))}>
          Aus dem Regal nehmen
        </ConfirmAction>
      </Actions>)}
      {books.length < 16 && images.length > 0 && audio.length > 0 && <>
        <TextInput id="book-title" labelText="Titel des Hörbuchs" value={title} maxLength={64}
          onChange={event => setTitle(event.currentTarget.value)} />
        <Select id="book-cover" labelText="Titelbild" value={cover} onChange={event => setCover(event.currentTarget.value)}>
          <SelectItem value="" text="Bild wählen" />
          {images.map(item => <SelectItem key={item.id} value={item.id} text={name(item)} />)}
        </Select>
        {urls[cover] && <img src={urls[cover]} alt="Titelbild" width="112" />}
        {chapters.map((id, index) => <Actions key={id}>
          <span>Kapitel {index + 1}</span>
          {urls[id] && <audio controls preload="none" aria-label={"Kapitel " + (index + 1)} src={urls[id]} />}
          <Button type="button" kind="secondary" onClick={() => setChapters(chapters.filter(item => item !== id))}>
            Kapitel entfernen
          </Button>
        </Actions>)}
        {chapters.length < 24 && <Select id="book-chapter" labelText="Nächstes Kapitel" value=""
          onChange={event => { if (event.currentTarget.value) setChapters([...chapters, event.currentTarget.value]); }}>
          <SelectItem value="" text="Audiodatei hinzufügen" />
          {audio.filter(item => !chapters.includes(item.id)).map(item =>
            <SelectItem key={item.id} value={item.id} text={name(item)} />)}
        </Select>}
        <Button type="button" disabled={state.isLoading || !title.trim() || !cover || !chapters.length}
          onClick={() => void save([...books, { id: crypto.randomUUID(), title: title.trim(), cover, chapters }])}>
          Ins Regal stellen
        </Button>
      </>}
      {message && <Callout role="status">{message}</Callout>}
    </Stack>
  </Panel>;
}
