import { cameraCrop, ROOM_FRAMING, type CameraFraming } from "./cameraFraming";
import { dataSaverFrame } from "@/lib/dataSaver";
import type { MovementCoachPoseWorkerResponse } from "../MovementCoach/movementCoachPoseProtocol";

/** One output track for every call peer and local preview; audio stays untouched. */
export function createCameraDirector(
  source: MediaStream,
  onChange: (framing: CameraFraming) => void = () => {},
  dataSaver = false,
) {
  const canvas = document.createElement("canvas");
  const fps = dataSaver ? 15 : 24;
  canvas.width = dataSaver ? 640 : 1280;
  canvas.height = dataSaver ? 360 : 720;
  const context = canvas.getContext("2d");
  if (!context || !canvas.captureStream)
    throw new Error("Camera framing unavailable");
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = source;
  let stopped = false,
    suspended = false,
    busy = false,
    ready = false,
    lastDetection = 0;
  let worker: Worker | null = null;
  let framing = { ...ROOM_FRAMING },
    current = { ...ROOM_FRAMING };
  const output = canvas.captureStream(fps);
  source.getAudioTracks().forEach((track) => output.addTrack(track));
  const stopWorker = () => {
    worker?.terminate();
    worker = null;
    ready = false;
    busy = false;
  };
  const timer = window.setInterval(() => {
    if (stopped || !video.videoWidth || !video.videoHeight || video.readyState < 2) return;
    const { width, height } = dataSaver
      ? dataSaverFrame(video.videoWidth, video.videoHeight)
      : { width: 1280, height: Math.round(640 * video.videoHeight / video.videoWidth) * 2 };
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    current = {
      ...framing,
      x: current.x + (framing.x - current.x) * 0.12,
      y: current.y + (framing.y - current.y) * 0.12,
      zoom: current.zoom + (framing.zoom - current.zoom) * 0.12,
    };
    const crop = cameraCrop(video.videoWidth, video.videoHeight, current);
    context.drawImage(
      video,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      0,
      0,
      canvas.width,
      canvas.height
    );
    if (
      !suspended &&
      worker &&
      ready &&
      !busy &&
      framing.mode === "person" &&
      performance.now() - lastDetection > 650
    ) {
      busy = true;
      lastDetection = performance.now();
      const target = worker;
      void createImageBitmap(video, { resizeWidth: 640 })
        .then((frame) => {
          if (stopped || worker !== target) {
            frame.close();
            return;
          }
          target.postMessage(
            { type: "detect", id: 1, frame, timestamp: performance.now() },
            [frame]
          );
        })
        .catch(() => {
          busy = false;
        });
    }
  }, 1000 / fps);
  void video.play().catch(() => {
    /* Source readiness is reflected by the call preview. */
  });
  return {
    stream: output,
    setSuspended(value: boolean) {
      suspended = value;
    },
    setFraming(next: CameraFraming) {
      framing = { ...next };
      if (next.mode !== "person") stopWorker();
      else if (!worker) {
        worker = new Worker(
          new URL(
            "../MovementCoach/movementCoachPose.worker.ts",
            import.meta.url
          ),
          { type: "module" }
        );
        worker.onmessage = (
          event: MessageEvent<MovementCoachPoseWorkerResponse>
        ) => {
          const message = event.data;
          if (message.type === "ready") ready = true;
          else if (message.type === "result") {
            busy = false;
            const nose = message.landmarks[0];
            if (
              nose &&
              nose.visibility > 0.6 &&
              Number.isFinite(nose.x) &&
              Number.isFinite(nose.y)
            ) {
              framing = {
                ...framing,
                x: Math.max(0, Math.min(1, nose.x)),
                y: Math.max(0, Math.min(1, nose.y + 0.15)),
                zoom: 2,
              };
            } else framing = { ...framing, zoom: 1, x: 0.5, y: 0.5 };
            onChange({ ...framing });
          } else {
            stopWorker();
            framing = { ...ROOM_FRAMING };
            onChange({ ...framing });
          }
        };
        worker.onerror = () => {
          stopWorker();
          framing = { ...ROOM_FRAMING };
          onChange({ ...framing });
        };
        worker.postMessage({ type: "initialize" });
      }
    },
    stop() {
      stopped = true;
      window.clearInterval(timer);
      stopWorker();
      video.pause();
      video.srcObject = null;
      output.getVideoTracks().forEach((track) => track.stop());
      source.getTracks().forEach((track) => track.stop());
    },
  };
}
