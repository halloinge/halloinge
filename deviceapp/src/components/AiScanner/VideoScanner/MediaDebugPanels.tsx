import React from "react";
import { Button, InlineLoading, NativeSelect, ScreenState } from "@/components/DeviceUI";
import {
  IconEye,
  IconEyeOff,
  IconLoader2,
  IconPower,
  IconVideo,
  IconWand,
} from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import { useGlobal } from "../../Wrapper/GlobalProvider";
import styles from "./videoScan.module.scss";
import { IntakeFrameScore } from "./videoScan.intakeFrames";
import {
  BODY_SKELETON,
  CONF_THRESH,
  getSegmentColor,
  KEYPOINT_NAMES,
  LINE_CONF_THRESH,
} from "./videoScan.shared";

type Props = {
  variant: "analysis" | "camera";
  aiResult: any;
  recordings: any[];
  selectedDeepAiFrameIndices: number[];
  intakeFrameScores: IntakeFrameScore[];
  anonymize: boolean;
  longExposureDataUrl: string | null;
  longExposurePreviewUrl: string | null;
  anonymizedImagesLoading: boolean;
  anonymizedImages: string[];
  croppedRecordings: any[];
  scanError?: boolean;
  loading: boolean;
  cameraEnabled: boolean;
  scannerDimensions: any;
  naturalWidthScale: number;
  naturalHeightScale: number;
  videoInputDevices: any[];
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  longCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  onToggleAnonymize: () => void;
  onGenerateAnonymizedImages: () => void;
  onChangeDevice: (event: React.ChangeEvent<HTMLSelectElement>) => void;
  onEnableCamera: () => void;
  onDisableCamera: () => void;
};

type DetectionOverlayProps = {
  detections?: any[];
  anonymize: boolean;
  naturalWidthScale: number;
  naturalHeightScale: number;
};

