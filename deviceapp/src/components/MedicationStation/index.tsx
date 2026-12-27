import { PointPicker, type DevicePoint } from "@/components/DeviceUI/PointPicker";
import { useSelectionNavigation } from "@/lib/useExternalControllerEnabled";
import { useDeviceText } from "@/components/DeviceAddress/context";
import { useRegisterActiveAppControls } from "@/components/DeviceControl";
import {
  AccessibleButton,
  ReturnButton,
  Button,
  Checkbox,
  Select,
  TextInput,
  Anchor,
  DialogSurface,
  Disclosure,
  DisclosureTrigger,
  NativeInput,
} from "@/components/DeviceUI";
import styles from "./medicationStation.module.scss";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import {
  configSchema,
  emptyConfig,
  type Rect,
  type StationConfig,
} from "@/lib/medicationStationSchema";
import { reconcile } from "./lib/plan";
import { demoConfig } from "./lib/demo";
import { useStation } from "./useStation";
import PlanEditor from "./PlanEditor";
import { downloadJson } from "./lib/download";
import PackageReader from "./PackageReader";
import { usablePackage } from "./lib/packageEvidence";
import { describeAppearance } from "./lib/appearance";
const number = (n: number) => n.toLocaleString("de-DE");
const clock = (at: number) => new Date(at).toLocaleTimeString("de-DE");
const labels = {
  appeared: "Objekt entdeckt",
  gap: "Sicht unterbrochen",
  reacquired: "Wieder sichtbar",
  entered: "Im Fach",
  left: "Herausgenommen",
  assigned: "Manuell zugeordnet",
  ambiguous: "Zuordnung unklar",
  lost: "Spur verloren",
  reset: "Neu eingerichtet",
};
function initialConfig() {
  try {
    return configSchema.parse(
      JSON.parse(localStorage.getItem("medistell.config") || "null")
    );
  } catch {
    return emptyConfig();
  }
}
export default function MedicationStation({
  onReturn,
}: {
  onReturn: () => void;
}) {
  const t = useDeviceText();
  const [config, setConfig] = useState<StationConfig>(initialConfig),
    [tab, setTab] = useState("workspace");
  const [sideTab, setSideTab] = useState("setup");
  const [confirmedAt, setConfirmedAt] = useState<string | null>(null),
    [selected, setSelected] = useState<string | null>(null),
    [medicineId, setMedicineId] = useState(""),
    [portion, setPortion] = useState(1);
  const selectionNavigation = useSelectionNavigation();
  const [corner, setCorner] = useState<DevicePoint>();
  const [drawing, setDrawing] = useState<"single" | "grid" | "object" | null>(
      null
    ),
    [rect, setRect] = useState<Rect | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const [zoneName, setZoneName] = useState("Morgens"),
    [rows, setRows] = useState(1),
    [cols, setCols] = useState(7),
    [setupError, setSetupError] = useState("");
  const [emptyChecked, setEmptyChecked] = useState(false),
    [assignmentChecked, setAssignmentChecked] = useState(false),
    [originChecked, setOriginChecked] = useState(false),
    [cameraId, setCameraId] = useState("");
  const fileRef = useRef<HTMLInputElement>(null),
    resetDialog = useRef<HTMLDialogElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const station = useStation(config);
  const results = reconcile(config, station.tracks),
    track = station.tracks.find((t) => t.id === selected);
  const packageForAssignment = usablePackage(
    station.activePackage,
    medicineId,
    station.sourceVersion
  );
  const visible = station.tracks.filter((t) => t.state === "visible"),
    unclear = station.tracks.filter(
      (t) => t.needsReview && t.state !== "lost" && t.state !== "tentative"
    );
  useEffect(() => {
    setAssignmentChecked(false);
    setOriginChecked(false);
  }, [
    selected,
    track?.state,
    track?.uncertainAt,
    station.isRunning,
    medicineId,
    portion,
    station.activePackage?.id,
  ]);
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [tab]);
  const frozen = station.calibrated;
  const changeConfig = (next: StationConfig) => {
    if (frozen) return;
    setConfig(next);
    setConfirmedAt(null);
    setEmptyChecked(false);
  };
  const selectTrack = (id: string) => {
    setSelected(id);
    setSideTab("tracks");
    setAssignmentChecked(false);
    const t = station.tracks.find((t) => t.id === id);
    if (t?.medicineId) setMedicineId(t.medicineId);
    setPortion(t?.portion ?? 1);
  };
  const point = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
      y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
    };
  };
  const addZones = (area: Rect) => {
    if (drawing === "object") {
      if (!station.markVisualObject(area)) {
        setSetupError(
          "Bitte ein einzelnes, gut sichtbares Objekt mit etwas Rand markieren. Bis zu acht Objekte sind möglich."
        );
      } else setSetupError("");
      setDrawing(null);
      return;
    }
    if (area.w < 0.035 || area.h < 0.035) {
      setSetupError("Bereich ist zu klein. Bitte ein ganzes Fach markieren.");
      return;
    }
    if (
      config.zones.some(
        (z) =>
          area.x < z.rect.x + z.rect.w &&
          area.x + area.w > z.rect.x &&
          area.y < z.rect.y + z.rect.h &&
          area.y + area.h > z.rect.y
      )
    ) {
      setSetupError("Fächer dürfen sich nicht überlappen.");
      return;
    }
    const count = drawing === "grid" ? rows * cols : 1;
    if (config.zones.length + count > 56) {
      setSetupError("Maximal 56 Fächer sind möglich.");
      return;
    }
    const zones =
      drawing === "grid"
        ? Array.from({ length: count }, (_, i) => ({
            id: crypto.randomUUID(),
            label: `Fach ${config.zones.length + i + 1}`,
            rect: {
              x: area.x + ((i % cols) * area.w) / cols + 0.002,
              y: area.y + (Math.floor(i / cols) * area.h) / rows + 0.002,
              w: area.w / cols - 0.004,
              h: area.h / rows - 0.004,
            },
          }))
        : [
            {
              id: crypto.randomUUID(),
              label: zoneName.trim() || `Fach ${config.zones.length + 1}`,
              rect: area,
            },
          ];
    if (zones.some((z) => z.rect.w < 0.015 || z.rect.h < 0.015)) {
      setSetupError("Das Raster ist zu eng. Einen größeren Bereich wählen.");
      return;
    }
    changeConfig({ ...config, zones: [...config.zones, ...zones] });
    setDrawing(null);
    setSetupError("");
  };
  const placeCorner = (point: DevicePoint) => {
    if (!corner) {
      setCorner(point);
      return;
    }
    setCorner(undefined);
    addZones({
      x: Math.min(point.x, corner.x), y: Math.min(point.y, corner.y),
      w: Math.abs(point.x - corner.x), h: Math.abs(point.y - corner.y),
    });
  };
  useEffect(() => { setCorner(undefined); }, [drawing]);
  const reset = () => {
    station.clearSource();
    setConfirmedAt(null);
    setSelected(null);
    setEmptyChecked(false);
    setDrawing(null);
    resetDialog.current?.close();
  };
  const startDemo = () => {
    if (station.calibrated) return;
    setConfig(demoConfig());
    setConfirmedAt(null);
    setMedicineId("demo-a");
    setEmptyChecked(false);
    setDrawing(null);
    setSideTab("setup");
    station.startDemo();
  };
  const tabs = ["workspace", "plan", "history", "help"];
  const navigateTab = (direction: number) => {
    const target =
      tabs[
        Math.max(0, Math.min(tabs.length - 1, tabs.indexOf(tab) + direction))
      ];
    setTab(target);
    return { message: "Ansicht gewechselt." };
  };
  useRegisterActiveAppControls({
    id: "medication_station",
    label: "Medikamente stellen",
    back: () => {
      if (tab === "workspace") onReturn();
      else setTab("workspace");
      return { message: "Zurück." };
    },
    next: () => navigateTab(1),
    previous: () => navigateTab(-1),
    getState: () => ({
      observationRunning: station.isRunning,
      visibleObjects: station.visualMode
        ? station.visualTracks.filter((t) => t.state === "visible").length
        : visible.length,
      unresolvedObjects: station.visualMode
        ? station.visualTracks.length
        : unclear.length,
      planConfirmed: Boolean(confirmedAt),
      simulation: station.source === "demo",
    }),
    getNavigation: () => ({
      kind: "page",
      current: tabs.indexOf(tab) + 1,
      total: tabs.length,
      currentLabel: tab,
      previousLabel: null,
      nextLabel: null,
      hasPrevious: tab !== tabs[0],
      hasNext: tab !== tabs.at(-1),
    }),
    actions: [
      {
        id: "start_station_camera",
        description:
          "Startet die Kamera zum Medikamentenstellen, ohne einen leeren Zustand oder eine Tablette zu bestätigen.",
        endAssistantSession: true,
        execute: async () => {
          if (station.source !== "none")
            return {
              ok: false,
              error: { message: "Es ist bereits eine Bildquelle geöffnet." },
            };
          return (await station.startCamera())
            ? { message: "Kamera geöffnet." }
            : {
                ok: false,
                error: { message: "Kamera konnte nicht geöffnet werden." },
              };
        },
      },
      {
        id: "pause_station_observation",
        description:
          "Pausiert die Beobachtung. Unterbrochene Zuordnungen müssen danach neu geprüft werden.",
        execute: () => {
          if (!station.isRunning)
            return {
              ok: false,
              error: { message: "Die Beobachtung läuft nicht." },
            };
          station.toggleRunning();
          return { message: "Beobachtung pausiert." };
        },
      },
    ],
  });
  return (
    <div className={styles.root}>
      <header className="station-header">
        <ReturnButton
          inline
          onReturn={() => {
            if (drawing && tab === "workspace") setDrawing(null);
            else if (tab === "workspace") onReturn();
            else setTab("workspace");
          }}
          ariaLabel={
            drawing && tab === "workspace" ? "Markierung abbrechen" : tab === "workspace"
              ? "Zurück zum Hauptmenü"
              : "Zurück zum Arbeitsplatz"
          }
        />
        <h1>Medikamente stellen</h1>
        <span className="small-tag">
          {station.source === "demo"
            ? "Simulation"
            : station.isRunning
              ? "Beobachtung läuft"
              : "Vorbereitung"}
        </span>
      </header>
      <nav className="tabs" aria-label="Hauptnavigation">
        {[
          ["workspace", "Arbeitsplatz"],
          ["plan", "Medikationsplan"],
          ["history", "Beobachtungen"],
          ["help", "So funktioniert’s"],
        ].map(([id, label]) => (
          <Button
            key={id}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => setTab(id)}
          >
            {label}
            {id === "history" && station.events.length > 0 && (
              <span className="nav-count">{station.events.length}</span>
            )}
          </Button>
        ))}
      </nav>
      <main ref={mainRef}>
        <div hidden={tab !== "workspace"}>
          <div className="page-heading">
            <div>
              <p>
                Packung hinlegen, Tabletten verfolgen und Fächer vergleichen.
              </p>
            </div>
            <Button kind="secondary" onClick={() => setTab("plan")}>
              {config.medicines.length ? "Plan ansehen" : "Plan einrichten"}{" "}
              <span aria-hidden="true">↗</span>
            </Button>
          </div>
          <div className="workspace-grid">
            <div className="main-column">
              <section className="camera-panel">
                <div className="camera-toolbar">
                  <div>
                    <span
                      className={`status-dot ${station.isRunning ? "on" : ""}`}
                    />
                    <strong>
                      {station.source === "demo"
                        ? "Simulation · Testobjekte"
                        : station.source === "video"
                          ? "Lokale Videoaufnahme"
                          : t("Deine Arbeitsfläche")}
                    </strong>
                  </div>
                  <span>
                    {station.isRunning
                      ? `${station.fps} Bilder/s · lokal`
                      : "Kamera von oben ausrichten"}
                  </span>
                </div>
                <div
                  className={`camera-stage ${
                    station.source === "none" ? "no-source" : ""
                  } ${drawing ? "drawing" : ""}`}
                  style={
                    {
                      aspectRatio: `${station.dimensions.w} / ${station.dimensions.h}`,
                      "--frame-ratio":
                        station.dimensions.w / station.dimensions.h,
                    } as CSSProperties
                  }
                >
                  <video
                    ref={station.videoRef}
                    muted
                    playsInline
                    aria-hidden="true"
                    className="source-video"
                    onLoadedData={() => station.setReady(true)}
                    onEnded={() => {
                      if (station.isRunning) station.toggleRunning();
                    }}
                    onError={() => {
                      if (station.source === "video")
                        station.setError(
                          "Diese Videodatei kann der Browser nicht abspielen."
                        );
                    }}
                  />
                  <canvas
                    ref={station.canvasRef}
                    width="960"
                    height="600"
                    aria-label="Kamerabild der Arbeitsfläche"
                  />
                  {station.source === "none" && (
                    <div className="camera-empty">
                      <span className="camera-glyph" aria-hidden="true">
                        ⌑
                      </span>
                      <h2>Ein freier Tisch genügt.</h2>
                      <p>
                        Kamera stabil über der Arbeitsfläche befestigen.
                        <br />
                        {t("Deine eigene Medikamentenbox kann bleiben.")}</p>
                      <AccessibleButton
                        intent="primary"
                        className="primary"
                        onClick={() => void station.startCamera()}
                      >
                        Kamera einschalten
                      </AccessibleButton>
                      <Button kind="tertiary" onClick={startDemo}>
                        Zuerst die Simulation ausprobieren →
                      </Button>
                    </div>
                  )}
                  {station.source !== "none" && (
                    <svg
                      className="tracking-overlay"
                      viewBox="0 0 1000 1000"
                      preserveAspectRatio="none"
                      aria-label="Fachbereiche und Tablettenpositionen"
                      onPointerDown={(e) => {
                        if (!drawing || frozen) return;
                        e.currentTarget.setPointerCapture(e.pointerId);
                        origin.current = point(e);
                        setRect({ ...origin.current, w: 0, h: 0 });
                      }}
                      onPointerMove={(e) => {
                        if (!origin.current) return;
                        const p = point(e),
                          a = origin.current;
                        setRect({
                          x: Math.min(a.x, p.x),
                          y: Math.min(a.y, p.y),
                          w: Math.abs(a.x - p.x),
                          h: Math.abs(a.y - p.y),
                        });
                      }}
                      onPointerUp={(e) => {
                        if (!origin.current) return;
                        const a = origin.current,
                          b = point(e);
                        origin.current = null;
                        setRect(null);
                        addZones({
                          x: Math.min(a.x, b.x),
                          y: Math.min(a.y, b.y),
                          w: Math.abs(a.x - b.x),
                          h: Math.abs(a.y - b.y),
                        });
                      }}
                      onPointerCancel={() => {
                        origin.current = null;
                        setRect(null);
                      }}
                    >
                      {config.zones.map((z, i) => (
                        <g key={z.id}>
                          <rect
                            className="zone-rect"
                            x={z.rect.x * 1000}
                            y={z.rect.y * 1000}
                            width={z.rect.w * 1000}
                            height={z.rect.h * 1000}
                          />
                          <text
                            className="zone-label"
                            x={z.rect.x * 1000 + 7}
                            y={z.rect.y * 1000 + 24}
                          >
                            {i + 1}
                          </text>
                        </g>
                      ))}
                      {station.tracks
                        .filter((t) => t.state !== "lost" && t.hits >= 3)
                        .map((t) => (
                          <g
                            key={t.id}
                            className={`pill-track ${
                              t.needsReview ? "unclear" : "assigned"
                            } ${t.state === "occluded" ? "occluded" : ""}`}
                            onPointerDown={(e) => {
                              if (!drawing) {
                                e.stopPropagation();
                                selectTrack(t.id);
                              }
                            }}
                          >
                            <path
                              d={t.trail
                                .map(
                                  (p, i) =>
                                    `${i === 0 || p.breakBefore ? "M" : "L"} ${
                                      p.x * 1000
                                    } ${p.y * 1000}`
                                )
                                .join(" ")}
                              fill="none"
                            />
                            <rect
                              x={t.rect.x * 1000 - 5}
                              y={t.rect.y * 1000 - 5}
                              width={t.rect.w * 1000 + 10}
                              height={t.rect.h * 1000 + 10}
                              className={
                                selected === t.id ? "selected-track" : ""
                              }
                            />
                            <rect
                              className="hit-target"
                              x={t.x * 1000 - 25}
                              y={t.y * 1000 - 25}
                              width="50"
                              height="50"
                            />
                            <text
                              x={t.rect.x * 1000 - 3}
                              y={t.rect.y * 1000 - 12}
                            >
                              {t.id}
                              {t.state === "occluded" ? " · ?" : ""}
                            </text>
                          </g>
                        ))}
                      {station.visualTracks.map((t) => (
                        <g key={t.id} className="pill-track unclear">
                          <path
                            d={t.trail
                              .map(
                                (p, i) =>
                                  `${i ? "L" : "M"} ${p.x * 1000} ${p.y * 1000}`
                              )
                              .join(" ")}
                            fill="none"
                          />
                          {t.state === "visible" && (
                            <rect
                              x={t.rect.x * 1000}
                              y={t.rect.y * 1000}
                              width={t.rect.w * 1000}
                              height={t.rect.h * 1000}
                            />
                          )}
                          <text x={t.rect.x * 1000} y={t.rect.y * 1000 - 10}>
                            {t.id}
                            {t.state === "lost"
                              ? " · Weg offen"
                              : " · Bildspur"}
                          </text>
                        </g>
                      ))}
                      {rect && (
                        <rect
                          className="draft-zone"
                          x={rect.x * 1000}
                          y={rect.y * 1000}
                          width={rect.w * 1000}
                          height={rect.h * 1000}
                        />
                      )}
                    </svg>
                  )}
                  {drawing && selectionNavigation && !frozen && station.source !== "none" ? (
                    <PointPicker key={drawing} label={corner ? "Zweite Ecke" : "Erste Ecke"}
                      anchor={corner} onPoint={placeCorner} />
                  ) : drawing && (
                    <span className="drawing-hint">
                      {drawing === "object"
                        ? "Ein sichtbares Objekt mit etwas Rand markieren"
                        : drawing === "grid"
                          ? "Bereich um die ganze Box ziehen"
                          : "Bereich um ein Fach ziehen"}
                    </span>
                  )}
                </div>
                <div className="camera-actions">
                  <div className="button-row">
                    {station.source === "none" ? (
                      <Button
                        kind="secondary"
                        onClick={() => fileRef.current?.click()}
                      >
                        Video öffnen
                      </Button>
                    ) : (
                      <>
                        <Button
                          kind="secondary"
                          onClick={() => resetDialog.current?.showModal()}
                        >
                          Neu einrichten
                        </Button>
                        {frozen && (
                          <AccessibleButton
                            intent="primary"
                            className="primary"
                            onClick={station.toggleRunning}
                          >
                            {station.isRunning
                              ? "Beobachtung pausieren"
                              : "Beobachtung fortsetzen"}
                          </AccessibleButton>
                        )}
                      </>
                    )}
                    {station.source === "demo" && frozen && (
                      <Button
                        kind="secondary"
                        onClick={station.simulateOcclusion}
                      >
                        Verdeckung testen
                      </Button>
                    )}
                  </div>
                  <div className="legend">
                    <span className="legend-line" />
                    Positionsspur <span className="legend-dot" />
                    Prüfung offen
                  </div>
                </div>
                {station.source === "video" && !frozen && (
                  <div className="video-controls">
                    <Button
                      kind="secondary"
                      onClick={() => {
                        const v = station.videoRef.current;
                        if (v) {
                          station.clearVisualObjects();
                          if (v.paused)
                            void v
                              .play()
                              .catch(() =>
                                station.setError("Video nicht abspielbar.")
                              );
                          else v.pause();
                        }
                      }}
                    >
                      Video abspielen / anhalten
                    </Button>
                    <label>
                      Position in Sekunden{" "}
                      <TextInput
                        type="number"
                        min="0"
                        step="0.1"
                        defaultValue="0"
                        onChange={(e) => {
                          const v = station.videoRef.current;
                          station.clearVisualObjects();
                          if (v && Number.isFinite(v.duration))
                            v.currentTime = Math.max(
                              0,
                              Math.min(v.duration, Number(e.target.value))
                            );
                        }}
                      />
                    </label>
                  </div>
                )}
                <NativeInput
                  ref={fileRef}
                  hidden
                  type="file"
                  accept="video/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void station.openVideo(f);
                  }}
                />
              </section>
              {station.error && (
                <p role="alert" className="error">
                  {t(station.error)}
                </p>
              )}
              <p className="status-message" role="status">
                <span aria-hidden="true">ⓘ</span> {t(station.notice)}
              </p>
            </div>
            <aside className="side-column">
              <nav className="side-tabs" aria-label="Prüfbereich">
                {[
                  ["setup", "Einrichten"],
                  ["tracks", "Tablettenspuren"],
                  ["plan", "Fächer"],
                  ["packages", "Packungen"],
                ].map(([id, label]) => (
                  <Button
                    key={id}
                    kind="secondary"
                    aria-pressed={sideTab === id}
                    onClick={() => setSideTab(id)}
                  >
                    {label}
                  </Button>
                ))}
              </nav>
              <div className="side-content">
                <div hidden={sideTab !== "setup"}>
                  {" "}
                  {!frozen && station.source !== "none" && (
                    <section className="panel setup-panel">
                      <div className="section-title">
                        <h2>{t("Auf deine Box einstellen")}</h2>
                        <span className="small-tag">Einmal einrichten</span>
                      </div>
                      <p>
                        Markiere die Fächer direkt im Bild. Das klappt mit
                        Wochenboxen, Tagesboxen oder einzelnen Bechern.
                      </p>
                      {station.devices.length > 1 && (
                        <label>
                          Kamera{" "}
                          <Select
                            value={cameraId}
                            onChange={(e) => {
                              setCameraId(e.target.value);
                              setEmptyChecked(false);
                              void station.startCamera(e.target.value);
                            }}
                          >
                            <option value="">Standardkamera</option>
                            {station.devices.map((d) => (
                              <option key={d.deviceId} value={d.deviceId}>
                                {d.label || "Kamera"}
                              </option>
                            ))}
                          </Select>
                        </label>
                      )}
                      <div className="form-row">
                        <label>
                          Fachname{" "}
                          <TextInput
                            value={zoneName}
                            maxLength={120}
                            onChange={(e) => setZoneName(e.target.value)}
                            placeholder="z. B. Montag morgens"
                          />
                        </label>
                        <Button
                          kind="secondary"
                          aria-pressed={drawing === "single"}
                          onClick={() =>
                            setDrawing(drawing === "single" ? null : "single")
                          }
                        >
                          {drawing === "single"
                            ? "Zeichnen abbrechen"
                            : "Ein Fach zeichnen"}
                        </Button>
                      </div>
                      <Disclosure>
                        <DisclosureTrigger>Mehrere Fächer als Raster markieren</DisclosureTrigger>
                        <div className="form-row">
                          <label>
                            Zeilen{" "}
                            <TextInput
                              type="number"
                              min="1"
                              max="8"
                              value={rows}
                              onChange={(e) =>
                                setRows(
                                  Math.max(
                                    1,
                                    Math.min(8, Number(e.target.value) || 1)
                                  )
                                )
                              }
                            />
                          </label>
                          <label>
                            Spalten{" "}
                            <TextInput
                              type="number"
                              min="1"
                              max="14"
                              value={cols}
                              onChange={(e) =>
                                setCols(
                                  Math.max(
                                    1,
                                    Math.min(14, Number(e.target.value) || 1)
                                  )
                                )
                              }
                            />
                          </label>
                          <Button
                            kind="secondary"
                            aria-pressed={drawing === "grid"}
                            onClick={() =>
                              setDrawing(drawing === "grid" ? null : "grid")
                            }
                          >
                            {drawing === "grid"
                              ? "Abbrechen"
                              : "Rasterbereich zeichnen"}
                          </Button>
                        </div>
                      </Disclosure>
                      <div className="zone-list">
                        {config.zones.map((z, i) => (
                          <div key={z.id}>
                            <span>{i + 1}</span>
                            <TextInput
                              aria-label={`Name für Fach ${i + 1}`}
                              value={z.label}
                              maxLength={120}
                              onChange={(e) =>
                                changeConfig({
                                  ...config,
                                  zones: config.zones.map((a) =>
                                    a.id === z.id
                                      ? { ...a, label: e.target.value }
                                      : a
                                  ),
                                })
                              }
                            />
                            <Button
                              className="icon-button"
                              aria-label={`${z.label} entfernen`}
                              onClick={() =>
                                changeConfig({
                                  ...config,
                                  zones: config.zones.filter(
                                    (a) => a.id !== z.id
                                  ),
                                  doses: config.doses.filter(
                                    (d) => d.zoneId !== z.id
                                  ),
                                })
                              }
                            >
                              ×
                            </Button>
                          </div>
                        ))}
                      </div>
                      {setupError && (
                        <p className="error" role="alert">
                          {setupError}
                        </p>
                      )}
                      {station.source === "video" && (
                        <div className="calibration">
                          <h3>Video beginnt schon mit Tabletten?</h3>
                          <p>
                            {t("Halte das Video an und markiere einzelne sichtbare Objekte. Ihre Bildwege werden beobachtet; Herkunft und Fachinhalt bleiben ungeklärt.")}</p>
                          <Button
                            kind="secondary"
                            disabled={
                              !station.ready || station.visualTracks.length >= 8
                            }
                            onClick={() => {
                              station.videoRef.current?.pause();
                              setDrawing(
                                drawing === "object" ? null : "object"
                              );
                            }}
                          >
                            {drawing === "object"
                              ? "Markieren abbrechen"
                              : "Sichtbares Objekt markieren"}
                          </Button>
                          <p>
                            {station.visualTracks.length} von 8 Objekten
                            markiert
                          </p>
                          {station.visualTracks.length > 0 && (
                            <Button
                              kind="secondary"
                              onClick={station.clearVisualObjects}
                            >
                              Markierungen löschen
                            </Button>
                          )}
                          <AccessibleButton
                            intent="primary"
                            className="primary"
                            disabled={
                              !station.visualTracks.length || Boolean(drawing)
                            }
                            onClick={() => {
                              setSideTab("tracks");
                              station.startVisualObservation();
                            }}
                          >
                            Markierte Objekte beobachten
                          </AccessibleButton>
                        </div>
                      )}
                      <div className="calibration">
                        <div className="toggle-row">
                          <Checkbox
                            id="medication-station-index-1"
                            checked={emptyChecked}
                            onChange={(e) => setEmptyChecked(e.target.checked)}
                            labelText={
                              <>
                                Arbeitsfläche und alle Fächer sind frei von
                                Tabletten. Kamera und Box bleiben an dieser
                                Stelle.
                              </>
                            }
                          />
                        </div>
                        <AccessibleButton
                          intent="primary"
                          className="primary"
                          disabled={
                            !emptyChecked || !station.ready || Boolean(drawing)
                          }
                          onClick={() => {
                            setSelected(null);
                            setSideTab("tracks");
                            station.calibrate();
                          }}
                        >
                          Leeren Zustand merken & verfolgen
                        </AccessibleButton>
                      </div>
                    </section>
                  )}
                  {station.source === "none" && (
                    <p className="callout">
                      Schalte zuerst die Kamera ein oder öffne die Simulation.
                    </p>
                  )}
                  {frozen && (
                    <p className="callout">
                      Die Einrichtung bleibt während der Beobachtung fest. Zum
                      Ändern „Neu einrichten“ wählen.
                    </p>
                  )}
                </div>
                <div hidden={sideTab !== "tracks"}>
                  {" "}
                  <section className="panel">
                    {station.visualMode && (
                      <section>
                        <h2>Beobachtete Bildwege</h2>
                        <p>
                          Bildbewegung kann auch von der Kamera stammen. Ein
                          Abbruch belegt weder Aufnahme noch Ablage einer
                          Tablette.
                        </p>
                        {station.visualTracks.map((t) => (
                          <article key={t.id} className="callout">
                            <strong>
                              {t.id}:{" "}
                              {t.state === "visible"
                                ? "Im Bild verfolgt"
                                : "Weiterer Weg offen"}
                            </strong>
                            <p>
                              {(t.startedAt / 1000).toFixed(1)}–
                              {(t.lastSeenAt / 1000).toFixed(1)} Sekunden im
                              Video ·{" "}
                              {((t.lastSeenAt - t.startedAt) / 1000).toFixed(1)}{" "}
                              Sekunden sichtbare Folge
                            </p>
                            {t.reason && <p>{t.reason}</p>}
                          </article>
                        ))}
                      </section>
                    )}
                    <div hidden={station.visualMode} className="section-title">
                      <h2>Tablettenspuren</h2>
                      <span className="small-tag">
                        {visible.length} sichtbar · {unclear.length} offen
                      </span>
                    </div>
                    {!station.visualMode &&
                    !visible.length &&
                    !unclear.length ? (
                      <p className="muted">
                        Sobald kleine Objekte hinzukommen, erscheinen hier ihre
                        Positionen und Wege. Die Erkennung allein bestätigt noch
                        keine Tablette.
                      </p>
                    ) : (
                      <div className="track-list">
                        {station.tracks
                          .filter((t) => t.hits >= 3 && t.state !== "lost")
                          .map((t) => (
                            <Button
                              key={t.id}
                              className={`track-card ${
                                selected === t.id ? "selected" : ""
                              }`}
                              onClick={() => selectTrack(t.id)}
                            >
                              <span
                                className={`track-dot ${
                                  t.needsReview ? "" : "known"
                                }`}
                              />
                              <strong>{t.id}</strong>
                              <span>
                                {t.state === "occluded"
                                  ? "Verdeckt"
                                  : t.medicineId
                                    ? config.medicines.find(
                                        (m) => m.id === t.medicineId
                                      )?.name
                                    : "Objekt prüfen"}
                              </span>
                              <small>
                                x {Math.round(t.x * 100)} % · y{" "}
                                {Math.round(t.y * 100)} %
                              </small>
                            </Button>
                          ))}
                      </div>
                    )}
                    {track && track.state !== "lost" && (
                      <div className="assignment">
                        <h3>{track.id} prüfen und zuordnen</h3>
                        <p>
                          {t("Prüfe die sichtbare Tablette und ihre Herkunft aus der richtigen Packung. Nach einer Verdeckung muss diese Zuordnung erneut geprüft werden.")}</p>
                        <div className="form-row">
                          <label>
                            Medikament aus dem Plan{" "}
                            <Select
                              value={medicineId}
                              onChange={(e) => {
                                setMedicineId(e.target.value);
                                setAssignmentChecked(false);
                              }}
                            >
                              <option value="">Bitte auswählen</option>
                              {config.medicines.map((m) => (
                                <option value={m.id} key={m.id}>
                                  {m.name} · {m.strength} · {m.form}
                                </option>
                              ))}
                            </Select>
                          </label>
                          <label>
                            Tablettenanteil{" "}
                            <Select
                              value={portion}
                              onChange={(e) => {
                                setPortion(Number(e.target.value));
                                setAssignmentChecked(false);
                              }}
                            >
                              <option value="1">1 ganze Tablette</option>
                              <option value="0.5">
                                ½ Tablette – Teilbarkeit geprüft
                              </option>
                            </Select>
                          </label>
                        </div>
                        {packageForAssignment && (
                          <div className="package-origin">
                            <strong>
                              Dokumentierte Packung:{" "}
                              {packageForAssignment.medicine.name} ·{" "}
                              {packageForAssignment.medicine.strength}
                            </strong>
                            <img
                              className="package-preview"
                              src={packageForAssignment.images[0]}
                              alt="Bestätigter Packungsbeleg zur ausgewählten Tablette"
                            />
                            <div className="toggle-row">
                              <Checkbox
                                id="medication-package-origin"
                                checked={originChecked}
                                onChange={(e) =>
                                  setOriginChecked(e.target.checked)
                                }
                                labelText={
                                  <>
                                    Die Entnahme dieser Tablette aus dieser
                                    Packung bzw. ihrem zugehörigen Blister
                                    selbst gesehen.
                                  </>
                                }
                              />
                            </div>
                          </div>
                        )}
                        {track.appearanceReference && (
                          <p className="fine">
                            Aussehen bei der letzten Zuordnung:{" "}
                            {describeAppearance(track.appearanceReference)}.
                            Ähnliches Aussehen bestätigt keine Identität.
                          </p>
                        )}
                        <div className="toggle-row">
                          <Checkbox
                            id="medication-station-index-2"
                            checked={assignmentChecked}
                            onChange={(e) =>
                              setAssignmentChecked(e.target.checked)
                            }
                            labelText={
                              <>
                                Tablette, Stärke, Herkunft und gegebenenfalls
                                Teilbarkeit selbst geprüft.
                              </>
                            }
                          />
                        </div>
                        <AccessibleButton
                          intent="primary"
                          className="primary"
                          disabled={
                            !assignmentChecked ||
                            !config.medicines.some(
                              (m) => m.id === medicineId
                            ) ||
                            track.state !== "visible" ||
                            !station.isRunning
                          }
                          onClick={() => {
                            if (
                              station.assign(
                                track.id,
                                medicineId,
                                portion,
                                originChecked
                                  ? packageForAssignment?.id
                                  : undefined
                              )
                            ) {
                              setAssignmentChecked(false);
                              setOriginChecked(false);
                            }
                          }}
                        >
                          Zuordnung dokumentieren
                        </AccessibleButton>
                        {track.state === "occluded" && (
                          <p className="callout">
                            Das Objekt muss wieder sichtbar sein.
                          </p>
                        )}
                      </div>
                    )}
                    <Disclosure className="tuning" hidden={station.visualMode}>
                      <DisclosureTrigger>Erkennung an die Arbeitsfläche anpassen</DisclosureTrigger>
                      <p className="fine">
                        Eine matte, kontrastreiche Unterlage und gleichmäßiges
                        Licht verbessern die Erkennung. Glanz, Berührungen und
                        Finger können kleine Objekte verdecken.
                      </p>
                      <label>
                        Unterschied zum leeren Bild:{" "}
                        {station.settings.threshold}
                        <NativeInput
                          type="range"
                          min="15"
                          max="90"
                          value={station.settings.threshold}
                          onChange={(e) =>
                            station.setSettings({
                              ...station.settings,
                              threshold: Number(e.target.value),
                            })
                          }
                        />
                      </label>
                      <label>
                        Kleinste Objektfläche: {station.settings.minPixels}{" "}
                        Pixel
                        <NativeInput
                          type="range"
                          min="4"
                          max="80"
                          value={station.settings.minPixels}
                          onChange={(e) =>
                            station.setSettings({
                              ...station.settings,
                              minPixels: Number(e.target.value),
                            })
                          }
                        />
                      </label>
                    </Disclosure>
                  </section>
                </div>
                <div hidden={sideTab !== "plan"}>
                  <section className="panel plan-summary">
                    <span className="eyebrow">SOLL UND BEOBACHTUNG</span>
                    <div className="section-title">
                      <h2>{t("Deine Fächer")}</h2>
                      <span className="small-tag">{config.zones.length}</span>
                    </div>
                    <p className="muted">
                      {config.person ? `${config.person} · ` : ""}
                      {config.date
                        ? new Date(
                            `${config.date}T12:00:00`
                          ).toLocaleDateString("de-DE", {
                            day: "numeric",
                            month: "long",
                          })
                        : "Datum offen"}
                    </p>
                    {!confirmedAt && (
                      <p className="callout">
                        Der Medikationsplan ist noch nicht bestätigt.{" "}
                        <Button
                          kind="tertiary"
                          onClick={() => setTab("plan")}
                        >
                          Plan prüfen →
                        </Button>
                      </p>
                    )}
                    {!results.length && (
                      <div className="empty compact-empty">
                        <strong>Jede Box passt hierher.</strong>
                        <p>
                          {t("Schalte die Kamera ein und markiere Deine Fächer im Bild.")}</p>
                      </div>
                    )}
                    {station.visualMode && (
                      <p className="callout">
                        Die Bildbeobachtung prüft keine Fachbelegung. Der
                        Anfangsbestand und verdeckte Ablagen sind unbekannt.
                      </p>
                    )}
                    {!station.visualMode &&
                      results.map((r, i) => (
                        <div className="compartment" key={r.zone.id}>
                          <div className="compartment-title">
                            <span className="zone-number">{i + 1}</span>
                            <strong>{r.zone.label}</strong>
                            <span
                              className={`compartment-state ${
                                r.status === "matches" &&
                                confirmedAt &&
                                station.isRunning
                                  ? "match"
                                  : ""
                              }`}
                            >
                              {!station.isRunning && frozen
                                ? "Pausiert"
                                : r.status === "matches" && confirmedAt
                                  ? "Zugeordnet"
                                  : r.status === "unclear"
                                    ? "Prüfen"
                                    : r.status === "mismatch"
                                      ? "Abweichung"
                                      : "Offen"}
                            </span>
                          </div>
                          {r.rows
                            .filter((a) => a.expected || a.observed)
                            .map((a) => (
                              <div className="dose-row" key={a.medicine.id}>
                                <div>
                                  {a.medicine.name}
                                  <small>{a.medicine.strength}</small>
                                </div>
                                <span>
                                  {number(a.observed)}{" "}
                                  <em>/ {number(a.expected)}</em>
                                </span>
                              </div>
                            ))}
                          {r.unknown > 0 && (
                            <p className="unclear-text">
                              {r.unknown} Objekt(e) ohne sichere Zuordnung
                            </p>
                          )}
                          {!r.rows.some((a) => a.expected) && (
                            <p className="fine">Keine Sollmenge eingetragen.</p>
                          )}
                        </div>
                      ))}
                    <p className="fine">
                      Gezählt werden aktuell sichtbare, manuell zugeordnete
                      Objekte. „Zugeordnet“ ist keine medizinische Freigabe. Die
                      fertig gestellte Box muss abschließend geprüft werden.
                    </p>
                  </section>
                </div>
                <div hidden={sideTab !== "packages"}>
                  <PackageReader
                    station={station}
                    config={config}
                    active={sideTab === "packages" && tab === "workspace"}
                    onSelect={(id) => {
                      setMedicineId(id);
                      setAssignmentChecked(false);
                    }}
                  />
                </div>
              </div>
            </aside>
          </div>
        </div>
        {tab === "plan" && (
          <PlanEditor
            config={config}
            onChange={changeConfig}
            locked={frozen}
            confirmed={Boolean(confirmedAt)}
            onConfirm={() => {
              setConfirmedAt(new Date().toISOString());
              setTab("workspace");
            }}
          />
        )}
        {tab === "history" && (
          <section className="panel history">
            <div className="section-title">
              <div>
                <span className="eyebrow">NACHVOLLZIEHBAR BLEIBEN</span>
                <h1>Beobachtungen</h1>
              </div>
              <Button
                kind="secondary"
                disabled={
                  !station.events.length &&
                  !station.visualTracks.length &&
                  !station.packageEvidence.length
                }
                onClick={() =>
                  downloadJson(`medistell-beobachtung-${config.date}.json`, {
                    version: 1,
                    prototype: true,
                    source: station.source,
                    exportedAt: new Date().toISOString(),
                    planConfirmedAt: confirmedAt,
                    config,
                    tracks: station.tracks,
                    visualObservation: station.visualMode,
                    visualTracks: station.visualTracks,
                    visualSampling: station.visualSampling,
                    events: station.events,
                    evidence: station.evidence,
                    packageEvidence: station.packageEvidence,
                    droppedEvents: station.droppedEvents,
                    segments: station.segments,
                    note: "Beobachtungsprotokoll eines Entwicklungsprototyps. Manuelle Zuordnungen sind keine automatische Medikamentenidentifikation oder medizinische Freigabe.",
                  })
                }
              >
                Protokoll herunterladen
              </Button>
            </div>
            <p>
              Beobachtete Ereignisse und manuelle Zuordnungen. Die letzten 32
              Belegbilder bleiben nur in dieser Sitzung und werden beim Export
              mitgespeichert.
            </p>
            <p>
              {station.packageEvidence.length} bestätigte Packungsbelege mit
              Aufnahme und Planeintrag bleiben bis zum Schließen dieser Sitzung
              erhalten (höchstens 40).
            </p>
            {station.packageEvidence.map((pack) => (
              <Disclosure key={pack.id} id={`pack-${pack.id}`}>
                <DisclosureTrigger>
                  Packungsbeleg: {pack.medicine.name} · {pack.medicine.strength}{" "}
                  · {clock(pack.confirmedAt)}
                </DisclosureTrigger>
                <p>
                  {t("Mit dem Plan verglichen und von dir bestätigt. Die Aufnahme belegt keine unbeobachtete Entnahme.")}</p>
                <div className="package-frames">
                  {pack.images.map((src, i) => (
                    <img
                      key={i}
                      src={src}
                      alt={`Bestätigte Packung ${pack.medicine.name}, Aufnahme ${i + 1}`}
                    />
                  ))}
                </div>
              </Disclosure>
            ))}
            {station.droppedEvents > 0 && (
              <p className="callout">
                {station.droppedEvents} ältere Ereignisse wurden aus dem
                Sitzungspuffer entfernt. Das Protokoll ist nicht vollständig.
              </p>
            )}
            {station.visualMode && (
              <p className="callout">
                Die markierten Bildwege und ihre Abbruchgründe sind im Protokoll
                enthalten. Sie bestätigen keine Medikamentenidentität oder
                Fachbelegung.
              </p>
            )}
            {!station.events.length ? (
              <div className="empty">
                Noch keine Beobachtungen. Am Arbeitsplatz beginnen.
              </div>
            ) : (
              <ol className="event-list">
                {[...station.events].reverse().map((e) => (
                  <li key={e.id}>
                    <time>{clock(e.at)}</time>
                    <span
                      className={`event-dot ${
                        e.type === "assigned" ? "green" : ""
                      }`}
                    />
                    <div>
                      <strong>
                        {labels[e.type]}{" "}
                        <span className="fine">
                          {e.trackId !== "—" ? e.trackId : ""}
                        </span>
                      </strong>
                      <p>
                        {e.detail}
                        {e.zoneId
                          ? ` · ${
                              config.zones.find((z) => z.id === e.zoneId)
                                ?.label ?? e.zoneId
                            }`
                          : ""}
                      </p>
                      {e.packageEvidenceId && (
                        <Anchor href={`#pack-${e.packageEvidenceId}`}>
                          Zugehörigen Packungsbeleg ansehen
                        </Anchor>
                      )}
                      {station.evidence.find((a) => a.eventId === e.id) && (
                        <Disclosure>
                          <DisclosureTrigger>Belegbild</DisclosureTrigger>
                          <img
                            className="evidence-image"
                            alt={`Arbeitsfläche um ${clock(e.at)}`}
                            src={
                              station.evidence.find((a) => a.eventId === e.id)!
                                .image
                            }
                          />
                        </Disclosure>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}
        {tab === "help" && (
          <section className="panel help">
            <span className="eyebrow">FÜR DEN EIGENEN TISCH GEMACHT</span>
            <h1>Einrichten. Hinlegen. Nachvollziehen.</h1>
            <ol className="steps">
              <li>
                <h2>Kamera und Licht</h2>
                <p>
                  Eine Webcam oder rückseitige Handykamera stabil von oben
                  ausrichten. Hände, Packung, Ablage und Box müssen im Bild
                  liegen. Diffuses Licht und eine matte Unterlage helfen.
                </p>
              </li>
              <li>
                <h2>Eigene Fächer markieren</h2>
                <p>
                  Einzelne Fächer frei ziehen oder eine Box in ein Raster
                  teilen. Becher funktionieren ebenfalls. Fachnamen können
                  Wochentag, Datum und Tageszeit enthalten. Box und Kamera
                  danach nicht verschieben.
                </p>
              </li>
              <li>
                <h2>Plan und leeren Zustand prüfen</h2>
                <p>
                  Medikament, Stärke und Darreichungsform aus dem gültigen Plan
                  eintragen. Die Stückzahl je Fach festlegen und den Plan
                  bestätigen. Vor der Beobachtung müssen Arbeitsfläche und
                  Fächer tablettenfrei sein.
                </p>
              </li>
              <li>
                <h2>Tabletten verfolgen</h2>
                <p>
                  Eine Packung zur Zeit verwenden. Jede Tablette einzeln
                  sichtbar ablegen. Die App erkennt kleine veränderte Objekte,
                  zeigt ihre Wege und behält ihre IDs, solange die Beobachtung
                  eindeutig bleibt. Die erste Zuordnung zur Packung wird
                  manuell bestätigt.
                </p>
              </li>
              <li>
                <h2>Unterbrechungen klären</h2>
                <p>
                  Bei verdeckten, überlagerten, verlorenen oder gekreuzten
                  Objekten bleibt die Identität ungeklärt. Hände entfernen und
                  Tabletten auseinanderlegen. Herkunft und Inhalt selbst
                  kontrollieren, bevor die Zuordnung erneut bestätigt wird.
                </p>
              </li>
            </ol>
            <div className="callout">
              <strong>Was dieser Prototyp leistet</strong>
              <p>
                Positionsverfolgung und geometrischer Fachabgleich aus echten
                Kamerabildern; optionales Lesen sichtbarer Packungsbeschriftung.
                Er kann Wirkstoff oder Stärke einer losen Tablette nicht aus
                ihrem Aussehen beweisen. Er erkennt keine chemische
                Zusammensetzung, bestätigt keine Einnahme und gibt keine
                gestellte Box medizinisch frei.
              </p>
            </div>
            <h2>Videos mit belegtem Anfang</h2>
            <p>
              Eine Videoaufnahme öffnen und an einer gut sichtbaren Stelle
              anhalten. Mit „Sichtbares Objekt markieren“ lassen sich bis zu acht
              einzelne Objekte mit etwas Rand einrahmen. „Markierte Objekte
              beobachten“ verfolgt ihre Bildausschnitte ohne leere
              Ausgangsfläche. Nach Verdeckung, Mehrdeutigkeit oder einer Pause
              endet die jeweilige Spur. Das Protokoll enthält die beobachteten
              Zeiträume; eine Bewegung im Bild beweist keine Ablage und kann
              auch von der Kamera stammen.
            </p>
            <h2>{t("Deine Daten")}</h2>
            <p>
              Positionsverfolgung, Video-Dateien und Belegbilder werden im
              Browser verarbeitet. Nur bei aktivierter Packungserkennung gehen
              einzelne Kamerabilder an den konfigurierten OpenAI-Dienst. Ein
              Plan wird nur auf ausdrückliche Auswahl im Browser gespeichert;
              Protokolle lassen sich herunterladen.
            </p>
            <h2>Ohne zusätzliche Dienste testen</h2>
            <p>
              Die Simulation erzeugt Bilder, die durch dieselbe Objekterkennung
              und dasselbe Tracking wie die Kamera laufen. „Verdeckung
              testen“ zeigt, wie eine zuvor bestätigte Zuordnung wieder
              ungeklärt wird.
            </p>
            <AccessibleButton
              intent="primary"
              className="primary"
              disabled={frozen}
              onClick={() => {
                startDemo();
                setTab("workspace");
              }}
            >
              Simulation öffnen
            </AccessibleButton>
          </section>
        )}
      </main>
      <footer>
        Entwicklungsprototyp · Abschließende Kontrolle durch die stellende
        Person
      </footer>
      <DialogSurface ref={resetDialog}>
        <h2>Arbeitsplatz neu einrichten?</h2>
        <p>
          Die Kamera wird gestoppt und aktuelle Spuren werden verworfen. Plan
          und Fachbereiche bleiben erhalten. Alte Ereignisse bleiben im
          Protokoll als vorherige Beobachtung sichtbar.
        </p>
        <div className="button-row">
          <Button
            kind="secondary"
            onClick={() => resetDialog.current?.close()}
          >
            Weiter beobachten
          </Button>
          <AccessibleButton
            intent="primary"
            className="primary"
            onClick={reset}
          >
            Neu einrichten
          </AccessibleButton>
        </div>
      </DialogSurface>
    </div>
  );
}
