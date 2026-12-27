import React, { useEffect, useRef, useState } from "react";
import { Callout, Actions, Button, TextInput } from "ui";
import type { LiveDeviceState } from "ducks/deviceLive";
import { devicesApi } from "ducks/devices";
import ScanButton from "components/Scanner/ScanButton";
import { parseDevicePairingCode } from "./pairingCode";
import styles from "./settingsDevicesDetail.module.scss";

const OFFLINE_THRESHOLD_MS = 10 * 60_000;

export default function DeviceReconnectCallout({
  deviceId,
  liveState,
  lastSeenAt,
}: {
  deviceId: string;
  liveState?: LiveDeviceState;
  lastSeenAt?: string | null;
}) {
  const [now, setNow] = useState(Date.now);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [claimed, setClaimed] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [error, setError] = useState("");
  const busy = useRef(false);
  const mounted = useRef(false);
  const [reconnectPairing] = devicesApi.useReconnectDevicePairingMutation();

  useEffect(() => {
    mounted.current = true;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => {
      mounted.current = false;
      window.clearInterval(timer);
    };
  }, []);

  const age = now - Date.parse(lastSeenAt || "");
  if (claimed)
    return (
      <Callout
        kind="success"
        title={liveState?.online ? "Gerät wieder verbunden" : "Kopplung bestätigt"}
        subtitle={
          liveState?.online
            ? "Die Verbindung wurde wiederhergestellt."
            : "Das Gerät kann sich jetzt wieder verbinden. Patientenzuordnung und Einstellungen bleiben erhalten."
        }
      />
    );
  if (liveState?.online || !Number.isFinite(age) || age <= OFFLINE_THRESHOLD_MS) return null;

  const claim = async (rawCode: unknown) => {
    if (busy.current || !mounted.current) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      const pairing = parseDevicePairingCode(rawCode);
      await reconnectPairing({ deviceId, ...pairing }).unwrap();
      if (mounted.current) {
        setClaimed(true);
        setManualCode("");
      }
    } catch (failure: any) {
      if (mounted.current)
        setError(
          failure?.data?.message ||
            failure?.message ||
            "Das Gerät konnte nicht erneut gekoppelt werden.",
        );
    } finally {
      busy.current = false;
      if (mounted.current) setPending(false);
    }
  };

  return (
    <>
      <Callout
        kind={error ? "error" : "warning"}
        title="Gerät offline"
        subtitle={
          error ||
          (pending
            ? "Gerät wird neu gekoppelt …"
            : open
              ? "Scanne den QR-Code, der auf dem Gerät angezeigt wird. Die bisherige Kopplung bleibt bis zum erfolgreichen Neuverbinden erhalten."
              : "Das Gerät ist seit mehr als zehn Minuten offline. Falls es seine Kopplung verloren hat, kannst du es erneut per QR-Code verbinden.")
        }
        actions={
          !open && (
            <Button type="button" onClick={() => setOpen(true)}>
              Neu verbinden
            </Button>
          )
        }
      />
      {open && (
        <div className={styles.reconnectControls}>
          <ScanButton
            autoSubmit
            type="button"
            buttonText="QR-Code scannen"
            description="QR-Code auf dem Gerät scannen, um diesen Geräteeintrag erneut zu verbinden."
            scanType="qr_code"
            setValue={claim}
            disabled={pending}
          />
          <TextInput
            autoComplete="off"
            labelText="Verbindungscode alternativ eingeben"
            value={manualCode}
            onChange={(event) => setManualCode(event.target.value)}
            disabled={pending}
          />
          <Actions>
            <Button
              type="button"
              disabled={pending || !manualCode.trim()}
              onClick={() => claim(manualCode)}
            >
              Verbinden
            </Button>
            <Button
              type="button"
              kind="tertiary"
              disabled={pending}
              onClick={() => {
                setOpen(false);
                setManualCode("");
                setError("");
              }}
            >
              Abbrechen
            </Button>
          </Actions>
        </div>
      )}
    </>
  );
}
