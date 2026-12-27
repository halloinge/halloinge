import React from "react";
import { Actions, Button, Checkbox, ConfirmAction, Panel, Select, SelectItem, Stack, TextInput } from "ui";

export type Album = { id: string; title: string; photoIds: string[]; autoPlay: boolean };
export type Review = { time: string; minutes: number; calendar: boolean; photos: boolean; greetings: boolean };
type Media = { id: string; description?: string; contentType: string };

export function GalleryOptions({ albums, review, photos, urls, onAlbums, onReview }: {
  albums: Album[]; review?: Review; photos: Media[]; urls: Record<string, string>;
  onAlbums: (next: Album[]) => void; onReview: (next?: Review) => void;
}) {
  const images = photos.filter(item => item.contentType.startsWith("image/"));
  const label = (id: string) => {
    const index = images.findIndex(item => item.id === id);
    return index < 0 ? "Bild nicht mehr verfügbar" : images[index].description || "Bild " + (index + 1);
  };
  return <Stack>
    <Panel as="section">
      <Stack>
        <h3>Tagesrückblick</h3>
        <Checkbox id="daily-review" labelText="Jeden Tag auf der Startseite anzeigen" checked={!!review}
          onChange={event => onReview(event.target.checked ? {
            time: "19:00", minutes: 10, photos: true, greetings: true, calendar: true,
          } : undefined)} />
        {review && <>
          <p>Der Rückblick berücksichtigt die Zeitzone des Geräts und pausiert in den Ruhezeiten.
            Neue Fotos und Textgrüße können auf dem Startbildschirm für andere sichtbar sein.</p>
          <Actions>
            <TextInput id="review-time" type="time" labelText="Beginn" value={review.time}
              onChange={event => onReview({ ...review, time: event.target.value })} />
            <Select id="review-minutes" labelText="Anzeigedauer" value={String(review.minutes)}
              onChange={event => onReview({ ...review, minutes: Number(event.target.value) })}>
              {[1, 5, 10, 15, 30, 60].map(m => <SelectItem key={m} value={String(m)} text={m + " Min."} />)}
            </Select>
          </Actions>
          {(["photos", "greetings", "calendar"] as const).map(key =>
            <Checkbox key={key} id={"review-" + key} checked={review[key]}
              labelText={{ photos: "Fotos von heute", greetings: "Textgrüße von heute", calendar: "Termine von heute und morgen" }[key]}
              onChange={event => onReview({ ...review, [key]: event.target.checked })} />)}
        </>}
      </Stack>
    </Panel>
    <h3>Fotoalben</h3>
    <p>Ein Bild kann in mehreren Alben stehen. Beim Entfernen bleibt es in der Familienpost.</p>
    {albums.map((album, number) => {
      const change = (patch: Partial<Album>) => onAlbums(albums.map(item =>
        item.id === album.id ? { ...album, ...patch } : item));
      const ids = album.photoIds;
      const move = (index: number, step: number) => {
        const next = [...ids];
        next.splice(index + step, 0, ...next.splice(index, 1));
        change({ photoIds: next });
      };
      return <Panel key={album.id} as="section">
        <Stack>
          <TextInput id={"album-" + album.id} value={album.title} maxLength={56} labelText={"Titel für Album " + (number + 1)}
            onChange={event => change({ title: event.target.value })} />
          <Checkbox id={"auto-" + album.id} labelText="Als Diashow abspielen" checked={album.autoPlay}
            onChange={event => change({ autoPlay: event.target.checked })} />
          {ids.map((id, i) => <Actions key={id}>
            {urls[id] && <img src={urls[id]} alt="" width="68" />}
            <span>{label(id)}</span>
            <Button type="button" kind="secondary" disabled={!i} onClick={() => move(i, -1)}>Nach vorn</Button>
            <Button type="button" kind="secondary" disabled={i === ids.length - 1} onClick={() => move(i, 1)}>Nach hinten</Button>
            <Button type="button" kind="secondary" onClick={() => change({ photoIds: ids.filter(other => other !== id) })}>Herausnehmen</Button>
          </Actions>)}
          <Select id={"add-" + album.id} labelText="Bild hinzufügen" value="" disabled={ids.length >= 200}
            onChange={event => { if (event.target.value) change({ photoIds: [...ids, event.target.value] }); }}>
            <SelectItem value="" text={images.length ? "Bild auswählen" : "Lade zuerst ein Bild hoch"} />
            {images.filter(photo => !ids.includes(photo.id)).map(photo =>
              <SelectItem key={photo.id} value={photo.id} text={label(photo.id)} />)}
          </Select>
          <ConfirmAction heading="Album entfernen?" confirmLabel="Entfernen"
            onConfirm={() => onAlbums(albums.filter(item => item.id !== album.id))}>Album entfernen</ConfirmAction>
        </Stack>
      </Panel>;
    })}
    {albums.length < 16 && <Button type="button" kind="secondary"
      onClick={() => onAlbums([...albums, { id: crypto.randomUUID(), title: "", autoPlay: false, photoIds: [] }])}>
      Album hinzufügen
    </Button>}
  </Stack>;
}
