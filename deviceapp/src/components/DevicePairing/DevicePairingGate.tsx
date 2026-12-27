import { forgetOfflineProfile } from "@/lib/offlineProfile";
import { runtimeConfig } from "@/lib/runtimeConfig";
import { Button, InlineLoading } from "@/components/DeviceUI/SettingsControls";
import ScreenTitle from "@/components/DeviceUI/ScreenTitle";
import SplitDetailLayout from "@/components/DeviceUI/SplitDetailLayout";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import {
  clearDeviceCredential,
  exchangeDevicePairing,
  getDeviceCredential,
  pairingQrValue,
  saveDeviceCredential,
  startDevicePairing,
  type PairingSession,
  verifyDeviceCredential,
} from "../../lib/devicePairing";
import styles from "./devicePairing.module.scss";

type Phase = "checking" | "starting" | "waiting" | "paired" | "error";

const DEVICE_HEARTBEAT_INTERVAL_MS = 60_000;
const localCompanion = import.meta.env.DEV &&
  /^http:\/\/(localhost|127\.0\.0\.1):9002\/v1\/?$/.test(runtimeConfig.companionApiUrl);

function PreviewButton() {
  if (!localCompanion || !["localhost", "127.0.0.1"].includes(location.hostname)) return null;
  return (
    <Button kind="secondary" onClick={() => window.open("http://127.0.0.1:3210/home-start", "_blank", "noopener,noreferrer")}>
      Ersteinrichtung am Gerät testen
    </Button>
  );
}

