import { getCameraUserMedia } from "@/lib/cameraActivity";
import { useDeviceText } from "@/components/DeviceAddress/context";
import { LetterVoice, localVoice, pageAt, rates, splitLetter, type ReadingPart } from "./localReading";
import { preferredCameraConstraints } from "@/lib/cameraControl";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AccessibleButton,
  ActionGroup,
  ContentNavigation,
  PatientScreen,
  ScreenTitle,
  StatusIndicator,
} from "@/components/DeviceUI";
import {
  type RegisteredScreenAction,
  useDeviceControl,
  useRegisterActiveAppControls,
} from "@/components/DeviceControl";
import { useVideoCall } from "@/components/VideoCall";
import {
  pauseBackgroundCamera,
  resumeBackgroundCamera,
  VIDEO_CALL_PAUSE_CAMERA_EVENT,
  type PauseCameraEventDetail,
} from "@/components/VideoCall/mediaSession";
import { getDeviceCredential } from "@/lib/devicePairing";
import {
  documentCaptureRegion,
  documentPages,
  layoutDocumentPages,
} from "./documentPages";
import styles from "./documentCamera.module.scss";
import ZoomableImage from "./ZoomableImage";

type Capture = {
  image: string;
  captureId: string;
  text: string;
  saved: boolean;
};
export default function DocumentCamera({
  mode,
  onReturn,
}: {
  mode: "reader" | "scanner";
  onReturn: () => void;
}) {
  const t = useDeviceText();
  const { callState } = useVideoCall();
  const { playbackVolumePercent: effectiveVolumePercent } = useDeviceControl();
  const callPhase = useRef(callState.phase);
  callPhase.current = callState.phase;
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const epoch = useRef(0),
    ownPause = useRef(false),
    backgroundPaused = useRef(false);
  const pending = useRef(false);
  const request = useRef<AbortController | null>(null);
  const [live, setLive] = useState(false),
    [starting, setStarting] = useState(false),
    [ready, setReady] = useState(false);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [activeCamera, setActiveCamera] = useState("");
  const [capture, setCapture] = useState<Capture | null>(null);
  const captureRef = useRef(capture);
  captureRef.current = capture;
  const [documentOnly, setDocumentOnly] = useState(mode === "scanner");
  const [busy, setBusy] = useState(false);
  const [noText, setNoText] = useState(false);
  const [imageZoom, setImageZoom] = useState(1);
  const [message, setMessage] = useState(""),
    [error, setError] = useState("");
  const reading = mode === "reader";
  const [speechState, setSpeechState] = useState<"idle" | "playing" | "error">("idle");
  const [rateIndex, setRateIndex] = useState(0);
  const [lastPart, setLastPart] = useState<ReadingPart | null>(null);
  const [hasVoice, setHasVoice] = useState(() => Boolean(localVoice()));
  const canRecognize = typeof Worker === "function" && typeof WebAssembly === "object";
  const canSpeak = hasVoice && ["idle", "ended", "error"].includes(callState.phase);
  const sentences = useMemo(() => splitLetter(capture?.text || ""), [capture?.text]);
  useEffect(() => {
    const refresh = () => setHasVoice(Boolean(localVoice()));
    window.speechSynthesis?.addEventListener("voiceschanged", refresh);
    return () => window.speechSynthesis?.removeEventListener("voiceschanged", refresh);
  }, []);
  const [textView, setTextView] = useState(false),
    [zoom, setZoom] = useState(1),
    [page, setPage] = useState(0);
  const readingArea = useRef<HTMLDivElement>(null);
  const textElement = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState({
    width: 0,
    height: 0,
    font: "",
    lineHeight: 32,
  });
  const speaking = speechState === "playing";
  const pages = useMemo(() => {
    const text = capture?.text || "";
    const context = document.createElement("canvas").getContext("2d");
    if (!context || !layout.width || !layout.height)
      return documentPages(text, zoom > 1 ? 150 : 260);
    context.font = layout.font;
    return layoutDocumentPages(
      text,
      layout.width - 4,
      Math.max(1, Math.floor(layout.height / layout.lineHeight) - 1),
      (value) => context.measureText(value).width
    );
  }, [capture?.text, zoom, layout]);
  const currentPages = useRef(pages);
  currentPages.current = pages;
  const speaker = useMemo(() => new LetterVoice(setSpeechState, (part, offset) => {
    setLastPart(part);
    setPage(pageAt(currentPages.current, offset));
  }), []);
  const total = reading && textView ? pages.length : 1;
  const pageStart = pages.slice(0, page).join("").length;
  const pageEnd = pageStart + (pages[page]?.length || 0);
  const paragraphs = [...new Set(sentences.filter(part =>
    part.start < pageEnd && part.end > pageStart).map(part => part.paragraph))];
  useEffect(() => {
    const area = readingArea.current,
      paragraph = textElement.current;
    if (!area || !paragraph) return;
    const observer = new ResizeObserver(() => {
      const style = getComputedStyle(paragraph);
      const padding = getComputedStyle(area);
      // Always reserve the standard navigation height to avoid pagination/layout oscillation.
      const navigationReserve = 145;
      const available =
        area.clientHeight -
        parseFloat(padding.paddingTop) -
        parseFloat(padding.paddingBottom);
      const height = Math.min(
        available,
        window.innerHeight - 145 - navigationReserve - 64
      );
      setLayout({
        width: paragraph.clientWidth,
        height: Math.max(40, height),
        font: style.font,
        lineHeight: parseFloat(style.lineHeight),
      });
    });
    observer.observe(area);
    observer.observe(paragraph);
    return () => observer.disconnect();
  }, [capture?.captureId, reading, textView, zoom]);
  useEffect(() => {
    setPage((value) => Math.min(value, total - 1));
  }, [total]);
  const stopSpeech = useCallback(() => speaker.stop(), [speaker]);
  const release = useCallback((resume = true) => {
    epoch.current++;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    setLive(false);
    setStarting(false);
    setReady(false);
    if (backgroundPaused.current) {
      backgroundPaused.current = false;
      if (resume) resumeBackgroundCamera();
    }
  }, []);
  const cancelRequest = useCallback(() => {
    request.current?.abort();
    request.current = null;
    pending.current = false;
    setBusy(false);
  }, []);
  useEffect(() => {
    const pause = (event: Event) => {
      if (ownPause.current || !backgroundPaused.current) return;
      const detail = (event as CustomEvent<PauseCameraEventDetail>).detail;
      if (detail) detail.claimed = true;
      release(false);
      stopSpeech();
      setMessage("Die Kamera wird für eine andere Funktion gebraucht.");
      detail?.complete();
    };
    const hide = () => {
      if (document.hidden) {
        release();
        stopSpeech();
      }
    };
    window.addEventListener(VIDEO_CALL_PAUSE_CAMERA_EVENT, pause);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener(VIDEO_CALL_PAUSE_CAMERA_EVENT, pause);
      document.removeEventListener("visibilitychange", hide);
      release();
      cancelRequest();
      stopSpeech();
    };
  }, [release, cancelRequest, stopSpeech]);
  useEffect(() => {
    if (!["idle", "ended", "error"].includes(callState.phase)) stopSpeech();
  }, [callState.phase, stopSpeech]);
  useEffect(() => {
    speaker.setVolume(effectiveVolumePercent);
  }, [speaker, effectiveVolumePercent]);

  useEffect(() => {
    const media = navigator.mediaDevices;
    if (!media?.enumerateDevices) return;
    let cancelled = false;
    const refresh = async () => {
      try {
        const devices = await media.enumerateDevices();
        if (!cancelled) setCameras(devices.filter((device) => device.kind === "videoinput" && device.deviceId));
      } catch {
        // Discovery must not interrupt the live preview.
      }
    };
    void refresh();
    media.addEventListener("devicechange", refresh);
    return () => {
      cancelled = true;
      media.removeEventListener("devicechange", refresh);
    };
  }, [live]);

  const start = async (deviceId?: string) => {
    if (starting || pending.current) return;
    if (!deviceId && (live || backgroundPaused.current)) return;
    if (!["idle", "ended", "error"].includes(callPhase.current)) {
      setError("Beende zuerst den Anruf, damit die Kamera frei ist.");
      return;
    }
    stopSpeech();
    setError("");
    setMessage("");
    if (deviceId) {
      stream.current?.getTracks().forEach((track) => track.stop());
      stream.current = null;
      if (video.current) video.current.srcObject = null;
      setLive(false);
      setReady(false);
    }
    setStarting(true);
    const generation = ++epoch.current;
    try {
      if (!backgroundPaused.current) {
        ownPause.current = true;
        const pause = pauseBackgroundCamera();
        ownPause.current = false;
        backgroundPaused.current = true;
        await pause;
      }
      if (generation !== epoch.current) return;
      const acquired = await getCameraUserMedia({
        audio: false,
        video: deviceId
          ? { deviceId: { exact: deviceId }, width: { ideal: 2560 }, height: { ideal: 1440 } }
          : preferredCameraConstraints({ width: { ideal: 2560 }, height: { ideal: 1440 } }),
      });
      if (generation !== epoch.current) {
        acquired.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = acquired;
      setActiveCamera(acquired.getVideoTracks()[0]?.getSettings().deviceId || "");
      setLive(true);
      setStarting(false);
      setCapture(null);
      setPage(0);
      setZoom(1);
      setImageZoom(1);
      setTextView(false);
      if (video.current) {
        video.current.srcObject = acquired;
        await video.current.play();
      }
    } catch {
      if (generation === epoch.current) {
        release();
        setError(
          "Die Kamera ist nicht verfügbar. Prüfe den Kamerazugriff und versuche es erneut."
        );
      }
    }
  };
  const switchCamera = async () => {
    if (cameras.length < 2 || !live) return;
    const index = cameras.findIndex((camera) => camera.deviceId === activeCamera);
    await start(cameras[(index + 1) % cameras.length].deviceId);
  };
  const post = async (
    endpoint: string,
    body: Record<string, unknown>,
    controller: AbortController
  ) => {
    if (mode !== "scanner") throw new Error("Lokale Aufnahme.");
    const credential = getDeviceCredential();
    if (!credential) throw new Error("Das Gerät muss zuerst verbunden werden.");
    const response = await fetch(`/api/device-pairing/${endpoint}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-device-key": credential.deviceApiKey,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok)
      throw new Error(
        response.status === 507
          ? "Der Online-Speicher ist voll. Bitte deine Betreuung, Platz zu schaffen."
          : response.status === 401 || response.status === 403
          ? "Die Verbindung zum Patienten muss überprüft werden."
          : endpoint === "document-reading" && response.status === 422
          ? "Der Text konnte nicht erkannt werden. Du kannst das Foto trotzdem für deine Betreuung speichern oder neu aufnehmen."
          : "Die Verbindung ist gerade nicht verfügbar. Dein Bild bleibt hier. Versuche es erneut."
      );
    return response.json();
  };
  const recognize = async (item = captureRef.current) => {
    if (!item || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setNoText(false);
    setMessage("Der Text wird erkannt. Du kannst das Dokument jetzt weglegen.");
    const controller = new AbortController();
    request.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 65_000);
    try {
      const result = reading
        ? await (await import("./localOcr")).readLetter(item.image, controller.signal)
        : await post("document-reading", { image: item.image }, controller);
      if (request.current !== controller) return;
      const text =
        typeof result.text === "string" ? result.text.slice(0, 30_000) : "";
      const next = { ...item, text };
      captureRef.current = next;
      setCapture(next);
      setTextView(reading && Boolean(text));
      setPage(0);
      setNoText(reading && !text.trim());
      setMessage(
        !reading
          ? "Prüfe die Aufnahme. Mit „Für Betreuung speichern“ legst du das Dokument online ab."
          : !text.trim() ? "" : result.truncated
          ? "Es wurde nur ein Teil erkannt. Nimm den restlichen Text einzeln auf."
          : "Der erkannte Text kann Fehler enthalten."
      );
    } catch (reason) {
      if (request.current === controller) {
        setMessage("");
        setError(
          reading ? "Der Text konnte auf diesem Gerät nicht erkannt werden. Das Bild lässt sich vergrößern."
            : reason instanceof Error && reason.name !== "AbortError"
              ? reason.message
              : "Die Texterkennung hat zu lange gedauert. Versuche es erneut."
        );
      }
    } finally {
      window.clearTimeout(timeout);
      if (request.current === controller) {
        pending.current = false;
        request.current = null;
        setBusy(false);
      }
    }
  };
  const takePicture = () => {
    if (!stream.current || !ready || pending.current) return;
    try {
      const source = video.current;
      if (!source?.videoWidth) throw new Error("No frame");
      const rect = documentCaptureRegion(
        source.videoWidth,
        source.videoHeight,
        documentOnly
      );
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 2400 / Math.max(rect.width, rect.height));
      canvas.width = Math.round(rect.width * scale);
      canvas.height = Math.round(rect.height * scale);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("No canvas");
      context.drawImage(
        source,
        rect.x,
        rect.y,
        rect.width,
        rect.height,
        0,
        0,
        canvas.width,
        canvas.height
      );
      const next = {
        image: canvas.toDataURL("image/jpeg", 0.92),
        captureId: crypto.randomUUID(),
        text: "",
        saved: false,
      };
      release();
      captureRef.current = next;
      setCapture(next);
      setTextView(false);
      setPage(0);
      if (!reading || canRecognize) void recognize(next);
      else setMessage("Dieses Gerät unterstützt nur die Bildlupe.");
    } catch {
      release();
      setError(
        "Das Bild konnte nicht aufgenommen werden. Versuche es erneut."
      );
    }
  };
  const save = async () => {
    const item = captureRef.current;
    if (mode !== "scanner" || !item || item.saved || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setMessage("Das Dokument wird online gespeichert …");
    const controller = new AbortController();
    request.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 65_000);
    try {
      await post(
        "document-scans",
        { image: item.image, captureId: item.captureId, text: item.text },
        controller
      );
      if (request.current !== controller) return;
      const next = { ...item, saved: true };
      captureRef.current = next;
      setCapture(next);
      setMessage(
        "Online gespeichert. Deine Betreuung kann das Dokument jetzt in der Companion-App öffnen."
      );
    } catch (reason) {
      if (request.current === controller) {
        setMessage("");
        setError(
          reason instanceof Error && reason.name !== "AbortError"
            ? reason.message
            : "Speichern konnte nicht bestätigt werden. Versuche es erneut; das Dokument wird nur einmal abgelegt."
        );
      }
    } finally {
      window.clearTimeout(timeout);
      if (request.current === controller) {
        request.current = null;
        pending.current = false;
        setBusy(false);
      }
    }
  };
  const readParts = (parts: ReadingPart[], rate = rateIndex) => {
    const text = captureRef.current?.text;
    if (!reading || !text || !parts.length || !canSpeak) return;
    setTextView(true);
    speaker.speak(text, parts, rates[rate].rate);
  };
  const speak = () => {
    if (speaking) stopSpeech();
    else readParts(sentences.filter(part => part.end > (textView ? pageStart : 0)));
  };
  const changeRate = () => {
    const next = (rateIndex + 1) % rates.length;
    setRateIndex(next);
    if (speaking && lastPart) speaker.changeRate(rates[next].rate);
    return { message: "Vorlesetempo " + rates[next].label };
  };
  const repeat = () => {
    if (lastPart) readParts([lastPart]);
    return { message: "Der letzte Satz wird wiederholt." };
  };
  const changePage = (delta: number) => {
    stopSpeech();
    setPage((value) => Math.max(0, Math.min(total - 1, value + delta)));
    return { message: "Der Ausschnitt wird angezeigt." };
  };
  const back = () => {
    cancelRequest();
    stopSpeech();
    if (capture || live || starting) {
      release();
      setCapture(null);
      captureRef.current = null;
      setLastPart(null);
      setError("");
      setMessage("");
      setNoText(false);
    } else onReturn();
    return { message: "Zurück." };
  };
  const changeSize = () => {
    if (!captureRef.current || !reading)
      throw new Error("Öffne zuerst Lesen und Lupe.");
    stopSpeech();
    if (textView) setZoom((value) => (value === 3 ? 1 : value + 1));
    else setImageZoom((value) => (value >= 5 ? 1 : Math.min(5, Math.floor(value) + 1)));
    setPage(0);
    return { message: "Die Größe wurde geändert." };
  };
  const toggleView = () => {
    if (!captureRef.current?.text || !reading)
      throw new Error("Es ist noch kein Text verfügbar.");
    stopSpeech();
    setTextView((value) => !value);
    setPage(0);
    return { message: "Die Ansicht wurde gewechselt." };
  };
  const paragraphAction: RegisteredScreenAction = {
    id: "read_paragraph",
    description: "Sichtbaren Absatz von oben gezählt vorlesen.",
    endAssistantSession: true,
    parameters: {
      type: "object", properties: { number: { type: "integer", minimum: 1 } },
      required: ["number"], additionalProperties: false,
    },
    parseArguments: ({ number }) => {
      if (typeof number !== "number" || !Number.isInteger(number) || number < 1 || number > paragraphs.length)
        throw new Error("Dieser Absatz ist nicht sichtbar.");
      return { number };
    },
    execute: ({ number }) => {
      readParts(sentences.filter(part => part.paragraph === paragraphs[Number(number) - 1]));
      return { message: "Der Absatz wird vorgelesen." };
    },
  };
  const actions = [
    ...(live && cameras.length > 1 ? [{
      id: "switch_camera",
      description: "Zur nächsten Kamera wechseln.",
      endAssistantSession: true,
      execute: async () => {
        await switchCamera();
        return { message: "Kamerastatus wird angezeigt." };
      },
    }] : []),
    ...(!capture && !live
      ? [
          {
            id: "start_camera",
            description: reading ? "Kamera zum Lesen starten." : "Kamera zum Scannen starten.",
            endAssistantSession: true,
            execute: async () => {
              await start();
              return { message: "Kamerastatus wird angezeigt." };
            },
          },
        ]
      : []),
    ...(live
      ? [
          {
            id: "capture",
            description: "Dokument sofort aufnehmen.",
            endAssistantSession: true,
            execute: () => {
              takePicture();
              return { message: "Aufnahmestatus wird angezeigt." };
            },
          },
        ]
      : []),
    ...(capture && reading
      ? [
          ...(capture.text && canSpeak ? [
            ...(textView && paragraphs.length ? [paragraphAction] : []),
            { id: "change_rate", description: "Vorlesetempo wechseln.", execute: changeRate, endAssistantSession: true },
            ...(lastPart ? [{ id: "repeat_sentence", description: "Letzten Satz wiederholen.", execute: repeat, endAssistantSession: true }] : []),
            {
              id: "read",
              description: "Erkannten Text vorlesen oder Vorlesen stoppen.",
              endAssistantSession: true,
              execute: () => {
                speak();
                return { message: "Vorlesestatus wird angezeigt." };
              },
            },
          ] : []),
          {
            id: "change_size",
            description: "Vergrößerung oder Schriftgröße ändern.",
            execute: changeSize,
          },
          ...(capture.text
            ? [
                {
                  id: "toggle_view",
                  description: "Zwischen Bild und erkanntem Text wechseln.",
                  execute: toggleView,
                },
              ]
            : [
                {
                  id: "recognize",
                  description: "Text in der Aufnahme erneut erkennen.",
                  execute: async () => {
                    await recognize();
                    return { message: "Der Erkennungsstatus wird angezeigt." };
                  },
                },
              ]),
        ]
      : []),
    ...(capture && !reading
      ? [
          {
            id: "retake",
            description: "Ein weiteres Dokument oder die aktuelle Seite neu aufnehmen.",
            endAssistantSession: true,
            execute: async () => {
              await start();
              return { message: "Kamerastatus wird angezeigt." };
            },
          },
          {
            id: "save",
            description: "Dokument online für die Betreuung speichern.",
            execute: async () => {
              await save();
              return { message: "Der Speicherstatus wird angezeigt." };
            },
          },
        ]
      : []),
  ];
  useRegisterActiveAppControls({
    id: `document-${mode}`,
    label: mode === "reader" ? "Lesen & Lupe" : "Scannen",
    back,
    previous: () => changePage(-1),
    next: () => changePage(1),
    actions,
    getState: () => ({
      cameraActive: live,
      hasCapture: Boolean(capture),
      hasText: Boolean(capture?.text),
      visibleParagraphs: reading && textView ? paragraphs.length : 0,
      saved: capture?.saved === true,
      busy,
    }),
    getNavigation: () => ({
      kind: "page",
      current: page + 1,
      total,
      currentLabel: `${page + 1} von ${total}`,
      previousLabel: "Vorherige Seite",
      nextLabel: "Nächste Seite",
      hasPrevious: page > 0,
      hasNext: page < total - 1,
    }),
  });
  return (
    <PatientScreen
      ariaLabel={mode === "reader" ? "Lesen und Lupe" : "Dokument scannen"}
      onReturn={back}
      returnAriaLabel={
        capture || live || starting
          ? "Zurück zur Vorbereitung"
          : "Zurück zum Hauptmenü"
      }
      contentClassName={styles.content}
    >
      {!capture && !live && !starting ? (
        <div className={styles.intro}>
          <ScreenTitle>{reading ? "Lesen & Lupe" : "Dokument scannen"}</ScreenTitle>
          <p className={styles.introInstruction}>
            {reading
              ? "Text vergrößern oder vorlesen lassen."
              : t("Ein Dokument für deine Betreuung speichern.")}
          </p>
          <p className={styles.introNote}>
            {t("Halte das Dokument vor die Kamera.")}<br />
            {reading
              ? "Bild und Text bleiben auf diesem Gerät."
              : t("Zur Texterkennung wird das Foto bei der Aufnahme online übertragen.")}
          </p>
          <AccessibleButton intent="primary" onClick={() => void start()}>
            Kamera starten
          </AccessibleButton>
        </div>
      ) : null}
      <div className={styles.preview} hidden={!live && !starting}>
        <div className={styles.cameraFrame}>
          <video
            ref={video}
            autoPlay
            playsInline
            muted
            onLoadedData={() => setReady(true)}
          />
          {documentOnly && live && (
            <div className={styles.guide} aria-hidden="true" />
          )}
        </div>
      </div>
      {starting && (
        <StatusIndicator announce kind="info">
          Die Kamera wird vorbereitet …
        </StatusIndicator>
      )}
      {live && (
        <>
          <p>
            {t("Halte alle Seitenränder")}{" "}
            {documentOnly ? "in den Rahmen" : "ins Bild"}. Auf scharfe
            Schrift und gutes Licht achten.
          </p>
          <ActionGroup className={styles.captureActions}>
            <AccessibleButton
              intent="primary"
              disabled={!ready}
              onClick={takePicture}
            >
              Jetzt aufnehmen
            </AccessibleButton>
            <AccessibleButton
              onClick={() => setDocumentOnly((value) => !value)}
            >
              {documentOnly
                ? "Ganzes Bild verwenden"
                : "Dokumentrahmen verwenden"}
            </AccessibleButton>
            {cameras.length > 1 && (
              <AccessibleButton onClick={() => void switchCamera()}>
                Kamera wechseln
              </AccessibleButton>
            )}
          </ActionGroup>
        </>
      )}
      {capture && (
        <>
          <div className={styles.toolbar} data-letter={reading || undefined}>
            <ActionGroup>
              {!reading && (
                <>
                  <AccessibleButton
                    intent="primary"
                    disabled={busy || capture.saved}
                    onClick={() => void save()}
                  >
                    {capture.saved ? "Gespeichert" : "Für Betreuung speichern"}
                  </AccessibleButton>
                  <AccessibleButton disabled={busy} onClick={() => void start()}>
                    {capture.saved ? "Weiteres Dokument scannen" : "Neu aufnehmen"}
                  </AccessibleButton>
                </>
              )}
              {reading && (
                <>
                  <AccessibleButton
                    intent="primary"
                    disabled={!capture.text || !canSpeak}
                    onClick={speak}
                  >
                    {speaking ? "Vorlesen stoppen" : "Vorlesen"}
                  </AccessibleButton>
                  {textView && hasVoice && <>
                    <AccessibleButton disabled={!canSpeak} onClick={changeRate}>Tempo {rates[rateIndex].label}</AccessibleButton>
                    <AccessibleButton disabled={!canSpeak || !lastPart} onClick={repeat}>Satz wiederholen</AccessibleButton>
                  </>}
                  <AccessibleButton onClick={changeSize}>
                    {textView ? `Größe ${zoom}` : `Zoom ${Number(imageZoom.toFixed(1))}×`}
                  </AccessibleButton>
                  {capture.text ? (
                    <AccessibleButton onClick={toggleView}>
                      {textView ? "Zum Bild" : "Zum Text"}
                    </AccessibleButton>
                  ) : (
                    <AccessibleButton
                      disabled={busy || !canRecognize}
                      onClick={() => void recognize()}
                    >
                      Text erkennen
                    </AccessibleButton>
                  )}
                </>
              )}
            </ActionGroup>
          </div>
          <div ref={readingArea} className={styles.readingArea}>
            {reading && textView ? (
              <div
                ref={textElement}
                className={`${styles.text} ${
                  zoom === 3
                    ? styles.largestText
                    : zoom === 2
                    ? styles.largeText
                    : ""
                }`}
              >
                {paragraphs.map(paragraph => {
                  const parts = sentences.filter(part => part.paragraph === paragraph);
                  return <AccessibleButton key={paragraph} kind="hidden" disabled={!canSpeak}
                    className={styles.paragraph} onClick={() => readParts(parts)}>
                    <span>{parts.map(part => {
                      const excerpt = capture.text.slice(Math.max(pageStart, part.start), Math.min(pageEnd, part.end));
                      return lastPart === part
                        ? <mark key={part.start}>{excerpt}</mark>
                        : <span key={part.start}>{excerpt}</span>;
                    })}</span>
                  </AccessibleButton>;
                })}
              </div>
            ) : (
              <ZoomableImage
                key={capture.captureId}
                src={capture.image}
                zoom={reading ? imageZoom : 1}
                onZoom={setImageZoom}
                enabled={reading}
              />
            )}
          </div>
        </>
      )}
      {noText && capture && (
        <div className={styles.noTextNotice}>
          <div role="status">
            <strong>Kein lesbarer Text erkannt</strong>
            <p>{t("Du kannst das Bild vergrößern oder neu aufnehmen.")}</p>
          </div>
          <AccessibleButton onClick={() => setNoText(false)}>
            Hinweis schließen
          </AccessibleButton>
        </div>
      )}
      {message && !speaking && speechState !== "error" && !error && (
        <StatusIndicator announce kind={capture?.saved ? "success" : "info"}>
          {reading && capture?.text && textView && canSpeak && "Zum Vorlesen einen Absatz antippen. "}{t(message)}
        </StatusIndicator>
      )}
      {error && (
        <StatusIndicator announce kind="error">
          {t(error)}
        </StatusIndicator>
      )}
      {reading && capture?.text && !hasVoice && (
        <StatusIndicator announce kind="warning">Zum Vorlesen fehlt eine deutsche Stimme auf diesem Gerät.</StatusIndicator>
      )}
      {reading && speechState === "error" && (
        <StatusIndicator announce kind="error">
          Vorlesen konnte nicht starten. Bitte erneut versuchen.</StatusIndicator>
      )}
      {capture && reading && total > 1 && (
        <ContentNavigation
          ariaLabel="Dokumentseiten"
          controllerEnabled={false}
          statusTitle="Dokument"
          previousDisabled={page === 0}
          nextDisabled={page >= total - 1}
          onPrevious={() => changePage(-1)}
          onNext={() => changePage(1)}
          status={`${page + 1} von ${total}`}
        />
      )}
    </PatientScreen>
  );
}