export function DetectionOverlay({
  detections,
  anonymize,
  naturalWidthScale,
  naturalHeightScale,
}: DetectionOverlayProps) {
  return (
    <div className={styles.overlayYolo}>
      {(detections || []).map((det: any, i: number) => {
        if (!det?.box) return null;
        const { x1, y1, x2, y2 } = det.box;
        const left = `${(x1 / naturalWidthScale) * 100}%`;
        const top = `${(y1 / naturalHeightScale) * 100}%`;
        const width = `${((x2 - x1) / naturalWidthScale) * 100}%`;
        const height = `${((y2 - y1) / naturalHeightScale) * 100}%`;
        const boxStyle = { left, top, width, height };

        return (
          <React.Fragment key={i}>
            <svg
              viewBox={`0 0 ${naturalWidthScale} ${naturalHeightScale}`}
            >
              {BODY_SKELETON.map(([a, b], sidx) => {
                const pA = det.keypoints?.[a];
                const pB = det.keypoints?.[b];
                if (!pA || !pB) return null;
                if (
                  pA.confidence < LINE_CONF_THRESH ||
                  pB.confidence < LINE_CONF_THRESH
                ) {
                  return null;
                }

                const avgC = (pA.confidence + pB.confidence) / 2;
                return (
                  <line
                    key={`sk-${sidx}`}
                    x1={pA.x}
                    y1={pA.y}
                    x2={pB.x}
                    y2={pB.y}
                    stroke={anonymize ? "white" : getSegmentColor(a, b)}
                    strokeWidth={anonymize ? 6 + avgC * 6 : 2 + avgC * 2}
                    strokeOpacity={
                      anonymize ? 0.85 + avgC * 0.15 : 0.5 + avgC * 0.5
                    }
                    strokeLinecap="round"
                  />
                );
              })}

              {anonymize ? (
                <AnonymizedHead det={det} />
              ) : (
                <>
                  {(det.keypoints || [])
                    .filter(
                      (kp: any) => kp.confidence > CONF_THRESH && (kp.x || kp.y)
                    )
                    .map((kp: any, idx: number) => {
                      const isWrist = idx === 9 || idx === 10;
                      const baseR = 3 + kp.confidence * 2;
                      const r = isWrist ? baseR * 1.5 : baseR;
                      const fill = isWrist ? "orange" : "red";

                      return (
                        <circle
                          key={idx}
                          cx={kp.x}
                          cy={kp.y}
                          r={r}
                          fill={fill}
                        />
                      );
                    })}

                  {det.keypoints?.map((kp: any, idx: number) => (
                    <text
                      key={`lbl-${idx}`}
                      x={kp.x + 2}
                      y={kp.y - 2}
                      fontSize="8"
                      fill="white"
                      stroke="black"
                      strokeWidth="0.2"
                    >
                      {KEYPOINT_NAMES[idx] ?? idx}
                    </text>
                  ))}
                </>
              )}
            </svg>

            {!anonymize && (
              <div className={styles.box} style={boxStyle}>
                <span className={styles.label}>
                  {det.class_name}: {Math.round(det.confidence * 100)}%
                </span>
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

function AnonymizedHead({ det }: { det: any }) {
  const headPoints = [0, 1, 2, 3, 4]
    .map((idx) => det.keypoints[idx])
    .filter((kp) => kp && kp.confidence > CONF_THRESH && (kp.x || kp.y));

  if (!headPoints.length) {
    return null;
  }

  const sum = headPoints.reduce(
    (acc: any, kp: any) => ({
      x: acc.x + kp.x,
      y: acc.y + kp.y,
      confidence: acc.confidence + kp.confidence,
    }),
    { x: 0, y: 0, confidence: 0 }
  );
  const count = headPoints.length;
  const midX = sum.x / count;
  const midY = sum.y / count;
  const avgC = sum.confidence / count;

  const leftEye = det.keypoints?.[1];
  const rightEye = det.keypoints?.[2];
  const leftEar = det.keypoints?.[3];
  const rightEar = det.keypoints?.[4];
  const leftShoulder = det.keypoints?.[5];
  const rightShoulder = det.keypoints?.[6];

  const pointDistance = (a: any, b: any) => {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
  };

  const clamp = (value: number, min: number, max: number) =>
    Math.max(min, Math.min(max, value));

  let headRadius = 26;
  if (leftEar?.confidence > CONF_THRESH && rightEar?.confidence > CONF_THRESH) {
    headRadius = clamp(pointDistance(leftEar, rightEar) * 0.7, 18, 60);
  } else if (
    leftShoulder?.confidence > CONF_THRESH &&
    rightShoulder?.confidence > CONF_THRESH
  ) {
    headRadius = clamp(
      pointDistance(leftShoulder, rightShoulder) * 0.45,
      18,
      60
    );
  }

  const eyeRadius = 5 + avgC * 3;
  const earRadius = 3.5 + avgC * 2;

  return (
    <g opacity={0.95}>
      <circle
        cx={midX}
        cy={midY}
        r={headRadius}
        fill="white"
        fillOpacity={1}
        stroke="white"
        strokeWidth={4}
      />
      {leftEar?.confidence > CONF_THRESH && (
        <circle
          cx={leftEar.x}
          cy={leftEar.y}
          r={earRadius}
          fill="white"
          fillOpacity={0.85}
        />
      )}
      {rightEar?.confidence > CONF_THRESH && (
        <circle
          cx={rightEar.x}
          cy={rightEar.y}
          r={earRadius}
          fill="white"
          fillOpacity={0.85}
        />
      )}
      {leftEye?.confidence > CONF_THRESH && (
        <circle
          cx={leftEye.x}
          cy={leftEye.y}
          r={eyeRadius}
          fill="black"
          fillOpacity={0.95}
        />
      )}
      {rightEye?.confidence > CONF_THRESH && (
        <circle
          cx={rightEye.x}
          cy={rightEye.y}
          r={eyeRadius}
          fill="black"
          fillOpacity={0.95}
        />
      )}
    </g>
  );
}

export default function MediaDebugPanels({
  variant,
  aiResult,
  recordings,
  selectedDeepAiFrameIndices,
  intakeFrameScores,
  anonymize,
  longExposureDataUrl,
  longExposurePreviewUrl,
  anonymizedImagesLoading,
  anonymizedImages,
  croppedRecordings,
  scanError,
  loading,
  cameraEnabled,
  scannerDimensions,
  naturalWidthScale,
  naturalHeightScale,
  videoInputDevices,
  videoRef,
  onToggleAnonymize,
  onGenerateAnonymizedImages,
  onChangeDevice,
  onEnableCamera,
  onDisableCamera,
}: Props) {
  const { globalSettings } = useGlobal();
  const cameraPreviewVideoRef = React.useRef<HTMLVideoElement>(null);
  const lowPerformanceMode = Boolean(globalSettings?.lowPerformanceMode);
  const showAnalysisSections = variant === "analysis";
  const showCameraSections = variant === "camera";
  const selectedDeepAiFrameSet = new Set(selectedDeepAiFrameIndices);
  const intakeFrameScoresByIndex = new Map(
    intakeFrameScores.map((score) => [score.frameIndex, score])
  );
  const cameraControls = showCameraSections ? (
    <div className={styles.toolbar}>
      <Button
        onClick={onEnableCamera}
        disabled={loading || cameraEnabled}
        icon={<AppIcon icon={IconVideo} />}
      >
        Kamera aktivieren
      </Button>
      <Button
        onClick={onDisableCamera}
        disabled={!cameraEnabled}
        icon={<AppIcon icon={IconPower} />}
      >
        Kamera deaktivieren
      </Button>
      {videoInputDevices.length > 1 &&
        scannerDimensions?.facingMode !== "environment" && (
          <NativeSelect
            onChange={onChangeDevice}
            value={scannerDimensions.deviceId}
          >
            {videoInputDevices.map((device: any, index: number) => (
              <option key={index} value={device.deviceId}>
                {device.label}
              </option>
            ))}
          </NativeSelect>
        )}
    </div>
  ) : null;

  React.useEffect(() => {
    if (!showCameraSections) return;

    const processingVideo = videoRef.current;
    const previewVideo = cameraPreviewVideoRef.current;
    if (!processingVideo || !previewVideo) return;

    previewVideo.srcObject = processingVideo.srcObject;
    if (previewVideo.srcObject) {
      void previewVideo.play().catch(() => undefined);
    }

    return () => {
      previewVideo.srcObject = null;
    };
  }, [
    loading,
    scannerDimensions.height,
    scannerDimensions.width,
    showCameraSections,
    videoRef,
  ]);

  if (lowPerformanceMode) {
    return (
      <>
        {showAnalysisSections ? (
          <div className={styles.imageDebug}>
            <h3>Preview Sparmodus</h3>
            <div className={styles.performanceNote}>
              Video-, Kamera-, Long-Exposure- sowie Bild- und Crop-Vorschauen
              sind deaktiviert.
            </div>
          </div>
        ) : null}
        {showCameraSections ? (
          <>
            {cameraControls}
            <div className={styles.imageDebug}>
              <div className={styles.performanceNote}>
                Kamera-Vorschau ist im Sparmodus deaktiviert.
              </div>
            </div>
          </>
        ) : null}
      </>
    );
  }

  return (
    <>
      {showAnalysisSections ? (
        <div className={styles.imageDebug}>
          <div className={styles.imageDebugHeader}>
            <h3>Image Analysis (fast)</h3>
            {selectedDeepAiFrameIndices.length > 0 && (
              <div className={styles.selectionSummary}>
                {selectedDeepAiFrameIndices.length} frames selected for DeepAI
              </div>
            )}
            <Button
              onClick={onToggleAnonymize}
              icon={
                anonymize ? (
                  <AppIcon icon={IconEyeOff} />
                ) : (
                  <AppIcon icon={IconEye} />
                )
              }
            >
              anonymize
            </Button>
          </div>
          {aiResult?.analysis ? (
            <div className={styles.imageDebugResults}>
              {recordings.map((image: any, k: number) => (
                <div
                  key={k}
                  className={`${styles.imageWrapper} ${
                    selectedDeepAiFrameSet.has(k)
                      ? styles.imageWrapperSelected
                      : ""
                  }`}
                >
                  <img
                    src={
                      anonymize && longExposureDataUrl
                        ? longExposureDataUrl
                        : image
                    }
                    alt={`frame-${k}`}
                  />
                  {selectedDeepAiFrameSet.has(k) && (
                    <div className={styles.selectedBadge}>DeepAI</div>
                  )}
                  <DetectionOverlay
                    detections={aiResult.analysis[k]?.detections}
                    anonymize={anonymize}
                    naturalWidthScale={naturalWidthScale}
                    naturalHeightScale={naturalHeightScale}
                  />
                  {intakeFrameScoresByIndex.has(k) && (
                    <div className={styles.frameDebug}>
                      <div>#{k}</div>
                      <div>
                        score:{" "}
                        {intakeFrameScoresByIndex.get(k)?.score.toFixed(1)}
                      </div>
                      <div>
                        spatial:{" "}
                        {intakeFrameScoresByIndex
                          .get(k)
                          ?.spatialScore.toFixed(1)}
                      </div>
                      <div>
                        temporal:{" "}
                        {intakeFrameScoresByIndex
                          .get(k)
                          ?.temporalScore.toFixed(1)}
                      </div>
                      <div>
                        phase: {intakeFrameScoresByIndex.get(k)?.temporalPhase}
                      </div>
                      <div>
                        sequence:{" "}
                        {(
                          (intakeFrameScoresByIndex.get(k)
                            ?.sequenceCompleteness || 0) * 100
                        ).toFixed(0)}
                        %
                      </div>
                      <div>
                        close:{" "}
                        {intakeFrameScoresByIndex.get(k)?.closeness.toFixed(2)}
                      </div>
                      <div>
                        dist:{" "}
                        {intakeFrameScoresByIndex.get(k)?.handDistance == null
                          ? "n/a"
                          : intakeFrameScoresByIndex
                              .get(k)
                              ?.handDistance?.toFixed(1)}
                      </div>
                      <div>
                        mouth:{" "}
                        {intakeFrameScoresByIndex
                          .get(k)
                          ?.mouthConfidence.toFixed(2)}
                      </div>
                      <div>
                        hand:{" "}
                        {intakeFrameScoresByIndex
                          .get(k)
                          ?.handConfidence.toFixed(2)}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <ScreenState compact kind="empty" title="Noch keine Bilder analysiert" description="Wählen Sie „Scan starten“." />
          )}
        </div>
      ) : null}

      {showAnalysisSections ? (
        <div className={styles.imageDebug}>
          <div className={styles.imageDebugHeader}>
            <h3>Crop for image analysis</h3>
            <Button
              onClick={onGenerateAnonymizedImages}
              disabled={anonymizedImagesLoading || !aiResult?.analysis?.length}
              icon={
                anonymizedImagesLoading ? (
                  <AppIcon icon={IconLoader2} spin />
                ) : (
                  <AppIcon icon={IconWand} />
                )
              }
            >
              generate anonymized images
            </Button>
          </div>
          <div className={styles.imageDebugResults}>
            {anonymizedImagesLoading ? (
              <InlineLoading description="Generating anonymized PNGs..." />
            ) : anonymizedImages?.length > 0 ? (
              anonymizedImages.map((image: any, k: number) => (
                <img key={k} src={image} alt={`anonymized-${k}`} />
              ))
            ) : croppedRecordings?.length > 0 ? (
              croppedRecordings.map((image: any, k: number) => (
                <img key={k} src={image} alt={`crop-${k}`} />
              ))
            ) : (
              <ScreenState compact kind="empty" title="Noch keine Bildausschnitte verfügbar" description="Wählen Sie „Scan starten“." />
            )}
          </div>
        </div>
      ) : null}

      {showCameraSections ? cameraControls : null}

      {showAnalysisSections ? (
        <div className={styles.imageDebug}>
          <h3>Long Exposure</h3>
          {longExposurePreviewUrl ? (
            <div className={styles.imageDebugResults}>
              <img src={longExposurePreviewUrl} alt="long-exposure-preview" />
            </div>
          ) : (
            <ScreenState compact kind="empty" title="Noch keine Langzeitbelichtung verfügbar" description="Wählen Sie „Scan starten“." />
          )}
        </div>
      ) : null}

      {showCameraSections ? (
        <div className={styles.imageDebug}>
          <div className={styles.cameraFrame}>
            {scanError ? (
              <ScreenState compact kind="error" title="Kamerazugriff erforderlich" description="Bitte erlauben Sie den Zugriff auf die Kamera." />
            ) : (
              <div
                className={loading ? styles.loading : styles.finished}
              >
                {loading && (
                  <div className={styles.loadingElement}>
                    <InlineLoading description="Loading camera..." />
                  </div>
                )}
                <div className={styles.videoWrapper}>
                  <video
                    width={scannerDimensions.width}
                    height={scannerDimensions.height}
                    playsInline
                    muted
                    ref={cameraPreviewVideoRef}
                  />

                  {!loading && <div className={styles.overlay} />}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
