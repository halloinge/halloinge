import { PointPicker, type DevicePoint } from "@/components/DeviceUI/PointPicker";
import { useDeviceText } from "@/components/DeviceAddress/context";
import ScreenTitle from "@/components/DeviceUI/ScreenTitle";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  AccessibleButton,
  ChoiceNavigation,
  ContentNavigation,
  ReturnButton,
  SelectableCard,
  SplitDetailLayout,
  Pressable,
} from "@/components/DeviceUI";
import { useRegisterActiveAppControls } from "@/components/DeviceControl";
import { useVideoCall } from "@/components/VideoCall";
import {
  COLORING_TEMPLATES,
  type ColoringTemplate,
} from "./coloringTemplates";
import {
  artworkFilename,
  brushWidth,
  normalizedPoint,
  PAINT_COLORS,
  type PaintStroke,
} from "./paintingModel";
import {
  paintingOperationId,
  type SharedPaintingStroke,
} from "./paintingProtocol";
import {
  emptyPaintingDraft,
  readPaintingDraft,
  restoreClearedStrokes,
  savePaintingDraft,
  type ColoringHistories,
} from "./paintingDraft";
import styles from "./paintingApp.module.scss";

type PaintingMode = "free" | "coloring";
type PaintingScreen = "mode" | "template" | "paint";

const PAPER_COLOR = "#ffffff";
const EXPORT_WIDTH = 1600;
const EXPORT_HEIGHT = 1120;

function canvasBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function drawStroke(
  context: CanvasRenderingContext2D,
  stroke: PaintStroke,
  width: number,
  height: number,
) {
  if (!stroke.points.length) return;
  const lineWidth = brushWidth(stroke.size, width, height);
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

function renderStrokeLayer(
  context: CanvasRenderingContext2D,
  strokes: readonly PaintStroke[],
  width: number,
  height: number,
) {
  context.clearRect(0, 0, width, height);
  strokes.forEach((stroke) => drawStroke(context, stroke, width, height));
}

function renderPainting(
  context: CanvasRenderingContext2D,
  strokes: readonly PaintStroke[],
  width: number,
  height: number,
) {
  context.fillStyle = PAPER_COLOR;
  context.fillRect(0, 0, width, height);

  const strokeCanvas = document.createElement("canvas");
  strokeCanvas.width = width;
  strokeCanvas.height = height;
  const strokeContext = strokeCanvas.getContext("2d");
  if (!strokeContext) return;
  renderStrokeLayer(strokeContext, strokes, width, height);
  context.drawImage(strokeCanvas, 0, 0);
}

async function coloringBlob(svg: SVGSVGElement) {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(EXPORT_WIDTH));
  clone.setAttribute("height", String(EXPORT_HEIGHT));
  const source = new XMLSerializer().serializeToString(clone);
  const sourceUrl = URL.createObjectURL(
    new Blob([source], { type: "image/svg+xml;charset=utf-8" }),
  );

  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const nextImage = new Image();
      nextImage.onload = () => resolve(nextImage);
      nextImage.onerror = () => reject(new Error("Ausmalbild konnte nicht geladen werden."));
      nextImage.src = sourceUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = EXPORT_WIDTH;
    canvas.height = EXPORT_HEIGHT;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.fillStyle = PAPER_COLOR;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvasBlob(canvas);
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

function modeLabel(mode: PaintingMode) {
  return mode === "free" ? "Freimalen" : "Ausmalen";
}

function TemplatePreview({ template }: { template: ColoringTemplate }) {
  return (
    <svg
      className={styles.templatePreview}
      viewBox="0 0 800 560"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="800" height="560" fill={PAPER_COLOR} />
      {template.regions.map((region) => (
        <path
          key={region.id}
          d={region.path}
          fill={PAPER_COLOR}
          stroke="#27313d"
          strokeWidth="6"
          strokeLinejoin="round"
        />
      ))}
      {template.decorations?.map((path, index) => (
        <path
          key={`${template.id}-preview-decoration-${index}`}
          d={path}
          fill="none"
          stroke="#27313d"
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}

export default function PaintingApp({ onReturn }: { onReturn: () => void }) {
  const t = useDeviceText();
  const {
    callState,
    paintingSession,
    sendPaintingMessage,
  } = useVideoCall();
  const [drawing, setDrawing] = useState(false);
  const [lastPoint, setLastPoint] = useState<DevicePoint>();
  const [modeChoice, setModeChoice] = useState(0);
  const [screen, setScreenState] = useState<PaintingScreen>("mode");
  const screenRef = useRef<PaintingScreen>("mode");
  const [mode, setModeState] = useState<PaintingMode>("free");
  const modeRef = useRef<PaintingMode>("free");
  const [selectedColorIndex, setSelectedColorIndexState] = useState(0);
  const selectedColorIndexRef = useRef(0);
  const [initialDraft] = useState(() => {
    try { return readPaintingDraft(window.localStorage); } catch { return emptyPaintingDraft(); }
  });
  const draftRef = useRef(initialDraft);
  const [saveFailed, setSaveFailed] = useState(false);
  const [strokes, setStrokes] = useState<SharedPaintingStroke[]>(initialDraft.strokes);
  const strokesRef = useRef<SharedPaintingStroke[]>(initialDraft.strokes);
  const [clearedStrokes, setClearedStrokes] = useState(initialDraft.clearedStrokes);
  const clearedStrokesRef = useRef(initialDraft.clearedStrokes);
  const previousSharedSessionRef = useRef<string | null>(null);
  const persistDraft = useCallback(() => {
    try { setSaveFailed(!savePaintingDraft(window.localStorage, draftRef.current)); }
    catch { setSaveFailed(true); }
  }, []);
  const activeStrokeRef = useRef<SharedPaintingStroke | null>(null);
  const [templateIndex, setTemplateIndexState] = useState(0);
  const templateIndexRef = useRef(0);
  const [coloringHistories, setColoringHistoriesState] = useState<ColoringHistories>(initialDraft.coloringHistories);
  const coloringHistoriesRef = useRef<ColoringHistories>(initialDraft.coloringHistories);
  const [status, setStatus] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const coloringSvgRef = useRef<SVGSVGElement>(null);
  const statusTimerRef = useRef<number | null>(null);

  const selectedColor = PAINT_COLORS[selectedColorIndex];
  const template = COLORING_TEMPLATES[templateIndex];
  const currentColoringHistory = coloringHistories[template.id] || [{}];
  const currentFills = currentColoringHistory[currentColoringHistory.length - 1] || {};
  const shared =
    callState.phase === "active" &&
    !callState.isMock &&
    paintingSession.active &&
    paintingSession.sessionId !== null;

  const setScreen = useCallback((nextScreen: PaintingScreen) => {
    screenRef.current = nextScreen;
    setScreenState(nextScreen);
  }, []);

  const openMode = useCallback(
    (nextMode: PaintingMode) => {
      modeRef.current = nextMode;
      setModeState(nextMode);
      setScreen(nextMode === "free" ? "paint" : "template");
      if (
        nextMode === "free" &&
        callState.phase === "active" &&
        !callState.isMock &&
        !paintingSession.active
      ) {
        sendPaintingMessage({
          type: "painting-session.start",
          sessionId: paintingOperationId(),
        });
      }
    },
    [
      callState.isMock,
      callState.phase,
      paintingSession.active,
      sendPaintingMessage,
      setScreen,
    ],
  );

  const setSelectedColorIndex = useCallback((nextIndex: number) => {
    const bounded = (nextIndex + PAINT_COLORS.length) % PAINT_COLORS.length;
    selectedColorIndexRef.current = bounded;
    setSelectedColorIndexState(bounded);
  }, []);

  const setTemplateIndex = useCallback((nextIndex: number) => {
    const bounded =
      (nextIndex + COLORING_TEMPLATES.length) % COLORING_TEMPLATES.length;
    templateIndexRef.current = bounded;
    setTemplateIndexState(bounded);
  }, []);

  const chooseTemplate = useCallback(
    (nextIndex: number) => {
      setTemplateIndex(nextIndex);
      setScreen("paint");
    },
    [setScreen, setTemplateIndex],
  );

  const handleBack = useCallback(() => {
    if (screenRef.current === "mode") {
      onReturn();
      return;
    }
    if (screenRef.current === "template") {
      setScreen("mode");
      return;
    }
    if (
      modeRef.current === "free" &&
      paintingSession.active &&
      paintingSession.sessionId
    ) {
      sendPaintingMessage({
        type: "painting-session.stop",
        sessionId: paintingSession.sessionId,
      });
    }
    setScreen(modeRef.current === "coloring" ? "template" : "mode");
  }, [
    onReturn,
    paintingSession.active,
    paintingSession.sessionId,
    sendPaintingMessage,
    setScreen,
  ]);

  const setColoringHistories = useCallback(
    (updater: (current: ColoringHistories) => ColoringHistories) => {
      const next = updater(coloringHistoriesRef.current);
      coloringHistoriesRef.current = next;
      setColoringHistoriesState(next);
      draftRef.current = { ...draftRef.current, coloringHistories: next };
      persistDraft();
    },
    [persistDraft],
  );

  const announce = useCallback((message: string) => {
    setStatus(message);
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current);
    }
    statusTimerRef.current = window.setTimeout(() => setStatus(""), 3_500);
  }, []);

  const paintVisibleCanvas = useCallback(() => {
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
    renderStrokeLayer(
      context,
      activeStrokeRef.current
        ? [...strokesRef.current, activeStrokeRef.current]
        : strokesRef.current,
      width,
      height,
    );
  }, []);

  useEffect(() => {
    if (screen !== "paint" || mode !== "free") return;
    paintVisibleCanvas();
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(paintVisibleCanvas);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [mode, paintVisibleCanvas, screen, strokes]);

  useEffect(
    () => () => {
      if (statusTimerRef.current !== null) window.clearTimeout(statusTimerRef.current);
    },
    [],
  );

  const replaceStrokes = useCallback((next: SharedPaintingStroke[], persist = true) => {
    strokesRef.current = next;
    setStrokes(next);
    if (persist && !paintingSession.active) {
      draftRef.current = { ...draftRef.current, strokes: next, clearedStrokes: clearedStrokesRef.current };
      persistDraft();
    }
  }, [paintingSession.active, persistDraft]);

  useEffect(() => {
    if (!paintingSession.active) {
      if (previousSharedSessionRef.current) {
        previousSharedSessionRef.current = null;
        clearedStrokesRef.current = draftRef.current.clearedStrokes;
        setClearedStrokes(draftRef.current.clearedStrokes);
        replaceStrokes(draftRef.current.strokes, false);
      }
      return;
    }
    if (previousSharedSessionRef.current !== paintingSession.sessionId) {
      previousSharedSessionRef.current = paintingSession.sessionId;
      clearedStrokesRef.current = [];
      setClearedStrokes([]);
    }
    modeRef.current = "free";
    setModeState("free");
    setScreen("paint");
    replaceStrokes([...paintingSession.strokes], false);
  }, [paintingSession, replaceStrokes, setScreen]);

  const commitActiveStroke = useCallback(() => {
    const activeStroke = activeStrokeRef.current;
    if (!activeStroke) return;
    const next = [...strokesRef.current, activeStroke];
    activeStrokeRef.current = null;
    replaceStrokes(next);
    if (shared && paintingSession.sessionId) {
      sendPaintingMessage({
        type: "painting-session.stroke",
        sessionId: paintingSession.sessionId,
        stroke: activeStroke,
      });
    }
  }, [
    paintingSession.sessionId,
    replaceStrokes,
    sendPaintingMessage,
    shared,
  ]);

  const placePoint = (point: DevicePoint) => {
    activeStrokeRef.current = {
      id: paintingOperationId([
        ...strokesRef.current.map(({ id }) => id),
        ...(paintingSession.clearedThrough ? [paintingSession.clearedThrough] : []),
      ]),
      color: selectedColor.value,
      size: "medium",
      points: lastPoint ? [lastPoint, point] : [point],
    };
    commitActiveStroke();
    setLastPoint(point);
  };

  const startStroke = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    setDrawing(false);
    setLastPoint(undefined);
    if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    activeStrokeRef.current = {
      id: paintingOperationId([
        ...strokesRef.current.map(({ id }) => id),
        ...(paintingSession.clearedThrough
          ? [paintingSession.clearedThrough]
          : []),
      ]),
      color: selectedColor.value,
      size: "medium",
      points: [normalizedPoint(event.clientX, event.clientY, canvas.getBoundingClientRect())],
    };
    paintVisibleCanvas();
  };

  const continueStroke = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const activeStroke = activeStrokeRef.current;
    if (!canvas || !activeStroke || !event.isPrimary) return;
    event.preventDefault();
    const point = normalizedPoint(
      event.clientX,
      event.clientY,
      canvas.getBoundingClientRect(),
    );
    const previous = activeStroke.points[activeStroke.points.length - 1];
    if (Math.hypot(point.x - previous.x, point.y - previous.y) < 0.0015) return;
    activeStroke.points.push(point);
    paintVisibleCanvas();
  };

  const finishStroke = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!activeStrokeRef.current || !event.isPrimary) return;
    event.preventDefault();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    commitActiveStroke();
  };

  const colorRegion = useCallback(
    (regionId: string) => {
      const activeTemplate = COLORING_TEMPLATES[templateIndexRef.current];
      const color = PAINT_COLORS[selectedColorIndexRef.current].value;
      setColoringHistories((current) => {
        const history = current[activeTemplate.id] || [{}];
        const latest = history[history.length - 1] || {};
        if (latest[regionId] === color) return current;
        return {
          ...current,
          [activeTemplate.id]: [...history, { ...latest, [regionId]: color }],
        };
      });
    },
    [setColoringHistories],
  );

  const undo = useCallback(() => {
    if (modeRef.current === "free") {
      if (!strokesRef.current.length) {
        if (!clearedStrokesRef.current.length) {
          return { changed: false, message: "Es gibt noch nichts rückgängig zu machen." };
        }
        const restored = restoreClearedStrokes(clearedStrokesRef.current, paintingSession.clearedThrough);
        clearedStrokesRef.current = [];
        setClearedStrokes([]);
        replaceStrokes(restored);
        if (shared && paintingSession.sessionId) {
          restored.forEach(stroke => sendPaintingMessage({
            type: "painting-session.stroke", sessionId: paintingSession.sessionId!, stroke,
          }));
        }
        return { changed: true, message: "Dein Bild ist wieder da." };
      }
      const strokeId = strokesRef.current[strokesRef.current.length - 1].id;
      replaceStrokes(strokesRef.current.slice(0, -1));
      if (shared && paintingSession.sessionId) {
        sendPaintingMessage({
          type: "painting-session.remove",
          sessionId: paintingSession.sessionId,
          operationId: paintingOperationId([strokeId]),
          strokeId,
        });
      }
      return { changed: true, message: "Der letzte Malstrich wurde zurückgenommen." };
    }

    const activeTemplate = COLORING_TEMPLATES[templateIndexRef.current];
    const history = coloringHistoriesRef.current[activeTemplate.id] || [{}];
    if (history.length <= 1) {
      return { changed: false, message: "Es gibt noch nichts rückgängig zu machen." };
    }
    setColoringHistories((current) => ({
      ...current,
      [activeTemplate.id]: history.slice(0, -1),
    }));
    return { changed: true, message: "Die letzte Farbe wurde zurückgenommen." };
  }, [
    paintingSession.clearedThrough,
    paintingSession.sessionId,
    replaceStrokes,
    sendPaintingMessage,
    setColoringHistories,
    shared,
  ]);

  const clearArtwork = useCallback(() => {
    if (modeRef.current === "free") {
      const clearedIds = strokesRef.current.map(({ id }) => id);
      clearedStrokesRef.current = [...strokesRef.current];
      setClearedStrokes(clearedStrokesRef.current);
      activeStrokeRef.current = null;
      replaceStrokes([]);
      if (shared && paintingSession.sessionId) {
        sendPaintingMessage({
          type: "painting-session.clear",
          sessionId: paintingSession.sessionId,
          operationId: paintingOperationId([
            ...clearedIds,
            ...(paintingSession.clearedThrough
              ? [paintingSession.clearedThrough]
              : []),
          ]),
        });
      }
    } else {
      const activeTemplate = COLORING_TEMPLATES[templateIndexRef.current];
      setColoringHistories((current) => ({
        ...current,
        [activeTemplate.id]: [...(current[activeTemplate.id] || [{}]), {}],
      }));
    }
    return "Das Bild ist wieder leer.";
  }, [
    paintingSession.clearedThrough,
    paintingSession.sessionId,
    replaceStrokes,
    sendPaintingMessage,
    setColoringHistories,
    shared,
  ]);

  const hasArtwork = useCallback(() => {
    if (modeRef.current === "free") return strokesRef.current.length > 0;
    const activeTemplate = COLORING_TEMPLATES[templateIndexRef.current];
    const history = coloringHistoriesRef.current[activeTemplate.id] || [{}];
    return Object.keys(history[history.length - 1] || {}).length > 0;
  }, []);

  const saveArtwork = useCallback(async () => {
    if (!hasArtwork()) {
      announce("Das Bild ist noch leer.");
      return { ok: false as const, message: "Das Bild ist noch leer." };
    }
    try {
      let blob: Blob | null = null;
      if (modeRef.current === "free") {
        const exportCanvas = document.createElement("canvas");
        exportCanvas.width = EXPORT_WIDTH;
        exportCanvas.height = EXPORT_HEIGHT;
        const context = exportCanvas.getContext("2d");
        if (context) {
          renderPainting(
            context,
            strokesRef.current,
            exportCanvas.width,
            exportCanvas.height,
          );
          blob = await canvasBlob(exportCanvas);
        }
      } else if (coloringSvgRef.current) {
        blob = await coloringBlob(coloringSvgRef.current);
      }

      if (!blob) throw new Error("Bilddatei konnte nicht erstellt werden.");
      downloadBlob(blob, artworkFilename(modeRef.current));
      announce("Das Bild wurde auf diesem Gerät gespeichert.");
      return { ok: true as const, message: "Das Bild wurde gespeichert." };
    } catch {
      announce("Das Bild konnte leider nicht gespeichert werden.");
      return { ok: false as const, message: "Das Bild konnte nicht gespeichert werden." };
    }
  }, [announce, hasArtwork]);

  const changeColor = useCallback(
    (direction: -1 | 1) => {
      const nextIndex = selectedColorIndexRef.current + direction;
      setSelectedColorIndex(nextIndex);
      const color = PAINT_COLORS[
        (nextIndex + PAINT_COLORS.length) % PAINT_COLORS.length
      ];
      return {
        message: `${color.label} ist jetzt ausgewählt.`,
        state: { selectedColor: color.label },
      };
    },
    [setSelectedColorIndex],
  );

  const changeCurrentSelection = useCallback(
    (direction: -1 | 1) => {
      if (screenRef.current !== "template") return changeColor(direction);
      const previousIndex = templateIndexRef.current;
      const nextIndex = Math.max(
        0,
        Math.min(COLORING_TEMPLATES.length - 1, previousIndex + direction),
      );
      setTemplateIndex(nextIndex);
      const nextTemplate = COLORING_TEMPLATES[nextIndex];
      return {
        message:
          nextIndex === previousIndex
            ? `${nextTemplate.name} wird bereits angezeigt.`
            : `${nextTemplate.name} ist jetzt ausgewählt.`,
        state: { selectedPicture: nextTemplate.name },
      };
    },
    [changeColor, setTemplateIndex],
  );

  useRegisterActiveAppControls({
    id: "painting",
    label: "Malen und Ausmalen",
    back: () => {
      const previousScreen = screenRef.current;
      handleBack();
      return {
        message:
          previousScreen === "mode"
            ? "Das Hauptmenü wird geöffnet."
            : "Die vorherige Malansicht wird geöffnet.",
      };
    },
    ...(screen !== "mode"
      ? {
          next: () => changeCurrentSelection(1),
          previous: () => changeCurrentSelection(-1),
        }
      : {}),
    actions: [
      {
        id: "switch_mode",
        description: "Öffnet Freimalen oder die Auswahl der Ausmalbilder.",
        parameters: {
          type: "object",
          properties: { mode: { type: "string", enum: ["free", "coloring"] } },
          required: ["mode"],
          additionalProperties: false,
        },
        parseArguments: (args) => {
          if (args.mode !== "free" && args.mode !== "coloring") {
            throw new Error("Der Malmodus ist nicht erlaubt.");
          }
          return { mode: args.mode };
        },
        execute: ({ mode: nextMode }) => {
          openMode(nextMode as PaintingMode);
          return {
            message:
              nextMode === "free"
                ? "Freimalen ist jetzt geöffnet."
                : "Die Auswahl der Ausmalbilder ist jetzt geöffnet.",
            state: { mode: modeLabel(nextMode as PaintingMode) },
          };
        },
      },
      ...(screen === "template"
        ? [
            {
              id: "show_picture",
              description:
                "Zeigt ein Ausmalbild anhand seiner sichtbaren Nummer.",
              parameters: {
                type: "object" as const,
                properties: {
                  number: {
                    type: "integer",
                    minimum: 1,
                    maximum: COLORING_TEMPLATES.length,
                  },
                },
                required: ["number"],
                additionalProperties: false as const,
              },
              parseArguments: (args: Record<string, unknown>) => {
                if (
                  typeof args.number !== "number" ||
                  !Number.isInteger(args.number)
                ) {
                  throw new Error("Die Bildnummer muss eine ganze Zahl sein.");
                }
                return { number: args.number };
              },
              execute: ({ number }: Record<string, unknown>) => {
                const index = Number(number) - 1;
                const nextTemplate = COLORING_TEMPLATES[index];
                if (!nextTemplate) {
                  return {
                    ok: false as const,
                    error: {
                      code: "not_found",
                      message: `Nenne bitte eine Bildnummer zwischen 1 und ${COLORING_TEMPLATES.length}.`,
                    },
                  };
                }
                setTemplateIndex(index);
                return {
                  message: `${nextTemplate.name} ist jetzt ausgewählt.`,
                  state: { selectedPicture: nextTemplate.name },
                };
              },
            },
            {
              id: "open_selected_picture",
              description: "Öffnet das aktuell ausgewählte Ausmalbild.",
              execute: () => {
                const index = templateIndexRef.current;
                chooseTemplate(index);
                return {
                  message: `${COLORING_TEMPLATES[index].name} wird geöffnet.`,
                };
              },
            },
          ]
        : []),
      ...(screen === "paint"
        ? [
            {
              id: "select_color",
              description: "Wählt eine eindeutig genannte Malfarbe aus.",
              parameters: {
                type: "object" as const,
                properties: {
                  color: {
                    type: "string",
                    enum: PAINT_COLORS.map(({ id }) => id),
                  },
                },
                required: ["color"],
                additionalProperties: false as const,
              },
              parseArguments: (args: Record<string, unknown>) => {
                if (
                  typeof args.color !== "string" ||
                  !PAINT_COLORS.some(({ id }) => id === args.color)
                ) {
                  throw new Error("Diese Malfarbe ist nicht verfügbar.");
                }
                return { color: args.color };
              },
              execute: ({ color }: Record<string, unknown>) => {
                const index = PAINT_COLORS.findIndex(({ id }) => id === color);
                setSelectedColorIndex(index);
                return {
                  message: `${PAINT_COLORS[index].label} ist jetzt ausgewählt.`,
                };
              },
            },
          ]
        : []),
      ...(screen === "paint" && mode === "coloring"
        ? [
            {
              id: "color_region",
              description:
                "Färbt einen benannten Bereich des sichtbaren Ausmalbilds mit einer benannten Farbe.",
              parameters: {
                type: "object" as const,
                properties: {
                  region: {
                    type: "string",
                    enum: template.regions.map(({ id }) => id),
                  },
                  color: {
                    type: "string",
                    enum: PAINT_COLORS.map(({ id }) => id),
                  },
                },
                required: ["region", "color"],
                additionalProperties: false as const,
              },
              parseArguments: (args: Record<string, unknown>) => {
                if (
                  typeof args.region !== "string" ||
                  !template.regions.some(({ id }) => id === args.region) ||
                  typeof args.color !== "string" ||
                  !PAINT_COLORS.some(({ id }) => id === args.color)
                ) {
                  throw new Error("Bereich oder Farbe ist nicht verfügbar.");
                }
                return { region: args.region, color: args.color };
              },
              execute: ({ region, color }: Record<string, unknown>) => {
                const colorIndex = PAINT_COLORS.findIndex(({ id }) => id === color);
                const paintColor = PAINT_COLORS[colorIndex];
                const paintRegion = template.regions.find(({ id }) => id === region);
                if (!paintColor || !paintRegion) {
                  return {
                    ok: false as const,
                    error: {
                      code: "not_found",
                      message: "Bereich oder Farbe ist nicht mehr verfügbar.",
                    },
                  };
                }
                setSelectedColorIndex(colorIndex);
                colorRegion(paintRegion.id);
                return {
                  message: `${paintRegion.label} wurde ${paintColor.label.toLocaleLowerCase("de-DE")} ausgemalt.`,
                };
              },
            },
          ]
        : []),
      {
        id: "undo",
        description: "Nimmt den letzten Malstrich oder die letzte Färbung zurück.",
        execute: () => {
          const result = undo();
          return result.changed
            ? { message: result.message }
            : { ok: false as const, error: { code: "nothing_to_undo", message: result.message } };
        },
      },
      {
        id: "clear",
        description: "Löscht das sichtbare Bild nur nach einer eindeutigen Bitte.",
        execute: () =>
          hasArtwork()
            ? { message: clearArtwork() }
            : {
                ok: false as const,
                error: { code: "already_empty", message: "Das Bild ist bereits leer." },
              },
      },
      {
        id: "save",
        description: "Speichert das sichtbare Bild als PNG-Datei auf dem Gerät.",
        execute: async () => {
          const result = await saveArtwork();
          return result.ok
            ? { message: result.message }
            : {
                ok: false as const,
                error: { code: "save_failed", message: result.message },
              };
        },
      },
    ],
    getState: () => {
      const activeMode = modeRef.current;
      const activeTemplate = COLORING_TEMPLATES[templateIndexRef.current];
      return {
        screen: screenRef.current,
        mode: modeLabel(activeMode),
        selectedColor: PAINT_COLORS[selectedColorIndexRef.current].label,
        picture: activeMode === "coloring" ? activeTemplate.name : "Leeres Blatt",
        availableColors: PAINT_COLORS.map(({ id, label }) => ({ id, label })),
        colorableRegions:
          activeMode === "coloring"
            ? activeTemplate.regions.map(({ id, label }) => ({ id, label }))
            : [],
        hasArtwork: hasArtwork(),
        shared: shared ? `Gemeinsam mit ${callState.contact?.name || "Kontakt"}` : false,
      };
    },
    getNavigation: () => {
      if (screenRef.current === "template") {
        const index = templateIndexRef.current;
        return {
          kind: "item",
          current: index + 1,
          total: COLORING_TEMPLATES.length,
          currentLabel: COLORING_TEMPLATES[index].name,
          previousLabel: COLORING_TEMPLATES[index - 1]?.name || null,
          nextLabel: COLORING_TEMPLATES[index + 1]?.name || null,
          hasPrevious: index > 0,
          hasNext: index < COLORING_TEMPLATES.length - 1,
        };
      }
      if (screenRef.current === "paint") {
        const index = selectedColorIndexRef.current;
        return {
          kind: "item",
          current: index + 1,
          total: PAINT_COLORS.length,
          currentLabel: PAINT_COLORS[index].label,
          previousLabel:
            PAINT_COLORS[(index - 1 + PAINT_COLORS.length) % PAINT_COLORS.length]
              .label,
          nextLabel: PAINT_COLORS[(index + 1) % PAINT_COLORS.length].label,
          hasPrevious: true,
          hasNext: true,
        };
      }
      return {
        kind: "other",
        current: null,
        total: null,
        currentLabel: null,
        previousLabel: null,
        nextLabel: null,
        hasPrevious: false,
        hasNext: false,
      };
    },
  });

  if (screen === "mode") {
    return (
      <section className={styles.app}>
        <header className={styles.choiceHeader}>
          <ReturnButton
            onReturn={handleBack}
            ariaLabel="Zurück zum Hauptmenü"
            appearance="light"
            inline
          />
          <ScreenTitle>{t("Was möchtest du machen?")}</ScreenTitle>
          <span className={styles.headerSpacer} aria-hidden="true" />
        </header>
        <main className={styles.modeChoice}>
          <SelectableCard
            type="button"
            appearance="light"
            className={styles.modeCard}
            selected={modeChoice === 0}
            onFocus={() => setModeChoice(0)}
            onClick={() => { setModeChoice(0); openMode("free"); }}
            title="Freimalen"
            description="Auf einem leeren Blatt malen"
            mediaFit="contain"
            media={<img src="/painting-app/freimalen.png" alt="" />}
          />
          <SelectableCard
            type="button"
            appearance="light"
            className={styles.modeCard}
            selected={modeChoice === 1}
            onFocus={() => setModeChoice(1)}
            onClick={() => { setModeChoice(1); openMode("coloring"); }}
            title="Ausmalen"
            description="Ein Ausmalbild auswählen"
            mediaFit="contain"
            media={<img src="/painting-app/ausmalen.png" alt="" />}
          />
        </main>
        <ChoiceNavigation label="Malart auswählen" title={modeChoice ? "Ausmalen" : "Freimalen"}
          index={modeChoice} count={2} onMove={setModeChoice}
          onSelect={() => openMode(modeChoice ? "coloring" : "free")} />
      </section>
    );
  }

  if (screen === "template") {
    return (
      <section className={styles.app}>
        <header className={styles.choiceHeader}>
          <ReturnButton
            onReturn={handleBack}
            ariaLabel="Zurück zur Auswahl"
            appearance="light"
            inline
          />
          <ScreenTitle>Ausmalbild wählen</ScreenTitle>
          <span className={styles.headerSpacer} aria-hidden="true" />
        </header>
        <main className={styles.templateChoice}>
          <div className={styles.templateStage}>
            <SplitDetailLayout
              className={styles.templateLayout}
              visual={<TemplatePreview template={template} />}
              visualClassName={styles.templateVisual}
              contentClassName={styles.templateDetails}
            >
              <div className={styles.templateIntro}>
                <span>Ausmalmotiv</span>
                <h2>{template.name}</h2>
                <p>{template.description}</p>
              </div>
              <AccessibleButton
                type="button"
                className={styles.chooseButton}
                role="enter"
                onClick={() => chooseTemplate(templateIndex)}
              >
                Dieses Bild wählen
              </AccessibleButton>
            </SplitDetailLayout>
          </div>
          <ContentNavigation
            ariaLabel="Ausmalbilder"
            onPrevious={() => setTemplateIndex(templateIndex - 1)}
            onNext={() => setTemplateIndex(templateIndex + 1)}
            previousDisabled={templateIndex === 0}
            nextDisabled={templateIndex === COLORING_TEMPLATES.length - 1}
            statusTitle={template.name}
            status={<span>{templateIndex + 1} von {COLORING_TEMPLATES.length}</span>}
            statusAriaLabel={`${template.name}, Ausmalbild ${
              templateIndex + 1
            } von ${COLORING_TEMPLATES.length}`}
          />
        </main>
      </section>
    );
  }

  return (
    <section className={styles.app}>
      <main className={styles.paintingWorkspace}>
        <aside className={styles.paintControls} aria-label="Farbauswahl">
          <ReturnButton
            onReturn={drawing ? () => { setDrawing(false); setLastPoint(undefined); } : handleBack}
            ariaLabel={drawing ? "Zurück zur Farbauswahl" : "Zurück zur Auswahl"}
            appearance="light"
            inline
          />
          {shared ? (
            <strong className={styles.sharedStatus}>
              Gemeinsam mit {callState.contact?.name}
            </strong>
          ) : null}
          <div className={styles.colorGrid} role="group" aria-label="Farbe auswählen">
            {PAINT_COLORS.map((color, index) => (
              <Pressable
                key={color.id}
                type="button"
                className={index === selectedColorIndex ? styles.colorActive : ""}
                style={{ "--paint-color": color.value } as CSSProperties}
                onClick={() => { setSelectedColorIndex(index); setDrawing(false); setLastPoint(undefined); }}
                aria-label={color.label}
                aria-pressed={index === selectedColorIndex}
              >
                <span />
              </Pressable>
            ))}
          </div>
        </aside>

        <section className={styles.artboard} aria-label={modeLabel(mode)}>
          {mode === "free" ? (
            <div className={styles.canvasFrame}>
              {drawing && <PointPicker label={lastPoint ? "Linie bis" : "Startpunkt"} anchor={lastPoint} onPoint={placePoint} />}
              <canvas
                ref={canvasRef}
                className={styles.canvas}
                aria-label="Leeres Blatt. Mit Finger, Maus oder Stift malen."
                onPointerDown={startStroke}
                onPointerMove={continueStroke}
                onPointerUp={finishStroke}
                onPointerCancel={finishStroke}
              />
            </div>
          ) : (
            <svg
              ref={coloringSvgRef}
              className={styles.coloringPage}
              viewBox="0 0 800 560"
              role="group"
              aria-label={`${template.name}: ${template.description}`}
            >
              <rect width="800" height="560" fill={PAPER_COLOR} />
              {template.regions.map((region) => (
                <path
                  key={region.id}
                  d={region.path}
                  fill={currentFills[region.id] || PAPER_COLOR}
                  stroke="#27313d"
                  strokeWidth="6"
                  strokeLinejoin="round"
                  role="button"
                  tabIndex={0}
                  aria-label={`${region.label} ausmalen`}
                  onClick={() => colorRegion(region.id)}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    colorRegion(region.id);
                  }}
                />
              ))}
              {template.decorations?.map((path, index) => (
                <path
                  key={`${template.id}-decoration-${index}`}
                  d={path}
                  fill="none"
                  stroke="#27313d"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  pointerEvents="none"
                />
              ))}
            </svg>
          )}
        </section>
      </main>

      <div className={styles.artworkActions}>
        {mode === "free" && (
          <AccessibleButton appearance="light" onClick={() => {
            setLastPoint(undefined);
            setDrawing(!drawing);
          }}>
            {drawing ? "Stift absetzen" : "Mit Tasten malen"}
          </AccessibleButton>
        )}
        <AccessibleButton appearance="light"
          disabled={mode === "free" ? !strokes.length && !clearedStrokes.length : currentColoringHistory.length <= 1}
          onClick={() => { setLastPoint(undefined); announce(undo().message); }}>
          Rückgängig
        </AccessibleButton>
        <p role="status" aria-live="polite">
          {t(status) || (saveFailed ? t("Dein Bild konnte nicht auf diesem Gerät gespeichert werden. Lass die App bitte geöffnet.") : shared ? t("Ihr malt gemeinsam.") : t("Dein Bild wird auf diesem Gerät automatisch gespeichert."))}
        </p>
      </div>
    </section>
  );
}
