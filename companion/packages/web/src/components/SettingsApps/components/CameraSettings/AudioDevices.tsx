import React, { useState } from "react";
import { AppIcon } from "ui/AppIcon";
import { IconMicrophone, IconVolume } from "@tabler/icons-react";
import { Button, Callout, Disclosure, DisclosureTrigger, Hint, Panel } from "ui";
import { sendDeviceCommand } from "components/CompanionSync/deviceCommands";
import styles from "../../styles.module.scss";

type Device = { deviceId: string; label: string };
function devices(value: unknown): Device[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((d): d is Device =>
      Boolean(
        d &&
        typeof d.deviceId === "string" &&
        d.deviceId &&
        typeof d.label === "string",
      ),
    )
    .slice(0, 32);
}
export default function AudioDevices({
  deviceId,
  online,
  value,
}: {
  deviceId: string;
  online: boolean;
  value: unknown;
}) {
  const state =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : null;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const command = async (kind?: "input" | "output", selected?: string) => {
    setPending(true);
    setError("");
    setMessage("");
    try {
      await sendDeviceCommand({
        deviceId,
        type:
          kind === "input"
            ? "audio.input.select"
            : kind === "output"
              ? "audio.speaker.select"
              : "audio.devices.list",
        ...(kind ? { payload: { deviceId: selected || null } } : {}),
      });
      setMessage(
        kind
          ? "Die Audioauswahl wurde gespeichert. Sie gilt beim nächsten Sprachchat oder Audiotest."
          : "Die Audiogeräteliste wurde aktualisiert.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Die Audioauswahl ist fehlgeschlagen.",
      );
    } finally {
      setPending(false);
    }
  };
  return (
    <Panel as="article" className={styles.audioOutputCard}>
      <header>
        <div>
          <h3>Mikrofon & Audiotest</h3>
          <p>
            Wähle das Mikrofon am gekoppelten Gerät. In dessen
            Einstellungen unter „Kamera & Audio“ kannst du fünf Sekunden
            aufnehmen und wieder abspielen.
          </p>
        </div>
        <Button disabled={!online || pending} onClick={() => void command()}>
          Audiogeräte aktualisieren
        </Button>
      </header>
      {!state ? (
        <Hint>
          Die Device App hat noch keine Audiogeräte gemeldet.
        </Hint>
      ) : (
        <>
          {typeof state.message === "string" ? (
            <Hint>{state.message}</Hint>
          ) : null}
          {(["input", "output"] as const).map((kind) => {
            const selected =
              (kind === "input"
                ? state.selectedInputId
                : state.selectedOutputId) || "";
            const list = devices(
              kind === "input" ? state.inputs : state.outputs,
            );
            return (
              <Disclosure key={kind} open={kind === "input" ? true : undefined} className={styles.audioDeviceSection}>
                <DisclosureTrigger>
                  {kind === "input"
                    ? "Mikrofon"
                    : "Erweiterte Audioauswahl für Sprachchat und Audiotest"}
                </DisclosureTrigger>
                {kind === "output" && <p>Mit „Systemstandard“ folgen Sprachchat und Audiotest der oben gewählten Tonausgabe. Eine abweichende Auswahl gilt nur für diese Funktionen.</p>}
                {kind === "output" && !state.outputSelectionAvailable ? (
                  <p>
                    Die Lautsprecherauswahl wird auf diesem Gerät über die
                    Systemeinstellungen vorgenommen.
                  </p>
                ) : null}
                <div className={styles.audioOutputList}>
                  {[{ deviceId: "", label: "Systemstandard" }, ...list].map(
                    (d) => (
                      <div
                        className={styles.audioOutputDevice}
                        key={d.deviceId}
                      >
                        <span className={styles.audioOutputDeviceIcon}>
                          <AppIcon
                            icon={
                              kind === "input" ? IconMicrophone : IconVolume
                            }
                          />
                        </span>
                        <div className={styles.audioOutputDeviceCopy}>
                          <strong>{d.label}</strong>
                        </div>
                        {selected === d.deviceId ? (
                          <span className={styles.audioOutputActive}>
                            Ausgewählt
                          </span>
                        ) : (
                          <Button
                            kind="secondary"
                            type="button"
                            disabled={
                              !online ||
                              pending ||
                              !state.available ||
                              (kind === "output" &&
                                !state.outputSelectionAvailable)
                            }
                            aria-label={`${d.label} als ${
                              kind === "input" ? "Mikrofon" : "Lautsprecher"
                            } verwenden`}
                            onClick={() => void command(kind, d.deviceId)}
                          >
                            Verwenden
                          </Button>
                        )}
                      </div>
                    ),
                  )}
                </div>
                {selected && !list.some((d) => d.deviceId === selected) ? (
                  <p>Das ausgewählte Gerät ist momentan nicht verfügbar.</p>
                ) : null}
              </Disclosure>
            );
          })}
        </>
      )}
      {error ? (
        <Callout kind="error">
          {error}
        </Callout>
      ) : null}
      {message ? (
        <Callout kind="success">
          {message}
        </Callout>
      ) : null}
    </Panel>
  );
}
