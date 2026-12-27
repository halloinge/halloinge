import { Actions, Button, Hint, Pressable } from "ui";
import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { AppIcon } from "ui/AppIcon";
import { IconBrush, IconRotate2, IconTrash, IconX } from "@tabler/icons-react";
import {
  paintingOperationId,
  SHARED_PAINT_COLORS,
  type PaintingSessionMessage,
  type PaintingSessionState,
  type SharedPaintingStroke,
} from "./paintingProtocol";
import styles from "./livePaintingSession.module.scss";

type LivePaintingSessionProps = {
  remoteStream: MediaStream | null;
  localStream: MediaStream | null;
  audioOutputDeviceId: string;
  peerLabel: string;
  session: PaintingSessionState;
  sendMessage: (message: PaintingSessionMessage) => boolean;
  onClose: () => void;
};

function normalizedPoint(
  clientX: number,
  clientY: number,
  bounds: DOMRect,
) {
  return {
    x: Math.max(0, Math.min(1, (clientX - bounds.left) / bounds.width)),
    y: Math.max(0, Math.min(1, (clientY - bounds.top) / bounds.height)),
  };
}

function drawStroke(
  context: CanvasRenderingContext2D,
  stroke: SharedPaintingStroke,
  width: number,
  height: number,
) {
  if (!stroke.points.length) return;
  const ratio = stroke.size === "small" ? 0.012 : stroke.size === "large" ? 0.045 : 0.025;
  const lineWidth = Math.max(3, Math.min(width, height) * ratio);
  const first = stroke.points[0];
  context.save();
  context.strokeStyle = stroke.color;
  context.fillStyle = stroke.color;
  context.lineWidth = lineWidth;
  context.lineCap = "round";
  context.lineJoin = "round";
  if (stroke.points.length === 1) {
    context.beginPath();
    context.arc(first.x * width, first.y * height, lineWidth / 2, 0, Math.PI * 2);
    context.fill();
  } else {
    context.beginPath();
    context.moveTo(first.x * width, first.y * height);
    stroke.points.slice(1).forEach((point) => {
      context.lineTo(point.x * width, point.y * height);
    });
    context.stroke();
  }
  context.restore();
}

