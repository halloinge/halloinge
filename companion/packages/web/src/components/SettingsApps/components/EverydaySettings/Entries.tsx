import React, { useEffect, useState } from "react";
import { Button, Panel, Select, TextArea, TextInput } from "ui";
import { appsApi } from "ducks/appsApi";

type Step = { text: string; photoId?: string; audioId?: string; minutes?: number };
export type Entry = { title: string; steps: Step[]; ingredients?: string[] };
type Photo = { id: string; description?: string; contentType: string };

function Preview({ patientId, photoId, audio }: { patientId: string; photoId: string; audio?: boolean }) {
  const [getPhoto] = appsApi.useGetPhotoContentMutation();
  const [src, setSrc] = useState("");
  useEffect(() => {
    let active = true;
    let url = "";
    getPhoto({ patientId, photoId })
      .unwrap()
      .then((result: string) => {
        if (!active) URL.revokeObjectURL(result);
        else {
          url = result;
          setSrc(result);
        }
      })
      .catch(() => {
        if (active) setSrc("");
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [getPhoto, patientId, photoId]);
  if (src && audio) return <audio controls aria-label="Gesprochener Tipp" src={src} />;
  return src ? <img className="max-h-40 rounded-lg" src={src} alt="Ausgewähltes Schrittbild" /> : null;
}

type Props = { patientId: string; entries: Entry[]; kitchen: boolean; change: (entries: Entry[]) => void };
export default function Entries({ patientId, entries, kitchen, change }: Props) {
  const photos = appsApi.useGetPhotosQuery({ patientId });
  const images: Photo[] = (photos.currentData ?? []).filter((p: Photo) => p.contentType?.startsWith("image/"));
  const recordings: Photo[] = (photos.currentData ?? []).filter((p: Photo) => p.contentType?.startsWith("audio/"));
  const label = kitchen ? "Rezept" : "Anleitung";
  return (
    <>
      <p>
        {kitchen
          ? "Sprachtipps kannst du im Fotoalbum aufnehmen. Für die Zutatenübernahme am Gerät gib im App-Store die Einkaufsliste frei."
          : "Jeden Schritt kurz beschreiben."}{" "}
        Bilder lassen sich vorab ins Fotoalbum laden.
      </p>
      <p>Wer am Gerät „Vorlesen“ wählt, sendet den Text des aktuellen Schritts zur Sprachausgabe an OpenAI.</p>
      {entries.map((entry, index) => {
        const update = (patch: Partial<Entry>) =>
          change(entries.map((item, i) => (i === index ? { ...item, ...patch } : item)));
        return (
          <Panel key={index} className="grid gap-5">
            <TextInput
              labelText={label + " " + (index + 1)}
              value={entry.title}
              maxLength={64}
              onChange={(event) => update({ title: event.target.value })}
            />
            {kitchen && (
              <TextArea
                labelText="Zutaten (eine pro Zeile, bis zu 24)"
                rows={4}
                placeholder={"2 Äpfel\n1 EL Zucker"}
                value={entry.ingredients?.join("\n") ?? ""}
                onChange={(event) => update({ ingredients: event.target.value.split("\n") })}
              />
            )}
            {entry.steps.map((step, position) => {
              const edit = (patch: Partial<Step>) =>
                update({ steps: entry.steps.map((item, i) => (i === position ? { ...item, ...patch } : item)) });
              return (
                <div key={position} className="grid gap-3 border-t pt-4">
                  <TextArea
                    rows={3}
                    labelText={"Schritt " + (position + 1)}
                    value={step.text}
                    maxLength={260}
                    onChange={(event) => edit({ text: event.target.value })}
                  />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Select
                      labelText="Bild aus dem Fotoalbum"
                      value={step.photoId ?? ""}
                      onChange={(event) => edit({ photoId: event.target.value || undefined })}
                    >
                      <option value="">Ohne Foto</option>
                      {step.photoId && !images.some((img) => img.id === step.photoId) && (
                        <option value={step.photoId}>Foto nicht verfügbar</option>
                      )}
                      {images.map((image, i) => (
                        <option key={image.id} value={image.id}>
                          {image.description || "Foto " + (i + 1)}
                        </option>
                      ))}
                    </Select>
                    {kitchen && (
                      <TextInput
                        labelText="Timer in Minuten (optional)"
                        type="number"
                        min={1}
                        max={180}
                        value={step.minutes ?? ""}
                        onChange={(event) =>
                          edit({ minutes: event.target.value ? Number(event.target.value) : undefined })
                        }
                      />
                    )}
                  </div>
                  {step.photoId && <Preview key={step.photoId} patientId={patientId} photoId={step.photoId} />}
                  {kitchen && (
                    <Select
                      labelText="Gesprochener Tipp aus dem Fotoalbum"
                      value={step.audioId ?? ""}
                      onChange={(event) => edit({ audioId: event.target.value || undefined })}
                    >
                      <option value="">Ohne Sprachtipp</option>
                      {step.audioId && !recordings.some((audio) => audio.id === step.audioId) && (
                        <option value={step.audioId}>Aufnahme nicht verfügbar</option>
                      )}
                      {recordings.map((audio, i) => (
                        <option key={audio.id} value={audio.id}>
                          {audio.description || "Sprachnachricht " + (i + 1)}
                        </option>
                      ))}
                    </Select>
                  )}
                  {kitchen && step.audioId && (
                    <Preview key={step.audioId} patientId={patientId} photoId={step.audioId} audio />
                  )}
                  {entry.steps.length > 1 && (
                    <Button
                      kind="secondary"
                      small
                      onClick={() => update({ steps: entry.steps.filter((_, i) => i !== position) })}
                    >
                      Schritt entfernen
                    </Button>
                  )}
                </div>
              );
            })}
            <div className="flex flex-wrap gap-3">
              <Button
                kind="secondary"
                disabled={entry.steps.length >= 24}
                onClick={() => update({ steps: [...entry.steps, { text: "" }] })}
              >
                Schritt hinzufügen
              </Button>
              <Button kind="secondary" onClick={() => change(entries.filter((_, i) => i !== index))}>
                {label} entfernen
              </Button>
            </div>
          </Panel>
        );
      })}
      <Button
        disabled={entries.length >= 16}
        onClick={() => change([...entries, { title: "", steps: [{ text: "" }] }])}
      >
        {label} hinzufügen
      </Button>
    </>
  );
}
