import { pairedDeviceHeaders } from "@/lib/devicePairing";
import { getCameraUserMedia } from "@/lib/cameraActivity";
import { useEffect, useMemo, useRef, useState } from "react";
import { ReturnButton, Button, NativeInput, NativeSelect, NativeTextArea } from "@/components/DeviceUI";
import {
  IconCamera,
  IconCircleCheck,
  IconDeviceFloppy,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconRotateClockwise,
  IconVideo,
} from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import styles from "./testDataRecorder.module.scss";

type TestLabel = "fall" | "noFall" | "unclear";

type RecordedFrame = {
  index: number;
  capturedAtMs: number;
  width: number;
  height: number;
  dataUrl: string;
};

type AnalysisResult = {
  submittedAt: string;
  sampleIndices: number[];
  result: unknown;
};

const TEST_LABELS: Array<{
  value: TestLabel;
  label: string;
  expectedFallDetected: boolean | null;
}> = [
  { value: "fall", label: "Fall", expectedFallDetected: true },
  { value: "noFall", label: "No fall", expectedFallDetected: false },
  { value: "unclear", label: "Unclear", expectedFallDetected: null },
];

const JPEG_QUALITY = 0.86;
const ANALYSIS_SAMPLE_SIZE = 30;

function clampNumber(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function slugify(value: string) {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return slug || "fall-test";
}

function selectEvenlySpacedFrames(frames: RecordedFrame[], maxFrames: number) {
  if (frames.length <= maxFrames) {
    return frames.map((frame) => frame.index);
  }

  return Array.from({ length: maxFrames }, (_, offset) =>
    Math.round((offset * (frames.length - 1)) / (maxFrames - 1)),
  );
}

export default function TestDataRecorder() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<number | null>(null);
  const framesRef = useRef<RecordedFrame[]>([]);
  const startedAtRef = useRef<number | null>(null);

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [cameraActive, setCameraActive] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [frames, setFrames] = useState<RecordedFrame[]>([]);
  const [fps, setFps] = useState(5);
  const [durationSeconds, setDurationSeconds] = useState(50);
  const [testName, setTestName] = useState("fall-trial-01");
  const [label, setLabel] = useState<TestLabel>("fall");
  const [notes, setNotes] = useState("");
  const [elapsedMs, setElapsedMs] = useState(0);
  const [recordingStartedAt, setRecordingStartedAt] = useState<string | null>(
    null,
  );
  const [recordingEndedAt, setRecordingEndedAt] = useState<string | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedLabel = TEST_LABELS.find((item) => item.value === label);
  const selectedDevice = devices.find(
    (device) => device.deviceId === selectedDeviceId,
  );
  const previewFrames = useMemo(() => frames.slice(-10), [frames]);
  const frameIntervalMs = Math.round(1000 / clampNumber(fps, 1, 15));
  const actualDurationSeconds =
    frames.length > 0
      ? Math.max(...frames.map((frame) => frame.capturedAtMs)) / 1000
      : 0;
  const estimatedDatasetSizeMb = useMemo(() => {
    const frameCharacters = frames.reduce(
      (total, frame) => total + frame.dataUrl.length,
      0,
    );
    const analysisCharacters = analysis ? JSON.stringify(analysis).length : 0;
    const metadataCharacters = 4096 + notes.length + testName.length;

    return (
      (frameCharacters + analysisCharacters + metadataCharacters) /
      1024 /
      1024
    ).toFixed(1);
  }, [analysis, frames, notes.length, testName.length]);
  const canRecord = cameraActive && !isRecording;
  const canExport = frames.length > 0 && !isRecording;
  const canAnalyze = canExport && !analysisLoading;

  const refreshDevices = async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;

    const nextDevices = await navigator.mediaDevices.enumerateDevices();
    const videoDevices = nextDevices.filter(
      (device) => device.kind === "videoinput",
    );

    setDevices(videoDevices);
    setSelectedDeviceId((currentDeviceId) => {
      if (
        currentDeviceId &&
        videoDevices.some((device) => device.deviceId === currentDeviceId)
      ) {
        return currentDeviceId;
      }

      return videoDevices[0]?.deviceId || "";
    });
  };

  const stopRecording = () => {
    if (intervalRef.current) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }

    startedAtRef.current = null;
    setIsRecording(false);
    setRecordingEndedAt(new Date().toISOString());
  };

  const stopCamera = () => {
    stopRecording();

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    setCameraActive(false);
  };

  useEffect(() => {
    const videoElement = videoRef.current;

    void refreshDevices();

    return () => {
      if (intervalRef.current) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }

      if (videoElement) {
        videoElement.srcObject = null;
      }
    };
    // Camera cleanup is intentionally tied to mount/unmount only.
  }, []);

  const startCamera = async () => {
    setError(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser cannot access a camera.");
      return;
    }

    stopCamera();

    try {
      const constraints: MediaStreamConstraints = {
        audio: false,
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          ...(selectedDeviceId
            ? { deviceId: { exact: selectedDeviceId } }
            : undefined),
        },
      };
      const stream = await getCameraUserMedia(constraints);
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setCameraActive(true);
      await refreshDevices();
    } catch (cameraError) {
      console.error("Failed to start recorder camera:", cameraError);
      setError("Camera access failed.");
    }
  };

  const captureFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const startedAt = startedAtRef.current;

    if (!video || !canvas || startedAt === null) return;
    if (video.videoWidth <= 0 || video.videoHeight <= 0) return;

    const capturedAtMs = Math.round(performance.now() - startedAt);
    const width = video.videoWidth;
    const height = video.videoHeight;
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext("2d");
    if (!context) return;

    context.drawImage(video, 0, 0, width, height);

    const nextFrame: RecordedFrame = {
      index: framesRef.current.length,
      capturedAtMs,
      width,
      height,
      dataUrl: canvas.toDataURL("image/jpeg", JPEG_QUALITY),
    };

    framesRef.current = [...framesRef.current, nextFrame];
    setFrames(framesRef.current);
    setElapsedMs(capturedAtMs);

    if (capturedAtMs >= durationSeconds * 1000) {
      stopRecording();
    }
  };

  const startRecording = async () => {
    setError(null);
    setAnalysis(null);

    if (!cameraActive) {
      await startCamera();
    }

    if (!videoRef.current || !streamRef.current) {
      setError("Start the camera before recording.");
      return;
    }

    framesRef.current = [];
    startedAtRef.current = performance.now();
    setFrames([]);
    setElapsedMs(0);
    setRecordingStartedAt(new Date().toISOString());
    setRecordingEndedAt(null);
    setIsRecording(true);

    captureFrame();
    intervalRef.current = window.setInterval(captureFrame, frameIntervalMs);
  };

  const clearRecording = () => {
    stopRecording();
    framesRef.current = [];
    setFrames([]);
    setElapsedMs(0);
    setRecordingStartedAt(null);
    setRecordingEndedAt(null);
    setAnalysis(null);
    setError(null);
  };

  const buildDataset = () => ({
    schemaVersion: 1,
    kind: "avatarmediki-fall-test-data",
    createdAt: new Date().toISOString(),
    session: {
      id: `${slugify(testName)}-${new Date().toISOString().replace(/[:.]/g, "-")}`,
      name: testName.trim() || "fall-trial",
      label,
      expectedFallDetected: selectedLabel?.expectedFallDetected ?? null,
      notes: notes.trim(),
    },
    capture: {
      startedAt: recordingStartedAt,
      endedAt: recordingEndedAt,
      fps,
      requestedDurationSeconds: durationSeconds,
      actualDurationSeconds,
      frameCount: frames.length,
      frameIntervalMs,
      jpegQuality: JPEG_QUALITY,
      video: {
        width: frames[0]?.width ?? null,
        height: frames[0]?.height ?? null,
      },
      camera: {
        label: selectedDevice?.label || null,
        deviceId: selectedDeviceId || null,
      },
      userAgent:
        typeof navigator !== "undefined" ? navigator.userAgent : undefined,
    },
    frames,
    analysis,
  });

  const downloadDataset = () => {
    if (!frames.length) return;

    const dataset = buildDataset();
    const blob = new Blob([JSON.stringify(dataset, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${slugify(testName)}-${dataset.createdAt
      .replace(/[:.]/g, "-")
      .slice(0, 19)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const analyzeSample = async () => {
    if (!frames.length) return;

    setAnalysisLoading(true);
    setError(null);

    const sampleIndices = selectEvenlySpacedFrames(frames, ANALYSIS_SAMPLE_SIZE);
    const images = sampleIndices
      .map((index) => frames[index]?.dataUrl)
      .filter((image): image is string => Boolean(image));

    try {
      const response = await fetch("/api/analyzevideo", {
        method: "POST",
        headers: pairedDeviceHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ detect: "fall", images }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result?.error || `Request failed: ${response.status}`);
      }

      setAnalysis({
        submittedAt: new Date().toISOString(),
        sampleIndices,
        result,
      });
    } catch (analyzeError) {
      console.error("Failed to analyze fall recording:", analyzeError);
      setError("Fall prompt analysis failed.");
    } finally {
      setAnalysisLoading(false);
    }
  };

  return (
    <main className={styles.page}>
      <section className={styles.header}>
        <ReturnButton inline onReturn={() => window.location.assign("/")} ariaLabel="Zurück zur Startseite" />
        <div>
          <p className={styles.eyebrow}>Hallo Inge</p>
          <h1>Test Data Recorder</h1>
        </div>
        <div className={styles.headerStats}>
          <span>{frames.length} frames</span>
          <span>{(elapsedMs / 1000).toFixed(1)}s</span>
          <span>{fps} fps</span>
        </div>
      </section>

      <section className={styles.workspace}>
        <div className={styles.cameraPanel}>
          <div className={styles.videoShell}>
            <video
              ref={videoRef}
              className={styles.video}
              playsInline
              muted
              autoPlay
            />
            {!cameraActive ? (
              <div className={styles.videoEmpty}>
                <AppIcon icon={IconVideo} />
                <span>Camera idle</span>
              </div>
            ) : null}
            {isRecording ? (
              <div className={styles.recordingBadge}>
                <span />
                Recording
              </div>
            ) : null}
          </div>
          <canvas ref={canvasRef} className={styles.hiddenCanvas} />

          <div className={styles.previewStrip}>
            {previewFrames.length ? (
              previewFrames.map((frame) => (
                <img
                  key={frame.index}
                  src={frame.dataUrl}
                  alt={`Frame ${frame.index}`}
                />
              ))
            ) : (
              <div className={styles.previewEmpty}>No frames recorded</div>
            )}
          </div>
        </div>

        <aside className={styles.controlsPanel}>
          <div className={styles.fieldGroup}>
            <label>
              <span>Name</span>
              <NativeInput
                value={testName}
                onChange={(event) => setTestName(event.currentTarget.value)}
              />
            </label>

            <label>
              <span>Label</span>
              <NativeSelect
                value={label}
                onChange={(event) => setLabel(event.currentTarget.value as TestLabel)}
              >
                {TEST_LABELS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </NativeSelect>
            </label>

            <label>
              <span>Camera</span>
              <NativeSelect
                value={selectedDeviceId}
                disabled={isRecording}
                onChange={(event) => setSelectedDeviceId(event.currentTarget.value)}
              >
                {devices.length ? (
                  devices.map((device, index) => (
                    <option key={device.deviceId || index} value={device.deviceId}>
                      {device.label || `Camera ${index + 1}`}
                    </option>
                  ))
                ) : (
                  <option value="">Default camera</option>
                )}
              </NativeSelect>
            </label>
          </div>

          <div className={styles.numericGrid}>
            <label>
              <span>FPS</span>
              <NativeInput
                type="number"
                min={1}
                max={15}
                value={fps}
                disabled={isRecording}
                onChange={(event) =>
                  setFps(clampNumber(Number(event.currentTarget.value), 1, 15))
                }
              />
            </label>

            <label>
              <span>Seconds</span>
              <NativeInput
                type="number"
                min={3}
                max={120}
                value={durationSeconds}
                disabled={isRecording}
                onChange={(event) =>
                  setDurationSeconds(
                    clampNumber(Number(event.currentTarget.value), 3, 120),
                  )
                }
              />
            </label>
          </div>

          <label className={styles.notesField}>
            <span>Notes</span>
            <NativeTextArea
              rows={4}
              value={notes}
              onChange={(event) => setNotes(event.currentTarget.value)}
            />
          </label>

          <div className={styles.actions}>
            <Button
              onClick={startCamera}
              disabled={isRecording}
              icon={<AppIcon icon={IconCamera} />}
            >
              Start camera
            </Button>
            <Button
              onClick={isRecording ? stopRecording : startRecording}
              disabled={!isRecording && !canRecord}
              icon={
                <AppIcon icon={isRecording ? IconPlayerStopFilled : IconPlayerPlayFilled} />
              }
            >
              {isRecording ? "Stop" : "Record"}
            </Button>
            <Button
              onClick={analyzeSample}
              disabled={!canAnalyze}
              icon={<AppIcon icon={analysis ? IconCircleCheck : IconVideo} />}
            >
              {analysisLoading ? "Analyzing" : "Test fall prompt"}
            </Button>
            <Button
              onClick={downloadDataset}
              disabled={!canExport}
              icon={<AppIcon icon={IconDeviceFloppy} />}
            >
              Download JSON
            </Button>
            <Button
              onClick={clearRecording}
              disabled={isRecording && frames.length === 0}
              icon={<AppIcon icon={IconRotateClockwise} />}
            >
              Clear
            </Button>
          </div>

          {error ? <div className={styles.error}>{error}</div> : null}

          <div className={styles.datasetSummary}>
            <div>
              <span>Expected</span>
              <strong>
                {selectedLabel?.expectedFallDetected === null
                  ? "Unknown"
                  : selectedLabel?.expectedFallDetected
                  ? "Fall"
                  : "No fall"}
              </strong>
            </div>
            <div>
              <span>Size</span>
              <strong>{estimatedDatasetSizeMb} MB</strong>
            </div>
            <div>
              <span>Sample</span>
              <strong>
                {Math.min(frames.length, ANALYSIS_SAMPLE_SIZE)} frames
              </strong>
            </div>
          </div>

          {analysis ? (
            <pre className={styles.analysisResult}>
              {JSON.stringify(analysis.result, null, 2)}
            </pre>
          ) : null}
        </aside>
      </section>
    </main>
  );
}
