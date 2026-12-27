import { getCameraUserMedia } from "@/lib/cameraActivity";
import { useVideoCall } from "@/components/VideoCall";
import {
  pauseBackgroundCamera,
  resumeBackgroundCamera,
  VIDEO_CALL_PAUSE_CAMERA_EVENT,
  type PauseCameraEventDetail,
} from "@/components/VideoCall/mediaSession";
import { preferredCameraConstraints } from "@/lib/cameraControl";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  detectObjects,
  defaultDetectorSettings,
  type PixelFrame,
  type DetectorSettings,
} from "./lib/detector";
import { PillTracker, type Track, type TrackEvent } from "./lib/tracker";
import { VisualTracker, type VisualTrack } from "./lib/visualTracking";
import { drawDemo } from "./lib/demo";
import { FrameClock } from "./lib/frameClock";
import {
  PACKAGE_CROP,
  packageFrameQuality,
  type PackageFrame,
} from "./lib/packageFrames";
import {
  matchPackage,
  usablePackage,
  type ConfirmedPackage,
  type PackageObservation,
} from "./lib/packageEvidence";
import {
  observeVideoFrames,
  VideoFrameClock,
  type FrameStamp,
} from "./lib/videoFrames";
import type { Rect, StationConfig } from "@/lib/medicationStationSchema";
export type Source = "none" | "camera" | "video" | "demo";
export type Evidence = { eventId: number; at: number; image: string };
export function useStation(config: StationConfig) {
  const { callState } = useVideoCall();
  const callPhase = useRef(callState.phase);
  callPhase.current = callState.phase;
  const ownPause = useRef(false),
    backgroundPaused = useRef(false);
  const videoRef = useRef<HTMLVideoElement>(null),
    canvasRef = useRef<HTMLCanvasElement>(null);
  const tracker = useRef(new PillTracker());
  const visualTracker = useRef(new VisualTracker());
  const videoFrameClock = useRef(new VideoFrameClock());
  const decodedFrame = useRef<FrameStamp | null>(null);
  const [visualSampling, setVisualSampling] = useState(
    videoFrameClock.current.summary
  );
  const [visualTracks, setVisualTracks] = useState<VisualTrack[]>([]);
  const [visualMode, setVisualMode] = useState(false);
  const visualModeRef = useRef(false);
  const publishVisual = useCallback(() => {
    setVisualTracks(structuredClone(visualTracker.current.tracks));
    setVisualSampling(videoFrameClock.current.summary);
  }, []);
  const frameClock = useRef(new FrameClock());
  const configRef = useRef(config);
  configRef.current = config;
  const background = useRef<PixelFrame | null>(null),
    stream = useRef<MediaStream | null>(null);
  const mode = useRef<Source>("none"),
    running = useRef(false),
    demoStart = useRef<number | null>(null),
    occludeUntil = useRef(0);
  const objectUrl = useRef<string | null>(null),
    starting = useRef(0),
    settingsRef = useRef(defaultDetectorSettings);
  const [sourceVersion, setSourceVersion] = useState(0);
  const [packageEvidence, setPackageEvidence] = useState<ConfirmedPackage[]>(
    []
  );
  const packageEvidenceRef = useRef<ConfirmedPackage[]>([]);
  const activePackageRef = useRef<ConfirmedPackage | null>(null);
  const [activePackage, setActivePackage] = useState<ConfirmedPackage | null>(
    null
  );
  const clearActivePackage = useCallback(() => {
    activePackageRef.current = null;
    setActivePackage(null);
  }, []);
  useEffect(clearActivePackage, [config, clearActivePackage]);
  const confirmPackage = useCallback(
    (observation: PackageObservation, medicineId: string) => {
      if (
        mode.current !== "camera" ||
        observation.sourceVersion !== starting.current ||
        Date.now() - observation.capturedAt > 60000 ||
        matchPackage(observation, configRef.current).medicineId !==
          medicineId ||
        packageEvidenceRef.current.length >= 40 ||
        packageEvidenceRef.current.some((p) => p.id === observation.id)
      )
        return false;
      const medicine = configRef.current.medicines.find(
        (m) => m.id === medicineId
      )!;
      const confirmed: ConfirmedPackage = {
        ...structuredClone(observation),
        medicineId,
        medicine: { ...medicine },
        confirmedAt: Date.now(),
        confirmation: "human-package-check",
      };
      packageEvidenceRef.current = [...packageEvidenceRef.current, confirmed];
      setPackageEvidence(packageEvidenceRef.current);
      activePackageRef.current = confirmed;
      setActivePackage(confirmed);
      return true;
    },
    []
  );
  const [segments, setSegments] = useState<
    Array<{ at: number; source: Source; config: StationConfig }>
  >([]);
  const [source, setSource] = useState<Source>("none"),
    [calibrated, setCalibrated] = useState(false);
  const [tracks, setTracks] = useState<Track[]>([]),
    [events, setEvents] = useState<TrackEvent[]>([]),
    [evidence, setEvidence] = useState<Evidence[]>([]);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(
      "Kamera einschalten oder eine Aufnahme öffnen."
    );
  const [isRunning, setIsRunning] = useState(false),
    [dimensions, setDimensions] = useState({ w: 960, h: 600 });
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]),
    [settings, setSettingsState] = useState<DetectorSettings>(
      defaultDetectorSettings
    );
  const [ready, setReady] = useState(false),
    [fps, setFps] = useState(0);
  const publish = useCallback(() => {
    setTracks(
      tracker.current.tracks.map((t) => ({ ...t, trail: [...t.trail] }))
    );
    setEvents([...tracker.current.events]);
  }, []);
  const clearSource = useCallback(
    (resume = true) => {
      clearActivePackage();
      starting.current++;
      setSourceVersion(starting.current);
      visualTracker.current.reset();
      videoFrameClock.current.reset();
      decodedFrame.current = null;
      setVisualSampling(videoFrameClock.current.summary);
      setVisualTracks([]);
      setVisualMode(false);
      visualModeRef.current = false;
      frameClock.current.reset();
      if (backgroundPaused.current) {
        backgroundPaused.current = false;
        if (resume) resumeBackgroundCamera();
      }
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
      const video = videoRef.current;
      if (video) {
        video.pause();
        video.playbackRate = 1;
        video.srcObject = null;
        video.removeAttribute("src");
        video.load();
      }
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = null;
      running.current = false;
      mode.current = "none";
      background.current = null;
      demoStart.current = null;
      setSource("none");
      setIsRunning(false);
      setCalibrated(false);
      setReady(false);
      tracker.current.reset(Date.now());
      publish();
    },
    [publish, clearActivePackage]
  );
  const startCamera = useCallback(
    async (deviceId?: string) => {
      if (!["idle", "ended", "error"].includes(callPhase.current)) {
        setError("Beende zuerst den Anruf, damit die Kamera frei ist.");
        return false;
      }
      clearSource();
      setError("");
      const generation = starting.current;
      try {
        if (!navigator.mediaDevices?.getUserMedia)
          throw new Error(
            "Die Kamera benötigt HTTPS oder localhost und einen unterstützten Browser."
          );
        ownPause.current = true;
        const pause = pauseBackgroundCamera();
        ownPause.current = false;
        backgroundPaused.current = true;
        await pause;
        if (generation !== starting.current) return false;
        const media = await getCameraUserMedia({
          audio: false,
          video: {
            ...(deviceId
              ? { deviceId: { exact: deviceId } }
              : {
                  ...preferredCameraConstraints({
                    facingMode: { ideal: "environment" },
                  }),
                }),
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
        });
        if (generation !== starting.current) {
          media.getTracks().forEach((t) => t.stop());
          return false;
        }
        stream.current = media;
        const video = videoRef.current;
        if (!video) {
          media.getTracks().forEach((t) => t.stop());
          return false;
        }
        video.srcObject = media;
        await video.play();
        if (generation !== starting.current) return false;
        mode.current = "camera";
        setSource("camera");
        setReady(true);
        setNotice(
          "Leere Fächer und Arbeitsfläche zeigen. Danach „Leeren Zustand merken“ wählen."
        );
        setDevices(
          (await navigator.mediaDevices.enumerateDevices()).filter(
            (d) => d.kind === "videoinput"
          )
        );
        media.getVideoTracks()[0]?.addEventListener("ended", () => {
          if (generation === starting.current) {
            tracker.current.invalidate(Date.now(), "Kamera getrennt.");
            running.current = false;
            background.current = null;
            setCalibrated(false);
            setIsRunning(false);
            setReady(false);
            setError("Kamera wurde getrennt. Bitte neu verbinden.");
            publish();
          }
        });
        return true;
      } catch {
        if (generation === starting.current) {
          clearSource();
          setError(
            "Kamera nicht verfügbar. Bitte Zugriff erlauben und die Kamera-Verbindung prüfen."
          );
        }
        return false;
      }
    },
    [clearSource, publish]
  );
  const openVideo = useCallback(
    async (file: File) => {
      clearSource();
      setError("");
      if (!file.type.startsWith("video/")) {
        setError("Bitte eine Videodatei auswählen.");
        return;
      }
      objectUrl.current = URL.createObjectURL(file);
      const video = videoRef.current;
      if (!video) return;
      video.src = objectUrl.current;
      video.controls = false;
      mode.current = "video";
      setSource("video");
      setNotice(
        "Bereits sichtbare Objekte markieren oder mit einer leeren Arbeitsfläche beginnen."
      );
    },
    [clearSource]
  );
  const startDemo = useCallback(() => {
    clearSource();
    setError("");
    mode.current = "demo";
    setSource("demo");
    setReady(true);
    setNotice(
      "Simulation: Leeren Zustand merken. Danach erscheinen zwei Testobjekte."
    );
  }, [clearSource]);
  const clearVisualObjects = useCallback(() => {
    if (visualModeRef.current) return;
    visualTracker.current.reset();
    setVisualTracks([]);
  }, []);
  const calibrate = useCallback(() => {
    clearActivePackage();
    clearVisualObjects();
    const canvas = canvasRef.current,
      ctx = canvas?.getContext("2d", { willReadFrequently: true });
    if (!canvas || !ctx || !ready) return;
    background.current = ctx.getImageData(0, 0, canvas.width, canvas.height);
    tracker.current.reset(Date.now());
    setSegments((previous) =>
      [
        ...previous,
        {
          at: Date.now(),
          source: mode.current,
          config: structuredClone(configRef.current),
        },
      ].slice(-50)
    );
    setEvidence([]);
    publish();
    setCalibrated(true);
    running.current = true;
    setIsRunning(true);
    setError("");
    if (mode.current === "demo") demoStart.current = Date.now();
    if (mode.current === "video")
      void videoRef.current
        ?.play()
        .catch(() =>
          setError("Videowiedergabe konnte nicht gestartet werden.")
        );
    setNotice(
      "Kleine Objekte werden verfolgt. Eine sichtbare Tablette auswählen und ihre Herkunft zuordnen."
    );
  }, [publish, ready, clearVisualObjects, clearActivePackage]);
  const markVisualObject = useCallback(
    (rect: Rect) => {
      const canvas = canvasRef.current,
        video = videoRef.current;
      if (
        !canvas ||
        !video ||
        mode.current !== "video" ||
        running.current ||
        background.current
      )
        return false;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return false;
      video.pause();
      const ok = visualTracker.current.add(
        ctx.getImageData(0, 0, canvas.width, canvas.height),
        rect,
        (decodedFrame.current?.mediaTime ?? video.currentTime) * 1000
      );
      publishVisual();
      return ok;
    },
    [publishVisual]
  );
  const startVisualObservation = useCallback(() => {
    if (
      !visualTracker.current.tracks.length ||
      !ready ||
      mode.current !== "video"
    )
      return;
    if (
      typeof videoRef.current?.requestVideoFrameCallback !== "function" ||
      !decodedFrame.current
    ) {
      setError(
        "Dieser Browser liefert keine einzelnen Videobilder. Bitte den Browser aktualisieren und das Video erneut öffnen."
      );
      return;
    }
    videoFrameClock.current.reset(decodedFrame.current);
    // Leave time to decode and inspect every delivered frame of a local file.
    // Tracking timestamps remain in the original video's time, not wall time.
    videoRef.current.playbackRate = 0.5;
    visualModeRef.current = true;
    setVisualMode(true);
    setCalibrated(true);
    running.current = true;
    setIsRunning(true);
    frameClock.current.reset();
    setNotice(
      "Das Video läuft zur genauen Beobachtung in halber Geschwindigkeit. Verdeckte Wege bleiben offen. Fächer und Medikamentenidentitäten werden dabei nicht bestätigt."
    );
    void videoRef.current?.play().catch(() => {
      running.current = false;
      setIsRunning(false);
      setError("Videowiedergabe konnte nicht gestartet werden.");
    });
  }, [ready]);
  const toggleRunning = useCallback(() => {
    clearActivePackage();
    if (!background.current && !visualModeRef.current) return;
    running.current = !running.current;
    if (visualModeRef.current) {
      visualTracker.current.stop(
        (videoRef.current?.currentTime ?? 0) * 1000,
        "Beobachtung unterbrochen; weitere Wege bleiben offen."
      );
      publishVisual();
    }
    setIsRunning(running.current);
    tracker.current.invalidate(
      Date.now(),
      "Beobachtung pausiert. Identität und Fachinhalt erneut prüfen."
    );
    publish();
    if (mode.current === "video") {
      if (running.current)
        void videoRef.current
          ?.play()
          .catch(() => setError("Video kann nicht fortgesetzt werden."));
      else videoRef.current?.pause();
    }
    setNotice(
      running.current
        ? "Beobachtung fortgesetzt. Unterbrochene Spuren bitte erneut prüfen."
        : "Pausiert. Während der Pause sind keine Ablagen bestätigt."
    );
  }, [publish, publishVisual, clearActivePackage]);
  const assign = useCallback(
    (
      id: string,
      medicineId: string,
      portion: number,
      packageEvidenceId?: string
    ) => {
      if (
        !running.current ||
        !configRef.current.medicines.some((m) => m.id === medicineId) ||
        ![0.5, 1].includes(portion)
      )
        return false;
      if (
        packageEvidenceId &&
        (activePackageRef.current?.id !== packageEvidenceId ||
          !usablePackage(
            activePackageRef.current,
            medicineId,
            starting.current
          ))
      )
        return false;
      const ok = tracker.current.assign(
        id,
        medicineId,
        portion,
        Date.now(),
        packageEvidenceId
      );
      publish();
      return ok;
    },
    [publish]
  );
  const setSettings = (value: DetectorSettings) => {
    settingsRef.current = value;
    setSettingsState(value);
    tracker.current.invalidate(Date.now(), "Erkennungseinstellung geändert.");
    publish();
  };
  useEffect(() => {
    let frameCount = 0,
      lastFps = Date.now(),
      lastEvent = 0,
      lastVisualPublish = 0;
    const countFrame = (now: number) => {
      frameCount++;
      if (now - lastFps >= 2000) {
        setFps(Math.round((frameCount * 1000) / (now - lastFps)));
        frameCount = 0;
        lastFps = now;
      }
    };
    const processFrame = (stamp?: FrameStamp) => {
      if (mode.current === "none") return;
      const video = videoRef.current,
        canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      const now = Date.now();
      let freshFrame = true;
      if (mode.current !== "demo") {
        const freshness = frameClock.current.sample(
          visualModeRef.current
            ? (stamp?.mediaTime ?? null)
            : video && video.readyState >= 2
              ? video.currentTime
              : null,
          now
        );
        if (freshness === "stalled" && running.current) {
          running.current = false;
          setIsRunning(false);
          tracker.current.invalidate(now, "Keine neuen Videobilder empfangen.");
          visualTracker.current.stop(
            (video?.currentTime ?? 0) * 1000,
            "Keine neuen Videobilder empfangen."
          );
          publishVisual();
          setNotice(
            "Bildquelle steht still. Verbindung prüfen, dann die Beobachtung fortsetzen und Zuordnungen erneut prüfen."
          );
          publish();
        }
        freshFrame = freshness === "fresh";
      }
      // The timer remains a stall watchdog; it must never invent visual frames.
      if (visualModeRef.current && !stamp) return;
      if (visualModeRef.current && running.current && stamp) {
        const state = videoFrameClock.current.sample(stamp);
        if (state === "duplicate") return;
        if (state === "gap") {
          visualTracker.current.stop(
            stamp.mediaTime * 1000,
            "Videobilder fehlen; weiterer Weg bleibt offen."
          );
          setNotice(
            "Videobilder fehlen. Die bisherigen Bildwege bleiben gespeichert; zum erneuten Markieren neu einrichten."
          );
          publishVisual();
        }
      }
      const ratio =
        mode.current === "demo" || !video?.videoWidth
          ? 1.6
          : video.videoWidth / video.videoHeight;
      const w = Math.round(960 * Math.min(1, ratio)),
        h = Math.round(w / ratio);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        setDimensions({ w, h });
        if (background.current) {
          background.current = null;
          running.current = false;
          setCalibrated(false);
          setIsRunning(false);
          tracker.current.invalidate(now, "Bildformat geändert.");
          publish();
        }
      }
      if (mode.current === "demo")
        drawDemo(
          ctx,
          demoStart.current === null ? null : now - demoStart.current,
          now < occludeUntil.current
        );
      else if (video && video.readyState >= 2) ctx.drawImage(video, 0, 0, w, h);
      else return;
      // Redraw paused frames too: canvas resizing / React refresh can clear the
      // preview. Only fresh decoded frames may advance either tracker.
      if (!freshFrame) return;
      if (visualModeRef.current && running.current && video && !video.paused) {
        visualTracker.current.update(
          ctx.getImageData(0, 0, w, h),
          stamp!.mediaTime * 1000
        );
        // Track every delivered frame, but don't rerender the whole panel at 60 Hz.
        if (now - lastVisualPublish >= 100) {
          publishVisual();
          lastVisualPublish = now;
        }
        countFrame(now);
        return;
      }
      if (
        !background.current ||
        !running.current ||
        (mode.current === "video" && video?.paused)
      )
        return;
      const result = detectObjects(
        ctx.getImageData(0, 0, w, h),
        background.current,
        settingsRef.current
      );
      if (result.unstable) {
        tracker.current.invalidate(now, "Große Bildänderung oder Verdeckung.");
        setNotice(
          "Arbeitsfläche stark verändert oder verdeckt. Bitte Hände entfernen; bei verschobener Kamera neu einrichten."
        );
        tracker.current.update([], now, configRef.current.zones);
      } else
        tracker.current.update(result.detections, now, configRef.current.zones);
      const newEvents = tracker.current.events.filter(
        (e) =>
          e.id > lastEvent &&
          ["assigned", "entered", "gap", "ambiguous"].includes(e.type)
      );
      if (newEvents.length) {
        const preview = document.createElement("canvas");
        preview.width = 480;
        preview.height = (480 * h) / w;
        preview
          .getContext("2d")
          ?.drawImage(canvas, 0, 0, preview.width, preview.height);
        const image = preview.toDataURL("image/jpeg", 0.65);
        setEvidence((previous) =>
          [
            ...previous,
            ...newEvents.map((e) => ({ eventId: e.id, at: now, image })),
          ].slice(-32)
        );
      }
      lastEvent = tracker.current.events.at(-1)?.id ?? lastEvent;
      publish();
      countFrame(now);
    };
    const timer = window.setInterval(() => processFrame(), 100);
    const video = videoRef.current;
    const generation = starting.current;
    const unsubscribe =
      source === "video" && video
        ? observeVideoFrames(video, (stamp) => {
            if (generation !== starting.current) return;
            decodedFrame.current = stamp;
            if (visualModeRef.current) processFrame(stamp);
          })
        : null;
    const visibility = () => {
      if (document.hidden) clearActivePackage();
      if (document.hidden && running.current) {
        running.current = false;
        setIsRunning(false);
        tracker.current.invalidate(Date.now(), "App im Hintergrund.");
        visualTracker.current.stop(
          (videoRef.current?.currentTime ?? 0) * 1000,
          "App im Hintergrund."
        );
        publishVisual();
        setNotice(
          "App war im Hintergrund. Zum Fortsetzen Beobachtung starten und Zuordnungen prüfen."
        );
        publish();
      }
    };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      clearInterval(timer);
      unsubscribe?.();
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [publish, publishVisual, source, sourceVersion, clearActivePackage]);
  useEffect(() => {
    const generationRef = starting;
    const pause = (event: Event) => {
      if (ownPause.current || !backgroundPaused.current) return;
      const detail = (event as CustomEvent<PauseCameraEventDetail>).detail;
      if (detail) detail.claimed = true;
      clearSource(false);
      setNotice(
        "Die Kamera wird für einen Anruf oder eine andere Funktion gebraucht."
      );
      detail?.complete();
    };
    window.addEventListener(VIDEO_CALL_PAUSE_CAMERA_EVENT, pause);
    return () => {
      generationRef.current++;
      window.removeEventListener(VIDEO_CALL_PAUSE_CAMERA_EVENT, pause);
      stream.current?.getTracks().forEach((t) => t.stop());
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      if (backgroundPaused.current) {
        backgroundPaused.current = false;
        resumeBackgroundCamera();
      }
    };
  }, [clearSource]);
  const capturePackageFrame = useCallback((): PackageFrame | null => {
    const video = videoRef.current;
    if (
      mode.current !== "camera" ||
      document.hidden ||
      !video ||
      video.readyState < 2 ||
      !frameClock.current.isRecent(Date.now())
    )
      return null;
    const canvas = document.createElement("canvas");
    const crop = PACKAGE_CROP;
    const width = video.videoWidth * crop.w,
      height = video.videoHeight * crop.h;
    if (!width || !height) return null;
    const scale = Math.min(1, 1800 / Math.max(width, height));
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    // Crop the camera's original pixels, never the reduced tracking preview.
    ctx.drawImage(
      video,
      video.videoWidth * crop.x,
      video.videoHeight * crop.y,
      width,
      height,
      0,
      0,
      canvas.width,
      canvas.height
    );
    const preview = document.createElement("canvas");
    preview.width = 160;
    preview.height = Math.max(3, Math.round((160 * height) / width));
    const small = preview.getContext("2d");
    if (!small) return null;
    small.drawImage(canvas, 0, 0, preview.width, preview.height);
    return {
      image: canvas.toDataURL("image/jpeg", 0.9),
      pixels: ctx.getImageData(0, 0, canvas.width, canvas.height),
      capturedAt: Date.now(),
      sourceVersion: starting.current,
      quality: packageFrameQuality(
        small.getImageData(0, 0, preview.width, preview.height)
      ),
    };
  }, []);
  return {
    videoRef,
    canvasRef,
    visualMode,
    visualTracks,
    visualSampling,
    markVisualObject,
    clearVisualObjects,
    startVisualObservation,
    source,
    sourceVersion,
    packageEvidence,
    activePackage,
    confirmPackage,
    clearActivePackage,
    calibrated,
    tracks,
    events,
    evidence,
    error,
    setError,
    notice,
    devices,
    fps,
    dimensions,
    settings,
    setSettings,
    startCamera,
    openVideo,
    startDemo,
    calibrate,
    toggleRunning,
    isRunning,
    clearSource,
    ready,
    setReady,
    assign,
    capturePackageFrame,
    simulateOcclusion: () => {
      occludeUntil.current = Date.now() + 1800;
    },
    droppedEvents: tracker.current.droppedEvents,
    segments,
  };
}
export type Station = ReturnType<typeof useStation>;
