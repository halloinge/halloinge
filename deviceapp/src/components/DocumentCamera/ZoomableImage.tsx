import { useEffect, useRef, useState, type PointerEvent } from "react";
import { AccessibleButton } from "../AccessibleButton";
import styles from "./documentCamera.module.scss";

type Point = { x: number; y: number };
const center = (points: Point[]) => ({
  x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
  y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
});
const distance = (points: Point[]) =>
  Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);

export default function ZoomableImage({
  src,
  zoom,
  onZoom,
  enabled,
}: {
  src: string;
  zoom: number;
  onZoom: (zoom: number) => void;
  enabled: boolean;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const current = useRef({ zoom, pan });
  current.current = { zoom, pan };
  const constrain = (point: Point, scale: number): Point => {
    const box = viewport.current,
      picture = image.current;
    if (!box || !picture?.naturalWidth) return { x: 0, y: 0 };
    const fit = Math.min(
      box.clientWidth / picture.naturalWidth,
      box.clientHeight / picture.naturalHeight,
    );
    const maxX = Math.max(0, (picture.naturalWidth * fit * scale - box.clientWidth) / 2);
    const maxY = Math.max(0, (picture.naturalHeight * fit * scale - box.clientHeight) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, point.x)),
      y: Math.max(-maxY, Math.min(maxY, point.y)),
    };
  };
  useEffect(() => {
    setPan((value) => constrain(value, zoom));
  }, [zoom]);
  useEffect(() => {
    if (!viewport.current) return;
    const observer = new ResizeObserver(() =>
      setPan((value) => constrain(value, current.current.zoom)),
    );
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!enabled || !pointers.current.has(event.pointerId)) return;
    const before = [...pointers.current.values()];
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const after = [...pointers.current.values()];
    const from = center(before),
      to = center(after);
    let scale = current.current.zoom;
    if (before.length === 2 && distance(before) > 0) {
      scale = Math.max(1, Math.min(5, (scale * distance(after)) / distance(before)));
    }
    const next = constrain(
      { x: current.current.pan.x + to.x - from.x, y: current.current.pan.y + to.y - from.y },
      scale,
    );
    current.current = { zoom: scale, pan: next };
    onZoom(scale);
    setPan(next);
  };
  const end = (event: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
  };
  const enlarged = enabled && zoom > 1;
  const panBy = (x: number, y: number) => {
    const box = viewport.current;
    if (!box) return;
    setPan((point) =>
      constrain(
        {
          x: point.x - x * box.clientWidth * 0.4,
          y: point.y - y * box.clientHeight * 0.4,
        },
        zoom,
      ),
    );
  };
  return (
    <>
      <div
        ref={viewport}
        className={styles.imageViewport}
        data-enlarged={enlarged || undefined}
        tabIndex={enabled ? 0 : undefined}
        role="region"
        aria-label={
          enabled
            ? "Dokumentbild. Mit zwei Fingern zoomen und durch Ziehen verschieben. Mit Pfeiltasten verschieben, mit Plus und Minus zoomen."
            : "Aufnahme prüfen"
        }
        onPointerDown={(event) => {
          if (!enabled || event.button !== 0 || pointers.current.size >= 2) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        }}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
        onKeyDown={(event) => {
          if (!enabled) return;
          const delta: Record<string, Point> = {
            ArrowLeft: { x: 80, y: 0 },
            ArrowRight: { x: -80, y: 0 },
            ArrowUp: { x: 0, y: 80 },
            ArrowDown: { x: 0, y: -80 },
          };
          if (delta[event.key]) {
            event.preventDefault();
            setPan((value) =>
              constrain({ x: value.x + delta[event.key].x, y: value.y + delta[event.key].y }, zoom),
            );
          } else if (["+", "=", "-"].includes(event.key)) {
            event.preventDefault();
            onZoom(Math.max(1, Math.min(5, zoom + (event.key === "-" ? -0.25 : 0.25))));
          }
        }}
      >
        <img
          ref={image}
          src={src}
          alt="Aufgenommenes Dokument"
          draggable={false}
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
        />
      </div>
      {enlarged && (
        <div role="group" aria-label="Bildausschnitt verschieben" className={styles.panControls}>
          <AccessibleButton onClick={() => panBy(-1, 0)}>Links</AccessibleButton>
          <AccessibleButton onClick={() => panBy(1, 0)}>Rechts</AccessibleButton>
          <AccessibleButton onClick={() => panBy(0, -1)}>Oben</AccessibleButton>
          <AccessibleButton onClick={() => panBy(0, 1)}>Unten</AccessibleButton>
        </div>
      )}
    </>
  );
}