export default function LivePaintingSession({
  remoteStream,
  localStream,
  audioOutputDeviceId,
  peerLabel,
  session,
  sendMessage,
  onClose,
}: LivePaintingSessionProps) {
  const [selectedColorIndex, setSelectedColorIndex] = useState(0);
  const [status, setStatus] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const activeStrokeRef = useRef<SharedPaintingStroke | null>(null);
  const strokesRef = useRef(session.strokes);

  const paintCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * pixelRatio);
    const pixelHeight = Math.round(height * pixelRatio);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, width, height);
    const strokes = activeStrokeRef.current
      ? [...strokesRef.current, activeStrokeRef.current]
      : strokesRef.current;
    strokes.forEach((stroke) => drawStroke(context, stroke, width, height));
  }, []);

  useEffect(() => {
    strokesRef.current = session.strokes;
    paintCanvas();
  }, [paintCanvas, session.strokes]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(paintCanvas);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [paintCanvas]);

  useEffect(() => {
    const video = remoteVideoRef.current as
      | (HTMLVideoElement & { setSinkId?: (id: string) => Promise<void> })
      | null;
    if (!video) return;
    video.srcObject = remoteStream;
    void video.play().catch(() => undefined);
    if (video.setSinkId && audioOutputDeviceId) {
      void video.setSinkId(audioOutputDeviceId).catch(() => undefined);
    }
  }, [audioOutputDeviceId, remoteStream]);

  useEffect(() => {
    if (!localVideoRef.current) return;
    localVideoRef.current.srcObject = localStream;
    void localVideoRef.current.play().catch(() => undefined);
  }, [localStream]);

  const startStroke = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (
      !session.sessionId ||
      !event.isPrimary ||
      (event.pointerType === "mouse" && event.button !== 0)
    ) {
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    activeStrokeRef.current = {
      id: paintingOperationId([
        ...session.strokes.map(({ id }) => id),
        ...(session.clearedThrough ? [session.clearedThrough] : []),
      ]),
      color: SHARED_PAINT_COLORS[selectedColorIndex].value,
      size: "medium",
      points: [
        normalizedPoint(
          event.clientX,
          event.clientY,
          event.currentTarget.getBoundingClientRect(),
        ),
      ],
    };
    paintCanvas();
  };

  const continueStroke = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const activeStroke = activeStrokeRef.current;
    if (!activeStroke || !event.isPrimary) return;
    event.preventDefault();
    const point = normalizedPoint(
      event.clientX,
      event.clientY,
      event.currentTarget.getBoundingClientRect(),
    );
    const previous = activeStroke.points[activeStroke.points.length - 1];
    if (Math.hypot(point.x - previous.x, point.y - previous.y) < 0.0015) return;
    activeStroke.points.push(point);
    paintCanvas();
  };

  const finishStroke = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const stroke = activeStrokeRef.current;
    if (!stroke || !event.isPrimary || !session.sessionId) return;
    event.preventDefault();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    activeStrokeRef.current = null;
    if (
      sendMessage({
        type: "painting-session.stroke",
        sessionId: session.sessionId,
        stroke,
      })
    ) {
      strokesRef.current = [...strokesRef.current, stroke].sort((left, right) =>
        left.id.localeCompare(right.id),
      );
      setStatus("Dein Malstrich ist für euch beide sichtbar.");
    } else {
      setStatus("Der Malstrich konnte nicht übertragen werden.");
    }
    paintCanvas();
  };

  const undo = () => {
    if (!session.sessionId || !session.strokes.length) return;
    const strokeId = session.strokes[session.strokes.length - 1].id;
    sendMessage({
      type: "painting-session.remove",
      sessionId: session.sessionId,
      operationId: paintingOperationId([strokeId]),
      strokeId,
    });
    setStatus("Der letzte Malstrich wurde zurückgenommen.");
  };

  const clear = () => {
    if (!session.sessionId || !session.strokes.length) return;
    sendMessage({
      type: "painting-session.clear",
      sessionId: session.sessionId,
      operationId: paintingOperationId([
        ...session.strokes.map(({ id }) => id),
        ...(session.clearedThrough ? [session.clearedThrough] : []),
      ]),
    });
    setStatus("Die gemeinsame Leinwand ist wieder leer.");
  };

  return (
    <main className={styles.session}>
      <header className={styles.header}>
        <span className={styles.icon} aria-hidden="true">
          <AppIcon icon={IconBrush} />
        </span>
        <div>
          <p>Gemeinsam mit {peerLabel}</p>
          <h1>Malen</h1>
        </div>
        <Button kind="secondary" type="button" onClick={onClose}>
          <AppIcon icon={IconX} />
          Schließen
        </Button>
      </header>

      <aside className={styles.videoBubble} aria-label="Laufender Videoanruf">
        {remoteStream ? (
          <video ref={remoteVideoRef} autoPlay playsInline />
        ) : (
          <span>Video wird verbunden …</span>
        )}
        {localStream ? (
          <video ref={localVideoRef} autoPlay muted playsInline />
        ) : null}
      </aside>

      <section className={styles.workspace}>
        <aside className={styles.tools} aria-label="Malwerkzeuge">
          <div className={styles.colors} role="group" aria-label="Farbe auswählen">
            {SHARED_PAINT_COLORS.map((color, index) => (
              <Pressable
                key={color.value}
                type="button"
                className={index === selectedColorIndex ? styles.selectedColor : ""}
                style={{ "--paint-color": color.value } as CSSProperties}
                onClick={() => setSelectedColorIndex(index)}
                aria-label={color.label}
                aria-pressed={index === selectedColorIndex}
              >
                <span />
              </Pressable>
            ))}
          </div>
          <Actions className={styles.actions}>
            <Button kind="secondary" type="button" onClick={undo} disabled={!session.strokes.length}>
              <AppIcon icon={IconRotate2} />
              Rückgängig
            </Button>
            <Button kind="danger--secondary" type="button" onClick={clear} disabled={!session.strokes.length}>
              <AppIcon icon={IconTrash} />
              Alles löschen
            </Button>
          </Actions>
        </aside>

        <div className={styles.canvasFrame}>
          <canvas
            ref={canvasRef}
            className={styles.canvas}
            aria-label="Gemeinsame Leinwand. Mit Finger, Maus oder Stift malen."
            onPointerDown={startStroke}
            onPointerMove={continueStroke}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
          />
        </div>
      </section>

      <Hint className={styles.status} role="status" aria-live="polite">
        {status || "Ihr könnt beide gleichzeitig auf der Leinwand malen."}
      </Hint>
    </main>
  );
}
