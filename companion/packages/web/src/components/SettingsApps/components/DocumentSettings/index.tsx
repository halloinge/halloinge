import AppSettingsPanel from "components/SettingsApps/AppSettingsPanel";
import React, { useEffect, useRef, useState } from "react";
import {
  Actions,
  Anchor,
  Button,
  Callout,
  ConfirmAction,
  Empty,
  InlineLoading,
  LoadError,
  Pagination,
  Panel,
  Stack,
  TextArea,
  TextInput,
} from "ui";
import { appsApi } from "ducks/appsApi";
import styles from "./documents.module.scss";
type Scan = {
  id: string;
  title: string;
  text: string;
  size: number;
  createdAt: string;
};
export default function DocumentSettings({ patient }: { patient: { id: string } }) {
  const [before, setBefore] = useState<string | undefined>();
  const { data, isLoading, isError, refetch } = appsApi.useGetDocumentScansQuery(
    { patientId: patient.id, before },
    { pollingInterval: 15000 },
  );
  const [getContent] = appsApi.useGetDocumentScanContentMutation();
  const [update] = appsApi.useUpdateDocumentScanMutation();
  const [remove] = appsApi.useDeleteDocumentScanMutation();
  const [selected, setSelected] = useState<Scan | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [imageUrl, setImageUrl] = useState("");
  const [title, setTitle] = useState(""),
    [text, setText] = useState("");
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const generation = useRef(0),
    url = useRef("");
  useEffect(
    () => () => {
      generation.current++;
      URL.revokeObjectURL(url.current);
    },
    [],
  );
  const open = (scan: Scan) => {
    setSelected(scan);
    setTitle(scan.title);
    setText(scan.text);
    setMessage("");
    setFailed(false);
    void loadPreview(scan);
  };
  const loadPreview = async (scan: Scan) => {
    const current = ++generation.current;
    setPreviewFailed(false);
    setImageUrl("");
    URL.revokeObjectURL(url.current);
    url.current = "";
    try {
      const blob = await getContent({
        patientId: patient.id,
        scanId: scan.id,
      }).unwrap();
      if (current !== generation.current) return;
      url.current = URL.createObjectURL(blob);
      setImageUrl(url.current);
    } catch {
      if (current !== generation.current) return;
      setPreviewFailed(true);
    }
  };
  const save = async () => {
    if (!selected || busy || !title.trim()) return;
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      const result = await update({
        patientId: patient.id,
        scanId: selected.id,
        title,
        text,
      }).unwrap();
      setSelected(result);
      setMessage("Änderungen gespeichert.");
    } catch {
      setFailed(true);
      setMessage("Die Änderungen konnten nicht gespeichert werden. Bitte erneut versuchen.");
    } finally {
      setBusy(false);
    }
  };
  const deleteSelected = async () => {
    if (!selected || busy) return;
    setBusy(true);
    setFailed(false);
    setMessage("");
    try {
      await remove({ patientId: patient.id, scanId: selected.id }).unwrap();
      generation.current++;
      setSelected(null);
      URL.revokeObjectURL(url.current);
      url.current = "";
      setImageUrl("");
      setMessage("Dokument gelöscht.");
    } catch {
      setFailed(true);
      setMessage("Das Dokument konnte nicht gelöscht werden.");
    } finally {
      setBusy(false);
    }
  };
  const downloadText = () => {
    const objectUrl = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = `scan-${selected?.id}.txt`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  };
  return (
    <AppSettingsPanel title="Dokumente & Scans">
      <Stack>
        <p>
          Am Gerät „Scannen“ öffnen, das Dokument aufnehmen und „Online speichern“ wählen. Neue
          Scans erscheinen hier automatisch. Erkannter Text kann geprüft, korrigiert und
          weiterverwendet werden.
        </p>
        <Button onClick={() => refetch()}>Aktualisieren</Button>
        {isLoading && <InlineLoading description="Dokumente werden geladen …" />}
        {isError && (
          <LoadError onReload={() => refetch()}>
            Dokumente konnten nicht geladen werden. Bitte erneut versuchen.
          </LoadError>
        )}
        {message && <Callout kind={failed ? "error" : "success"}>{message}</Callout>}
        <div className={styles.layout}>
          <nav aria-label="Gescannte Dokumente" className={styles.list}>
            {!isLoading && !isError && !data?.results?.length && (
              <Empty compact>Noch keine Dokumente auf dieser Seite.</Empty>
            )}
            {(data?.results || []).map((scan: Scan) => (
              <Button
                kind="secondary"
                key={scan.id}
                type="button"
                disabled={busy}
                aria-current={selected?.id === scan.id ? "true" : undefined}
                onClick={() => open(scan)}
              >
                <strong>{scan.title}</strong>
                <span>
                  {new Date(scan.createdAt).toLocaleString("de-DE")} ·{" "}
                  {Math.round(scan.size / 1024)} KB
                </span>
              </Button>
            ))}
            <Pagination
              previousLabel="Neueste Dokumente"
              nextLabel="Ältere Dokumente"
              onPrevious={before ? () => setBefore(undefined) : undefined}
              onNext={data?.nextCursor ? () => setBefore(data.nextCursor) : undefined}
            />
          </nav>
          {selected && (
            <Panel className={styles.detail}>
              <TextInput
                id="scan-title"
                labelText="Titel"
                value={title}
                maxLength={160}
                disabled={busy}
                onChange={(event) => setTitle(event.target.value)}
              />
              {imageUrl ? (
                <>
                  <Anchor href={imageUrl} target="_blank" rel="noreferrer">
                    <img className={styles.image} src={imageUrl} alt={selected.title} />
                  </Anchor>
                  <Anchor href={imageUrl} download={`scan-${selected.id}.jpg`}>
                    Originalbild herunterladen
                  </Anchor>
                </>
              ) : previewFailed ? (
                <LoadError onReload={() => void loadPreview(selected)}>
                  Die Dokumentvorschau konnte nicht geladen werden.
                </LoadError>
              ) : (
                <InlineLoading description="Vorschau wird geladen …" />
              )}
              <TextArea
                id="scan-text"
                labelText="Erkannter Text – bitte mit dem Original vergleichen"
                value={text}
                rows={12}
                maxLength={30000}
                disabled={busy}
                onChange={(event) => setText(event.target.value)}
              />
              <Actions>
                <Button disabled={busy || !title.trim()} onClick={() => void save()}>
                  Änderungen speichern
                </Button>
                <Button kind="secondary" disabled={!text} onClick={downloadText}>
                  Text herunterladen
                </Button>
                <Button
                  kind="secondary"
                  disabled={!text}
                  onClick={() =>
                    void navigator.clipboard.writeText(text).then(
                      () => {
                        setFailed(false);
                        setMessage("Text kopiert.");
                      },
                      () => {
                        setFailed(true);
                        setMessage("Kopieren ist nicht verfügbar. Lade den Text herunter.");
                      },
                    )
                  }
                >
                  Text kopieren
                </Button>
                <ConfirmAction
                  disabled={busy}
                  onConfirm={() => void deleteSelected()}
                  kind="danger--secondary"
                  heading={`„${selected.title}“ endgültig löschen?`}
                  confirmLabel="Löschen"
                >
                  Dokument löschen
                </ConfirmAction>
              </Actions>
            </Panel>
          )}
        </div>
      </Stack>
    </AppSettingsPanel>
  );
}
