import React, { useId, useMemo, useState } from "react";
import {
  Actions,
  Anchor,
  Button,
  Checkbox,
  Empty,
  Hint,
  InlineLoading,
  LoadError,
  Pagination,
} from "ui";
import { appsApi } from "ducks/appsApi";
import { dateLabel, downloadReport, type IntakeRecord } from "./intakeReportModel";
import type { IntakePreviews } from "./intakePreviews";
import IntakePreviewFrame from "./IntakePreviewFrame";
import IntakePreviewAnimation from "./IntakePreviewAnimation";
import styles from "./intakeTests.module.scss";

export function IntakePreviewImages({ previews }: { previews: IntakePreviews }) {
  const galleryId = useId();
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [onlyDetailed, setOnlyDetailed] = useState(false);
  const hasDetails = previews.frames.some((frame) => frame.mediaPipe);
  const [onlySelected, setOnlySelected] = useState(false);
  const [view, setView] = useState<"images" | "animation">("images");
  const [page, setPage] = useState(0);
  const frames = useMemo(
    () =>
      previews.frames.filter(
        (frame) =>
          (!onlySelected || frame.selectedForDeepAi) &&
          (!onlyDetailed ||
            (frame.mediaPipe?.status === "ready" &&
              (frame.mediaPipe.hands.length > 0 || frame.mediaPipe.faces.length > 0))),
      ),
    [previews.frames, onlySelected, onlyDetailed],
  );
  const background = previews.background;
  const allFrames = previews.mode === "all-frames";
  if (previews.status !== "ready" || !background)
    return <Empty compact>{previews.message || "Keine Skelettbilder verfügbar."}</Empty>;
  const pageCount = Math.max(1, Math.ceil(frames.length / 12));
  const currentPage = Math.min(page, pageCount - 1);
  return (
    <>
      <Hint>
        {allFrames ? (
          `${previews.frames.length} aufgenommene Kamerabilder als JPGs (bis zu ${Math.max(...previews.frames.map((frame) => frame.image?.width ?? 0))} Pixel breit).`
        ) : (
          <>
            {background.captureId
              ? "Gespeicherte Hintergrundaufnahme"
              : "Ein gemeinsamer JPG-Hintergrund"}{" "}
            · {background.width} × {background.height} Pixel ·{" "}
            {background.frameCount === 1
              ? "Letztes Kamerabild als Ersatz für die Langzeitbelichtung."
              : `${background.frameCount} Frames / ${(background.requestedDurationMs ?? background.durationMs) / 1000} Sekunden.`}
          </>
        )}{" "}
        Die Körperkonturen zeigen die jeweilige YOLO-Erkennung. Die Original-Szenenbilder wurden für
        DeepAI verwendet; diese Ansichten dienen der Nachvollziehbarkeit.
      </Hint>
      <Hint>
        Türkis: linke Körperseite · Orange: rechte Körperseite. Die großen Ringe markieren
        Handgelenke ohne zugeordnete Fingerpunkte.
        {hasDetails
          ? " MediaPipe ergänzt erkannte Finger, Lippen und Augen. Eindeutig zugeordnete Hände schließen direkt am Unterarm an; Gesichtskonturen ersetzen die schematische Kopfform."
          : " Finger werden nicht dargestellt."}{" "}
        Gestrichelte Verbindungen sind unsicher erkannt. Körperkontur und Kopfform ohne MediaPipe
        sind schematisch.
      </Hint>
      {!allFrames && (
        <Hint>
          Hintergrund: {dateLabel(background.firstFrameAt)} bis {dateLabel(background.lastFrameAt)}.
        </Hint>
      )}
      <Actions className={styles.toolbar}>
        <Checkbox
          id={`preview-overlay-${galleryId}`}
          labelText="Skelett-Overlay anzeigen"
          checked={showSkeleton}
          onChange={(event) => setShowSkeleton(event.target.checked)}
        />
        <Checkbox
          id={`preview-selection-${galleryId}`}
          labelText="Nur für DeepAI ausgewählte Bilder"
          checked={onlySelected}
          onChange={(event) => {
            setOnlySelected(event.target.checked);
            setPage(0);
          }}
        />
        {hasDetails && (
          <Checkbox
            id={`preview-details-${galleryId}`}
            labelText="Nur Bilder mit Finger- oder Gesichtspunkten"
            checked={onlyDetailed}
            onChange={(event) => {
              setOnlyDetailed(event.target.checked);
              setPage(0);
            }}
          />
        )}
        <Button
          type="button"
          kind="secondary"
          onClick={() =>
            downloadReport(
              `${previews.runId}-yolo.json`,
              JSON.stringify(
                {
                  ...previews,
                  background: { ...background, jpeg: undefined },
                  frames: previews.frames.map(({ image, ...frame }) => ({
                    ...frame,
                    image: image ? { width: image.width, height: image.height } : undefined,
                  })),
                },
                null,
                2,
              ),
              "application/json",
            )
          }
        >
          YOLO-Daten herunterladen
        </Button>
        {!allFrames && (
          <Anchor href={background.jpeg} download={`${previews.runId}-hintergrund.jpg`}>
            Hintergrund als JPG
          </Anchor>
        )}
      </Actions>
      <Actions className={styles.toolbar} role="group" aria-label="Darstellung der Skelettbilder">
        <Button
          type="button"
          kind={view === "images" ? "primary" : "secondary"}
          aria-pressed={view === "images"}
          onClick={() => setView("images")}
        >
          Einzelbilder
        </Button>
        <Button
          type="button"
          kind={view === "animation" ? "primary" : "secondary"}
          aria-pressed={view === "animation"}
          onClick={() => setView("animation")}
        >
          Animation
        </Button>
      </Actions>
      {view === "animation" && frames.length > 0 && (
        <IntakePreviewAnimation
          key={`${previews.runId}-${onlySelected}-${onlyDetailed}`}
          frames={frames}
          background={background}
          showSkeleton={showSkeleton}
        />
      )}
      {!frames.length && <Empty compact>Keine Bilder für diese Filterauswahl.</Empty>}
      {view === "images" && (
        <div className={styles.previewGrid}>
          {frames.slice(currentPage * 12, currentPage * 12 + 12).map((frame) => (
            <IntakePreviewFrame
              key={frame.frameIndex}
              frame={frame}
              background={background}
              showSkeleton={showSkeleton}
            />
          ))}
        </div>
      )}
      {view === "images" && pageCount > 1 && (
        <Pagination
          previousLabel="Vorherige Bilder"
          nextLabel="Weitere Bilder"
          onPrevious={currentPage > 0 ? () => setPage(currentPage - 1) : undefined}
          onNext={currentPage + 1 < pageCount ? () => setPage(currentPage + 1) : undefined}
        >
          Seite {currentPage + 1} von {pageCount} · {frames.length} Bilder
        </Pagination>
      )}
    </>
  );
}

export default function IntakePreviewGallery({
  patientId,
  entry,
  requested,
}: {
  patientId: string;
  entry: IntakeRecord;
  requested: boolean;
}) {
  const query = appsApi.useGetMedicationIntakePreviewsQuery(
    { patientId, key: entry.key },
    { skip: !entry.hasPreviews },
  );
  if (query.isLoading || query.isFetching)
    return <InlineLoading description="Skelettbilder werden geladen …" />;
  if (query.isError)
    return (
      <LoadError onReload={query.refetch}>
        Die Skelettbilder konnten nicht geladen werden.
      </LoadError>
    );
  if (!query.currentData)
    return (
      <Empty compact>
        {requested
          ? "Die Skelettbilder werden nach der Auswertung separat erzeugt und hochgeladen. Sie sind noch nicht verfügbar."
          : "Für diesen Lauf wurden keine Skelettbilder angefordert. Aktiviere die Option vor einer neuen Aufnahme in den Einstellungen zur Einnahmeerkennung."}
      </Empty>
    );
  return <IntakePreviewImages key={query.currentData.runId} previews={query.currentData} />;
}