export default function DevicePairingGate({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>("checking");
  const [session, setSession] = useState<PairingSession | null>(null);
  const [qrCode, setQrCode] = useState("");
  const [error, setError] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [codeCopied, setCodeCopied] = useState(false);

  const beginPairing = useCallback(async () => {
    setPhase("starting");
    setError("");
    setSession(null);
    setQrCode("");
    setCodeCopied(false);
    try {
      const [nextSession, { default: QRCode }] = await Promise.all([
        startDevicePairing(),
        import("qrcode"),
      ]);
      const image = await QRCode.toDataURL(pairingQrValue(nextSession), {
        errorCorrectionLevel: "M",
        margin: 2,
        width: 420,
        color: { dark: "#121619", light: "#ffffff" },
      });
      setSession(nextSession);
      setQrCode(image);
      setPhase("waiting");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Kopplung konnte nicht gestartet werden.");
      setPhase("error");
    }
  }, []);

  useEffect(() => {
    const credential = getDeviceCredential();
    if (!credential) {
      void beginPairing();
      return;
    }
    void verifyDeviceCredential(credential).then((verification) => {
      if (verification === "invalid") {
        forgetOfflineProfile();
        clearDeviceCredential();
        void beginPairing();
      } else {
        // A temporary or ambiguous API failure must not destroy a valid
        // pairing. Other device features can reconnect when the API recovers.
        setPhase("paired");
      }
    }).catch(() => {
      // Keep a previously paired device usable during a temporary API outage.
      setPhase("paired");
    });
  }, [beginPairing]);

  useEffect(() => {
    if (phase !== "waiting" || !session) return;
    let cancelled = false;
    let polling = false;

    const updateCountdown = () => {
      const remaining = Math.max(0, Math.ceil((Date.parse(session.expiresAt) - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0 && !cancelled) {
        setError("Der Kopplungscode ist abgelaufen.");
        setPhase("error");
      }
    };
    const poll = async () => {
      if (polling || cancelled) return;
      polling = true;
      try {
        const credential = await exchangeDevicePairing(session);
        if (credential && !cancelled) {
          saveDeviceCredential(credential);
          setPhase("paired");
        }
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "Kopplung fehlgeschlagen.");
          setPhase("error");
        }
      } finally {
        polling = false;
      }
    };

    updateCountdown();
    void poll();
    const countdownTimer = window.setInterval(updateCountdown, 1_000);
    const pollTimer = window.setInterval(() => void poll(), 3_000);
    return () => {
      cancelled = true;
      window.clearInterval(countdownTimer);
      window.clearInterval(pollTimer);
    };
  }, [phase, session]);

  useEffect(() => {
    if (phase !== "paired") return;

    let stopped = false;
    let inFlight = false;
    const heartbeat = async () => {
      const credential = getDeviceCredential();
      if (stopped || inFlight || !credential) return;
      inFlight = true;
      try {
        const result = await verifyDeviceCredential(credential);
        if (!stopped && result === "invalid" && getDeviceCredential()?.deviceApiKey === credential.deviceApiKey) {
          forgetOfflineProfile();
          clearDeviceCredential();
          // Reset all in-memory data and active calls before pairing again.
          window.location.reload();
        }
      } catch {
        // A heartbeat failure is reflected by the timestamp becoming stale.
        // The device remains usable and retries on the next interval.
      } finally {
        inFlight = false;
      }
    };

    void heartbeat();
    const heartbeatTimer = window.setInterval(
      () => void heartbeat(),
      DEVICE_HEARTBEAT_INTERVAL_MS,
    );
    return () => {
      stopped = true;
      window.clearInterval(heartbeatTimer);
    };
  }, [phase]);

  if (phase === "paired") return children;

  const connectionCode = session ? pairingQrValue(session) : "";
  const copyConnectionCode = async () => {
    try {
      await navigator.clipboard.writeText(connectionCode);
      setCodeCopied(true);
      window.setTimeout(() => setCodeCopied(false), 2_500);
    } catch {
      setCodeCopied(false);
    }
  };

  return (
    <main className={styles.page}>
      <section className={styles.card}>
        {phase === "checking" || phase === "starting" ? (
          <div className={styles.loading}>
            <InlineLoading description="Gerät wird vorbereitet …" />
          </div>
        ) : null}
        {phase === "waiting" && session ? (
          <SplitDetailLayout
            visual={
              <div className={styles.qrFrame}>
                {qrCode ? (
                  <img src={qrCode} alt="QR-Code zum Verbinden des Geräts" />
                ) : (
                  <InlineLoading description="QR-Code wird erstellt …" />
                )}
              </div>
            }
          >
            <ScreenTitle>Gerät verbinden</ScreenTitle>
            <PreviewButton />
            {localCompanion && (
              <Button onClick={() => window.open("http://localhost:9200/", "_blank", "noopener,noreferrer")}>
                Lokale Begleit-App öffnen
              </Button>
            )}
            <p className={styles.intro}>
              {localCompanion ? "Melde dich in der lokalen Begleit-App an oder erstelle ein Konto. " : "Öffne die Begleit-App deiner Installation. "}
              Wähle <strong>Gerät hinzufügen</strong> und scanne den QR-Code oder füge den kopierten Code ein.
            </p>
            <div className={styles.manualCode}>
              <div className={styles.manualCodeHeader}>
                <span>Verbindungscode</span>
                <Button kind="tertiary" onClick={() => void copyConnectionCode()} aria-live="polite">
                  {codeCopied ? "Kopiert" : "Code kopieren"}
                </Button>
              </div>
              <code tabIndex={0}>{connectionCode}</code>
            </div>
            <p className={styles.status} role="status">Warte auf Verbindung …</p>
            <p className={styles.expiry}>Code noch {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")} Minuten gültig</p>
            <div className={styles.toolsAction}>
              <Button
                kind="secondary"
                onClick={() =>
                  window.open(
                    "/download-tools",
                    "_blank",
                    "noopener,noreferrer",
                  )
                }
              >
                Desktop-App herunterladen
              </Button>
            </div>
          </SplitDetailLayout>
        ) : null}
        {phase === "error" ? (
          <div className={styles.errorPanel} role="alert">
            <ScreenTitle>Verbindung nicht möglich</ScreenTitle>
            <p>{error}</p>
            <Button onClick={() => void beginPairing()}>Neuen Code erzeugen</Button>
            <PreviewButton />
          </div>
        ) : null}
      </section>
    </main>
  );
}
