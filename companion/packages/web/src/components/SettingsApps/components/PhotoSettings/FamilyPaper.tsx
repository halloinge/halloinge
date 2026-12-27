import React, { useState } from "react";
import { createPortal } from "react-dom";
import { appsApi } from "ducks/appsApi";
import { Actions, Button, Callout, ConfirmAction, Panel, Select, TextArea, TextInput } from "ui";
import styles from "./familyPaper.module.scss";

type Page = { headline: string; text: string; photoId?: string };
type Issue = { pages: Page[] };
type State = { revision: number; draft: Issue | null; published: Issue | null };
type Photo = { id: string; contentType: string; description?: string };
type Props = { patientId: string; photos: Photo[]; urls: Record<string, string> };
const blank = (): Page => ({ headline: "", text: "" });

function Pages({ issue, urls }: { issue: Issue; urls: Props["urls"] }) {
  return <>{issue.pages.map(({ headline, text, photoId }, index) => (
    <article key={index}>
      <small>Familienzeitung · {index + 1} von {issue.pages.length}</small>
      <h3>{headline}</h3>
      {photoId && urls[photoId] && <img src={urls[photoId]} alt="" />}
      <p>{text}</p>
    </article>
  ))}</>;
}

export default function FamilyPaper({ patientId, photos, urls }: Props) {
  const query = appsApi.useGetFamilyPaperQuery({ patientId }, { pollingInterval: 30000, refetchOnFocus: true });
  const [send, { isLoading }] = appsApi.useUpdateFamilyPaperMutation();
  const [local, setLocal] = useState<{ issue: Issue; revision: number } | null>(null);
  const [preview, setPreview] = useState<"draft" | "published" | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const state = query.currentData as State | undefined;
  if (!state) return query.isError
    ? <Callout kind="error">Die Ausgabe ist nicht verfügbar. <Button type="button" onClick={query.refetch}>Erneut versuchen</Button></Callout>
    : <p role="status">Die Familienzeitung wird geladen …</p>;
  const images = photos.filter(photo => photo.contentType.startsWith("image/"));
  const issue = local?.issue ?? state.draft ?? { pages: [blank()] };
  const revision = local?.revision ?? state.revision;
  const conflict = revision !== state.revision;
  const invalid = issue.pages.some(p => !p.headline.trim() || !p.text.trim() || (p.photoId && !urls[p.photoId]));
  const shown = preview === "draft" ? issue : preview === "published" ? state.published : null;
  const busy = isLoading || query.isFetching;
  const edit = (pages: Page[]) => {
    setLocal({ revision, issue: { pages } });
    setNotice("");
    setError("");
  };
  const change = (i: number, patch: Partial<Page>) => edit(issue.pages.map((p, index) => index === i ? { ...p, ...patch } : p));
  const persist = async (action: "save" | "publish" | "discard" | "withdraw") => {
    if (busy || conflict) return;
    setError("");
    setNotice("");
    try {
      await send({ patientId, revision, action, ...(["save", "publish"].includes(action) && { issue }) }).unwrap();
      setLocal(null);
      setPreview(null);
      setNotice({
        save: "Der gemeinsame Entwurf ist gespeichert.",
        publish: "Die Ausgabe erscheint beim nächsten Laden am Anfang des Fotoalbums.",
        discard: "Der Entwurf ist gelöscht.",
        withdraw: "Die Ausgabe wird beim nächsten Laden vom Gerät entfernt.",
      }[action]);
    } catch {
      setError("Speichern fehlgeschlagen. Prüfe die Fotos und die aktuelle Ausgabe und versuche es erneut.");
    }
  };
  return <Panel as="section" className={styles.editor}>
    <p>Bis zu zwölf Beiträge pro Ausgabe. Der erste Beitrag bildet die Titelseite. Die Fotos im Album sind bereits auf dem Gerät sichtbar. Neue Texte bleiben bis zum Teilen im gemeinsamen Entwurf.</p>
    {notice && <Callout role="status" kind="success">{notice}</Callout>}
    {error && <Callout role="alert" kind="error">{error}</Callout>}
    {conflict && <Callout role="alert">Jemand hat die Zeitung geändert. Kopiere eigene Texte vor dem Neuladen.
      <Button type="button" onClick={() => { setLocal(null); setPreview(null); setError(""); }}>Aktuellen Stand laden</Button>
    </Callout>}
    {shown ? <>
      <h3>{preview === "draft" ? "Vorschau" : "Geteilte Ausgabe"}</h3>
      <div className={styles.preview}><Pages issue={shown} urls={urls} /></div>
      {createPortal(<div className={styles.print}><Pages issue={shown} urls={urls} /></div>, document.body)}
      <Actions>
        <Button type="button" disabled={busy} onClick={() => setPreview(null)}>Zurück zum Entwurf</Button>
        <Button type="button" onClick={() => window.print()}>In großer Schrift drucken</Button>
        {preview === "draft" ? <Button type="button" kind="primary" disabled={busy || invalid || conflict} onClick={() => void persist("publish")}>
          {state.published ? "Geteilte Ausgabe ersetzen" : "Mit dem Tablet teilen"}
        </Button> : <ConfirmAction disabled={busy || conflict}
          heading="Ausgabe zurückziehen?" confirmLabel="Zurückziehen"
          description="Die Ausgabe verschwindet vom Gerät. Ungespeicherte Eingaben gehen verloren."
          onConfirm={() => void persist("withdraw")}>Ausgabe zurückziehen</ConfirmAction>}
      </Actions>
    </> : <>
      {state.published && <Button type="button" disabled={busy} onClick={() => setPreview("published")}>Geteilte Ausgabe ansehen und drucken</Button>}
      {issue.pages.map((page, i) => <fieldset disabled={busy} key={i}>
        <legend>{i ? "Seite " + (i + 1) : "Titelseite"}</legend>
        <TextInput id={"paper-title-" + i} labelText="Überschrift" maxLength={36} value={page.headline}
          onChange={event => change(i, { headline: event.currentTarget.value })} />
        <TextArea id={"paper-copy-" + i} labelText="Beitrag" maxLength={130} value={page.text}
          helperText={page.text.length + " von 130 Zeichen"}
          onChange={event => change(i, { text: event.currentTarget.value })} />
        <Select id={"paper-photo-" + i} labelText="Foto aus dem Album" value={page.photoId || ""}
          onChange={event => change(i, { photoId: event.currentTarget.value || undefined })}>
          <option value="">Ohne Foto</option>
          {page.photoId && !images.some(photo => photo.id === page.photoId) && <option value={page.photoId}>Foto fehlt</option>}
          {images.map((photo, index) => <option key={photo.id} value={photo.id}>{index + 1} · {photo.description || "Foto"}</option>)}
        </Select>
        {page.photoId && (urls[page.photoId] ? <img alt="Ausgewähltes Foto" src={urls[page.photoId]} />
          : <p role="status">Foto nicht verfügbar. Warte kurz oder wähle ein anderes Foto.</p>)}
        <Actions>
          {i > 0 && <Button type="button" onClick={() => edit([page, ...issue.pages.filter((_, n) => n !== i)])}>Auf die Titelseite</Button>}
          {issue.pages.length > 1 && <Button type="button" onClick={() => edit(issue.pages.filter((_, n) => n !== i))}>Seite entfernen</Button>}
        </Actions>
      </fieldset>)}
      <Actions>
        {issue.pages.length < 12 && <Button type="button" disabled={busy} onClick={() => edit([...issue.pages, blank()])}>Beitrag hinzufügen</Button>}
        <Button type="button" disabled={busy || invalid || conflict} onClick={() => void persist("save")}>Entwurf speichern</Button>
        <Button type="button" disabled={busy || invalid || conflict} kind="primary"
          onClick={() => { setLocal({ issue, revision }); setPreview("draft"); }}>Vorschau vor dem Teilen</Button>
        {state.draft && <ConfirmAction disabled={busy || conflict}
          heading="Entwurf löschen?" confirmLabel="Löschen"
          description="Der gemeinsame Entwurf wird für alle gelöscht."
          onConfirm={() => void persist("discard")}>Entwurf löschen</ConfirmAction>}
      </Actions>
    </>}
  </Panel>;
}
