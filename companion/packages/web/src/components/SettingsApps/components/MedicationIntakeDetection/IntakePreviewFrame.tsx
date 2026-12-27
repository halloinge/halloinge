import { Anchor, Panel, Tag, Tooltip } from "ui";
import React from "react";
import { AppIcon } from "ui/AppIcon";
import { IconCircleCheck, IconCircleMinus, IconClock } from "@tabler/icons-react";
import { dateLabel, metric } from "./intakeReportModel";
import type { IntakePreviews } from "./intakePreviews";
import PreviewSkeleton from "./PreviewSkeleton";
import styles from "./intakeTests.module.scss";

export default function IntakePreviewFrame({
  frame,
  background,
  showSkeleton = true,
}: {
  showSkeleton?: boolean;
  frame: IntakePreviews["frames"][number];
  background: NonNullable<IntakePreviews["background"]>;
}) {
  const image = frame.image ?? background;
  const deepAiStatus = frame.selectedForDeepAi
    ? "Für DeepAI ausgewählt"
    : "Nicht für DeepAI ausgewählt";
  return (
    <Panel as="figure" className={styles.previewCard}>
      <div className={styles.previewVisual}>
        <img
          src={image.jpeg}
          width={image.width}
          height={image.height}
          alt={`Bild ${frame.frameIndex + 1}: ${frame.image ? "Aufgenommenes Kamerabild" : "Hintergrund"} ${showSkeleton ? "mit" : "ohne"} Skelett-Overlay`}
        />
        {showSkeleton && (
          <svg viewBox={`0 0 ${image.width} ${image.height}`} aria-hidden="true">
            <PreviewSkeleton detections={frame.detections} details={frame.mediaPipe} />
          </svg>
        )}
        {(frame.selectedForDeepAi || frame.relevance !== null || frame.quality !== null) && (
          <div className={styles.previewScores}>
            <span>
              Relevanz {metric(frame.relevance === null ? null : frame.relevance * 100, " %")}
            </span>
            <span>
              Bildqualität {metric(frame.quality === null ? null : frame.quality * 100, " %")}
            </span>
          </div>
        )}
      </div>
      <figcaption>
        <div className={styles.previewHeading}>
          <Tooltip content={dateLabel(frame.capturedAt)}>
            <strong className={styles.previewTimestamp} tabIndex={0}>
              Bild {frame.frameIndex + 1} <AppIcon icon={IconClock} />
            </strong>
          </Tooltip>
          <Tag type={frame.selectedForDeepAi ? "success" : "warning"}>
            <span title={deepAiStatus} aria-label={deepAiStatus}>
              <AppIcon icon={frame.selectedForDeepAi ? IconCircleCheck : IconCircleMinus} /> DeepAI
            </span>
          </Tag>
        </div>
        {frame.image && (
          <Anchor href={frame.image.jpeg} download={`frame-${frame.frameIndex + 1}.jpg`}>
            Bild als JPG herunterladen
          </Anchor>
        )}
        <p>{frame.selectionReason}</p>
        {frame.mediaPipe && (
          <small>
            {frame.mediaPipe.status === "skipped"
              ? "MediaPipe: nicht verarbeitet (Bildauswahl oder vorzeitiges Ende)."
              : frame.mediaPipe.status === "unavailable"
                ? "MediaPipe: Details konnten nicht geladen werden."
                : !frame.mediaPipe.hands.length && !frame.mediaPipe.faces.length
                  ? "MediaPipe: keine Hände oder Gesichtsdetails erkannt."
                  : `MediaPipe: ${frame.mediaPipe.hands.length} ${frame.mediaPipe.hands.length === 1 ? "Hand" : "Hände"} · ${frame.mediaPipe.faces.length} ${frame.mediaPipe.faces.length === 1 ? "Gesicht" : "Gesichter"}`}
          </small>
        )}
        {!frame.detections.some((d) => d.keypoints.some((p) => p && p.confidence >= 0.3)) && (
          <small>Für diesen Frame liegt kein darstellbares YOLO-Skelett vor.</small>
        )}
      </figcaption>
    </Panel>
  );
}
