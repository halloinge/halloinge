import DeviceAvailability from "components/SettingsApps/DeviceAvailability";
import AppSettingsPanel from "components/SettingsApps/AppSettingsPanel";

import React, { useState } from "react";
import { AppIcon } from "ui/AppIcon";
import { IconCamera } from "@tabler/icons-react";
import { Button, Callout, ConnectionStatus, Hint, Panel } from "ui";
import { useSelector } from "react-redux";
import { sendDeviceCommand } from "components/CompanionSync/deviceCommands";
import { devicesApi } from "ducks/devices";
import type { LiveDeviceState } from "ducks/deviceLive";
import styles from "../../styles.module.scss";

type RemoteCamera = {
  available: boolean;
  selectedDeviceId: string | null;
  devices: { deviceId: string; label: string }[];
  message: string | null;
};

function cameraState(value: unknown): RemoteCamera | null {
  if (!value || typeof value !== "object") return null;
  const camera = value as Record<string, unknown>;
  return {
    available: camera.available === true,
    selectedDeviceId:
      typeof camera.selectedDeviceId === "string"
        ? camera.selectedDeviceId
        : null,
    message: typeof camera.message === "string" ? camera.message : null,
    devices: Array.isArray(camera.devices)
      ? camera.devices
          .filter(
            (device) =>
              device &&
              typeof device.deviceId === "string" &&
              device.deviceId &&
              typeof device.label === "string",
          )
          .slice(0, 32)
      : [],
  };
}

export default function CameraSettings({ patient, embedded = false }: { patient: any; embedded?: boolean }) {
  const deviceQuery = devicesApi.useSearchDevicesQuery({ patient: patient.id });
  const devices = deviceQuery.currentData || [];
  const device = devices.find(
    (candidate: any) => candidate?.kind === "avatarmediki",
  );
  const deviceId = device?.id as string | undefined;
  const liveDevice = useSelector((state: any) =>
    deviceId
      ? (state.deviceLive?.[deviceId] as LiveDeviceState | undefined)
      : undefined,
  );
  const camera = cameraState(liveDevice?.state?.camera);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const disabled = !liveDevice?.online || pending;

  const command = async (
    type: "camera.list" | "camera.select",
    selectedDeviceId?: string | null,
  ) => {
    if (!deviceId) return;
    setPending(true);
    setMessage("");
    setError("");
    try {
      await sendDeviceCommand({
        deviceId,
        type,
        ...(type === "camera.select"
          ? { payload: { deviceId: selectedDeviceId } }
          : {}),
      });
      setMessage(
        type === "camera.select"
          ? "Die Kameraauswahl wurde gespeichert und gilt beim nächsten Kamerastart."
          : "Die Kameraliste wurde aktualisiert.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Die Kameraeinstellung konnte nicht übernommen werden.",
      );
    } finally {
      setPending(false);
    }
  };

  // The brightness section already explains a missing device on the combined page.
  if (embedded && !deviceId) return null;

  return (
    <AppSettingsPanel title="Kamera" embedded={embedded}>
      {!deviceId ? (
        <DeviceAvailability query={deviceQuery} />
      ) : (
        <>
          {!embedded && <ConnectionStatus name={device?.meta?.name || "Hallo Inge"} online={liveDevice?.online} />}
          <Panel as="article" className={styles.audioOutputCard}>
            <header>
              <div>
                <h3>Kameraeinstellungen</h3>
                <p>
                  Wähle die Kamera am Gerät aus. Die Auswahl gilt für den
                  nächsten Kamerastart in der Device-App; laufende Aufnahmen und
                  Anrufe bleiben ungestört.
                </p>
              </div>
              <Button
                type="button"
                disabled={disabled || !camera}
                onClick={() => void command("camera.list")}
              >
                {pending ? "Wird übertragen…" : "Kameraliste aktualisieren"}
              </Button>
            </header>
            {!camera ? (
              <Hint>
                Die Device-App hat noch keine Kameraliste gemeldet. Sie muss
                verbunden sein und die Kameraeinstellungen unterstützen.
              </Hint>
            ) : (
              <>
                {camera.message && (
                  <Hint>{camera.message}</Hint>
                )}
                <div className={styles.audioOutputList}>
                  {[
                    { deviceId: "", label: "Automatische Kameraauswahl" },
                    ...camera.devices,
                  ].map((input) => {
                    const selected =
                      (camera.selectedDeviceId || "") === input.deviceId;
                    return (
                      <div
                        key={input.deviceId}
                        className={styles.audioOutputDevice}
                      >
                        <span className={styles.audioOutputDeviceIcon}>
                          <AppIcon icon={IconCamera} />
                        </span>
                        <div className={styles.audioOutputDeviceCopy}>
                          <strong>{input.label}</strong>
                          {!input.deviceId && (
                            <span>Standardkamera des Geräts verwenden</span>
                          )}
                        </div>
                        {selected ? (
                          <span className={styles.audioOutputActive}>
                            Ausgewählt
                          </span>
                        ) : (
                          <Button
                            kind="secondary"
                            type="button"
                            disabled={disabled || !camera.available}
                            aria-label={`${input.label} verwenden`}
                            onClick={() =>
                              void command(
                                "camera.select",
                                input.deviceId || null,
                              )
                            }
                          >
                            Verwenden
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </Panel>
          {error && (
            <Callout kind="error">
              {error}
            </Callout>
          )}
          {message && (
            <Callout kind="success">
              {message}
            </Callout>
          )}
        </>
      )}
    </AppSettingsPanel>
  );
}
