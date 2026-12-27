import { useDeviceText } from "@/components/DeviceAddress/context";
import {
  AccessibleButton,
  Checkbox,
  Disclosure,
  DisclosureTrigger,
} from "@/components/DeviceUI";
import { pairedDeviceHeaders } from "@/lib/devicePairing";
import { useEffect, useRef, useState } from "react";
import {
  packageResultSchema,
  type StationConfig,
} from "@/lib/medicationStationSchema";
import { matchPackage, type PackageObservation } from "./lib/packageEvidence";
import {
  choosePackageFrames,
  PACKAGE_CROP,
  type PackageFrame,
} from "./lib/packageFrames";
import { decodePackageFrames } from "./lib/decodePackageFrames";
import type { Station } from "./useStation";

export default function PackageReader({
  station,
  config,
  active,
  onSelect,
}: {
  station: Station;
  config: StationConfig;
  active: boolean;
  onSelect: (id: string) => void;
}) {
  const t = useDeviceText();
  const [available, setAvailable] = useState(false);
  const [cloud, setCloud] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [observation, setObservation] = useState<PackageObservation | null>(
    null
  );
  const [tick, setTick] = useState(Date.now());
  const [nextCloudAt, setNextCloudAt] = useState(0);
  const request = useRef<AbortController | null>(null);
  const context = useRef({ station, active });
  context.current = { station, active };
  useEffect(() => {
    const abort = new AbortController();
    fetch("/api/medication-station/config", {
      headers: pairedDeviceHeaders(),
      signal: abort.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!abort.signal.aborted)
          setAvailable(data?.packageRecognition === true);
      })
      .catch(() => {
        /* Local code reading remains available. */
      });
    return () => abort.abort();
  }, []);
  useEffect(() => {
    setObservation(null);
    setPreview(null);
    setBusy(false);
    setMessage("");
    const timer = setInterval(() => {
      setTick(Date.now());
      if (active)
        setPreview(
          context.current.station.capturePackageFrame()?.image ?? null
        );
    }, 700);
    return () => {
      clearInterval(timer);
      request.current?.abort();
      request.current = null;
    };
  }, [active, station.sourceVersion, station.ready]);

  async function read() {
    if (
      request.current ||
      !active ||
      station.source !== "camera" ||
      (cloud && Date.now() < nextCloudAt)
    )
      return;
    const abort = new AbortController();
    request.current = abort;
    const sourceVersion = station.sourceVersion;
    const current = () =>
      !abort.signal.aborted &&
      context.current.active &&
      context.current.station.sourceVersion === sourceVersion &&
      context.current.station.ready;
    station.clearActivePackage();
    setObservation(null);
    setBusy(true);
    setMessage(
      "Halte eine Packung ruhig im Ausschnitt. Aufnahmen werden ausgewählt …"
    );
    try {
      const frames: PackageFrame[] = [];
      for (let i = 0; i < 5; i++) {
        if (!current()) return;
        const frame = context.current.station.capturePackageFrame();
        if (frame?.sourceVersion === sourceVersion) frames.push(frame);
        if (i < 4) await new Promise((resolve) => setTimeout(resolve, 220));
      }
      const selected = choosePackageFrames(frames);
      if (!selected.length) {
        setMessage(
          "Noch keine ausreichend klare Aufnahme. Packung näher zeigen, ruhig halten und Licht prüfen."
        );
        return;
      }
      setMessage("Code wird auf diesem Gerät gelesen …");
      const codes = await decodePackageFrames(
        selected.map((f) => f.pixels),
        abort.signal
      );
      if (!current()) return;
      const result: PackageObservation = {
        id: crypto.randomUUID(),
        capturedAt: selected[0].capturedAt,
        sourceVersion,
        crop: PACKAGE_CROP,
        images: selected.map((f) => f.image),
        codes: codes.filter(
          (c, i) =>
            codes.findIndex((a) => a.format === c.format && a.raw === c.raw) ===
            i
        ),
        readings: [],
      };
      setObservation(result);
      if (cloud && available) {
        setNextCloudAt(Date.now() + 12000);
        setMessage("Beschriftung der ausgewählten Ausschnitte wird gelesen …");
        const timeout = setTimeout(() => abort.abort(), 30000);
        try {
          const response = await fetch("/api/medication-station/packages", {
            method: "POST",
            headers: pairedDeviceHeaders({
              "Content-Type": "application/json",
            }),
            body: JSON.stringify({
              images: result.images,
              frameId: result.capturedAt,
            }),
            signal: abort.signal,
          });
          if (!response.ok) throw new Error("VISION_FAILED");
          const data = await response.json();
          const parsed = packageResultSchema.parse(data);
          if (!current()) return;
          if (data.frameId !== result.capturedAt)
            throw new Error("STALE_FRAME_REFERENCE");
          if (
            parsed.packages.some(
              (p) =>
                p.sourceImage === undefined ||
                p.sourceImage >= result.images.length
            )
          )
            throw new Error("INVALID_IMAGE_REFERENCE");
          setObservation({ ...result, readings: parsed.packages });
          setMessage(
            parsed.note ||
              "Vergleiche die gelesenen Angaben mit der Packung und deinem Plan."
          );
        } finally {
          clearTimeout(timeout);
        }
      } else {
        setMessage(
          codes.length
            ? "Code gelesen. Prüfe den vorgeschlagenen Planeintrag."
            : "Kein unterstützter Code lesbar. Zeige die PZN-Striche oder den quadratischen Arzneimittelcode näher."
        );
      }
    } catch {
      // A failed optional read must not leave a seemingly confirmed partial result.
      if (request.current === abort && context.current.active) {
        setObservation(null);
        setMessage(
          "Lesen nicht abgeschlossen. Bitte erneut versuchen oder die Tablette manuell prüfen."
        );
      }
    } finally {
      if (request.current === abort) {
        request.current = null;
        setBusy(false);
      }
    }
  }
  const match = observation ? matchPackage(observation, config) : null;
  const medicine = config.medicines.find((m) => m.id === match?.medicineId);
  const stale = !!observation && tick - observation.capturedAt > 60000;
  const confirmed =
    !!observation && observation.id === station.activePackage?.id;
  return (
    <section className="panel packages">
      <div className="section-title">
        <h2>Packung erkennen</h2>
        <span className="small-tag">Schritt 1</span>
      </div>
      <p>
        {t("Zeige nur eine Packung im Ausschnitt. Beginne mit der Code-Seite; für die Beschriftung drehe die Packung und lies sie erneut.")}</p>
      {preview && (
        <img
          className="package-preview"
          src={preview}
          alt="Live-Ausschnitt für die Packungserkennung"
        />
      )}
      {station.source !== "camera" && (
        <p className="callout">
          Schalte die Live-Kamera ein. Testvideos werden hier nicht hochgeladen.
        </p>
      )}
      <div className="toggle-row">
        <Checkbox
          id="medication-package-cloud"
          checked={cloud}
          disabled={!available || busy}
          onChange={(e) => setCloud(e.target.checked)}
          labelText={<>Beschriftung zusätzlich mit OpenAI lesen</>}
        />
      </div>
      <p className="fine">
        Codes werden lokal gelesen. Mit der Zusatzfunktion sendet „Packung
        lesen“ bis zu drei ausgewählte Bildausschnitte an OpenAI. Nur die
        Packung zeigen; der Medikationsplan wird nicht mitgesendet.
      </p>
      {!available && (
        <p className="fine">
          Die optionale Texterkennung ist nicht eingerichtet oder nicht
          erreichbar. PZN und DataMatrix funktionieren lokal.
        </p>
      )}
      <AccessibleButton
        intent="primary"
        className="primary"
        disabled={
          busy ||
          !station.ready ||
          station.source !== "camera" ||
          (cloud && tick < nextCloudAt)
        }
        onClick={() => void read()}
      >
        {busy
          ? "Packung wird gelesen …"
          : cloud && tick < nextCloudAt
            ? "Bitte kurz warten …"
            : "Packung lesen"}
      </AccessibleButton>
      <p role="status">{t(message)}</p>
      {observation && (
        <article className="package">
          <span className="eyebrow">
            AUSGEWÄHLTE AUFNAHMEN ·{" "}
            {new Date(observation.capturedAt).toLocaleTimeString("de-DE")}
          </span>
          <div className="package-frames">
            {observation.images.map((src, i) => (
              <img key={i} src={src} alt={`Packungsbeleg ${i + 1}`} />
            ))}
          </div>
          {observation.codes.map((c, i) => (
            <p key={i}>
              {c.pzn ? `PZN ${c.pzn}` : "Code ohne sicher zuordenbare PZN"}
            </p>
          ))}
          {observation.readings.map((p, i) => (
            <div key={i}>
              <strong>{p.name || "Name nicht lesbar"}</strong>
              <p>
                {[p.strength, p.form, p.manufacturer]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <Disclosure>
                <DisclosureTrigger>
                  Gelesener Text aus Bild {(p.sourceImage ?? 0) + 1}
                </DisclosureTrigger>
                <p>{p.visibleText || "Kein Text lesbar"}</p>
              </Disclosure>
            </div>
          ))}
          <p>{match?.reason}</p>
          {medicine && (
            <>
              <strong>
                Plan: {medicine.name} · {medicine.strength} · {medicine.form}
              </strong>
              <AccessibleButton
                intent="primary"
                className="primary"
                disabled={busy || stale || confirmed}
                onClick={() => {
                  if (station.confirmPackage(observation, medicine.id)) {
                    onSelect(medicine.id);
                    setMessage(
                      "Packung dokumentiert. Wähle jetzt die sichtbare Tablette und bestätige ihre beobachtete Herkunft."
                    );
                  } else
                    setMessage(
                      "Packungsbeleg nicht übernommen. Erneut aufnehmen; bei 40 Belegen Protokoll exportieren und eine neue Sitzung öffnen."
                    );
                }}
              >
                {confirmed
                  ? "Packung dokumentiert"
                  : "Packung mit Plan verglichen – übernehmen"}
              </AccessibleButton>
            </>
          )}
          {stale && (
            <p className="callout">
              Aufnahme älter als eine Minute. Bitte erneut lesen.
            </p>
          )}
        </article>
      )}
      <p className="fine">
        Ein gelesener Code bestätigt keine Echtheit. Die Herkunft einer losen
        Tablette muss beobachtet und ausdrücklich bestätigt werden.
      </p>
    </section>
  );
}
