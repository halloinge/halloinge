import DeviceAvailability from "components/SettingsApps/DeviceAvailability";
import PlaybackSettings from "../PlaybackSettings";
import AudioDevices from "../CameraSettings/AudioDevices";
import AppSettingsPanel from "components/SettingsApps/AppSettingsPanel";
import React, { useState } from "react";
import { Button, Callout, ConnectionStatus, Panel } from "ui";
import { useSelector } from "react-redux";
import { sendDeviceCommand } from "components/CompanionSync/deviceCommands";
import { devicesApi } from "ducks/devices";
import type { LiveDeviceState } from "ducks/deviceLive";
import { Link, useLocation, useParams } from "react-router-dom";
import styles from "../../styles.module.scss";

export default function DevicesSettings({ patient }: { patient: any }) {
  const { organization } = useParams<{ organization: string }>();
  const location = useLocation();
  const deviceQuery = devicesApi.useSearchDevicesQuery({ patient: patient.id });
  const devices = deviceQuery.currentData || [];
  const device = devices.find((d: any) => d.kind === "avatarmediki");
  const live = useSelector((state: any) =>
    device?.id ? (state.deviceLive?.[device.id] as LiveDeviceState | undefined) : undefined,
  );
  const audio = live?.state?.audioOutput as any;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const internal = async () => {
    setPending(true);
    setError("");
    try {
      await sendDeviceCommand({
        deviceId: device.id,
        type: "audio.output.select",
        payload: { target: "internal" },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Tonausgabe konnte nicht gewechselt werden.");
    } finally {
      setPending(false);
    }
  };
  return (
    <AppSettingsPanel title="Ton & Mikrofon">
      {!device ? (
        <DeviceAvailability query={deviceQuery} />
      ) : (
        <>
          <ConnectionStatus name={device.meta?.name || "Hallo Inge"} online={live?.online} />
          <Panel as="article" className={styles.audioOutputCard} aria-label="Aktuelle Tonausgabe">
            <h3>Tonausgabe</h3>
            <p>
              {audio?.activeDeviceAddress
                ? audio.devices?.find((d: any) => d.address === audio.activeDeviceAddress)?.name ||
                  "Bluetooth-Lautsprecher"
                : audio?.available
                  ? "Interne Audioausgabe"
                  : "Noch nicht gemeldet"}
            </p>
            {audio?.activeDeviceAddress && (
              <Button
                kind="secondary"
                disabled={!live?.online || pending}
                onClick={() => void internal()}
              >
                Interne Audioausgabe verwenden
              </Button>
            )}
            {error && <Callout kind="error">{error}</Callout>}
          </Panel>
          <PlaybackSettings patient={patient} embedded volumeOnly />
          <p>
            <Link to={`/${organization}/apps/bluetooth${location.search}`}>
              Bluetooth-Geräte verwalten
            </Link>
          </p>
          <AudioDevices
            key={`audio-${device.id}`}
            deviceId={device.id}
            online={Boolean(live?.online)}
            value={live?.state?.audioDevices}
          />
        </>
      )}
    </AppSettingsPanel>
  );
}
