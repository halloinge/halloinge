import { useEffect, useRef } from "react";
import { useGlobal } from "../Wrapper/GlobalProvider";
import { pairedDeviceHeaders } from "../../lib/devicePairing";
import { registerAppUpdateBlocker } from "../../lib/appUpdateBlockers";
import { prepareIntakeBackground, type SavedBackground } from "./generateIntakePreviews";
import { BackgroundCaptureSession, type BackgroundCaptureRequest } from "./backgroundCapture";

const endpoint = "/api/proxy/devices/intake-background";
const active = ["queued", "recording", "processing"];
export function useIntakeBackground(options: {
  disabled: boolean; setCameraOwned: (owned: boolean) => void;
  ensureCamera: () => Promise<void>; captureFrame: () => string | null | undefined;
}) {
  const { patientId } = useGlobal();
  const latest = useRef(options); latest.current = options;
  const saved = useRef<SavedBackground | undefined>(undefined);
  useEffect(() => {
    saved.current = undefined;
    if (!patientId || options.disabled) return;
    let disposed = false, polling = false, processing = false, cameraStarting = false;
    let version = "", nextCameraAttempt = 0, lastProgress = 0, nextPoll = 0;
    let desired: BackgroundCaptureRequest | null = null;
    let run: BackgroundCaptureSession | null = null;
    let progressWrite: Promise<void> | null = null;
    const handled = new Set<string>();
    const abort = new AbortController();
    const releaseBlocker = registerAppUpdateBlocker(() => !!run || processing);
    const request = async (url: string, init: RequestInit = {}) => {
      const controller = new AbortController();
      const stop = () => controller.abort();
      abort.signal.addEventListener("abort", stop, { once: true });
      if (abort.signal.aborted) stop();
      const timer = window.setTimeout(stop, 15_000);
      try {
        const response = await fetch(url, { ...init, signal: controller.signal });
        if (!response.ok) throw new Error(`Background request ${response.status}`);
        return await response.json();
      } finally { clearTimeout(timer); abort.signal.removeEventListener("abort", stop); }
    };
    const send = async (body: Record<string, unknown>) => {
      await request(endpoint, { method: "POST", headers: pairedDeviceHeaders({ "Content-Type": "application/json" }), body: JSON.stringify(body) });
    };
    const poll = async () => {
      if (polling || disposed || Date.now() < nextPoll) return;
      polling = true;
      try {
        const data = await request(endpoint, { headers: pairedDeviceHeaders(), cache: "no-store" }) as BackgroundCaptureRequest | null;
        if (disposed) return;
        desired = data;
        nextPoll = Date.now() + (data && active.includes(data.status) ? 3000 : 15000);
        if (data?.backgroundId && version !== data.backgroundId) {
          const image = await request(`${endpoint}/image`, { headers: pairedDeviceHeaders(), cache: "no-store" });
          if (!disposed && image.backgroundId === data.backgroundId) { saved.current = image.background; version = data.backgroundId; }
        }
      } catch { /* A temporary outage does not discard the previous background. */ }
      finally { polling = false; if (nextPoll <= Date.now()) nextPoll = Date.now() + 15000; }
    };
    const finish = async (session: BackgroundCaptureSession) => {
      processing = true;
      latest.current.setCameraOwned(false);
      try {
        await progressWrite;
        await send({ requestId: session.request.requestId, status: "processing", frameCount: session.frames.length });
        const result = await prepareIntakeBackground(session.frames, { allFrames: true });
        if (disposed || desired?.requestId !== session.request.requestId || !active.includes(desired.status)) return;
        if (!result) {
          await send({ requestId: session.request.requestId, status: "failed", frameCount: session.frames.length,
            problem: session.frames.length ? "image_failed" : "camera_unavailable" });
          return;
        }
        const { sourceWidth: _width, sourceHeight: _height, ...background } = result;
        const complete = { ...background, captureId: session.request.requestId,
          requestedDurationMs: session.request.durationSeconds * 1000, requestedFrameCount: session.request.targetFrames };
        const body = { requestId: session.request.requestId, status: "ready", frameCount: session.frames.length, background: complete };
        // JPEG uploads are idempotent; retry a transient network failure once.
        try { await send(body); } catch { await send(body); }
        if (!disposed) { saved.current = complete; version = session.request.requestId; }
      } catch {
        if (!disposed) await send({ requestId: session.request.requestId, status: "failed", frameCount: session.frames.length, problem: "interrupted" }).catch(() => {});
      } finally { processing = false; session.frames = []; nextPoll = 0; void poll(); }
    };
    const tick = () => {
      if (disposed || processing) return;
      const now = Date.now();
      const wanted = desired && active.includes(desired.status) && now < Date.parse(desired.expiresAt) ? desired : null;
      if (run && run.request.requestId !== wanted?.requestId) { run.frames = []; run = null; latest.current.setCameraOwned(false); }
      if (!run && wanted && !handled.has(wanted.requestId)) {
        handled.add(wanted.requestId);
        if (wanted.status !== "queued") {
          void send({ requestId: wanted.requestId, status: "failed", frameCount: wanted.frameCount, problem: "interrupted" }).catch(() => {});
          return;
        }
        run = new BackgroundCaptureSession(wanted, now);
        latest.current.setCameraOwned(true);
        lastProgress = 0;
      }
      if (!run) return;
      if (!cameraStarting && now >= nextCameraAttempt) {
        cameraStarting = true; nextCameraAttempt = now + 5000;
        void latest.current.ensureCamera().catch(() => {}).finally(() => { cameraStarting = false; });
      }
      const complete = run.tick(now, latest.current.captureFrame);
      if (complete) { const session = run; run = null; void finish(session); return; }
      if (!progressWrite && now - lastProgress >= 5000) {
        lastProgress = now;
        progressWrite = send({ requestId: run.request.requestId, status: "recording", frameCount: run.frames.length,
          startedAt: new Date(run.startedAt).toISOString() }).catch(() => {}).finally(() => { progressWrite = null; });
      }
    };
    void poll();
    const pollingTimer = window.setInterval(() => void poll(), 1000);
    const samplingTimer = window.setInterval(tick, 250);
    return () => {
      disposed = true; abort.abort(); releaseBlocker();
      clearInterval(pollingTimer); clearInterval(samplingTimer);
      if (run) run.frames = [];
      latest.current.setCameraOwned(false); saved.current = undefined;
    };
    // Stable lifecycle; camera callbacks are read from latest.
  }, [patientId, options.disabled]);
  return saved;
}
