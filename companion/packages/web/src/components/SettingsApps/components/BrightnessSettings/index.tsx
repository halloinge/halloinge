import DeviceAvailability from "components/SettingsApps/DeviceAvailability";
import AppSettingsPanel from "components/SettingsApps/AppSettingsPanel";
import React, { useEffect, useState } from "react";
import { AppIcon } from "ui/AppIcon";
import { IconSunHigh } from "@tabler/icons-react";
import { Actions, Button, Callout, ConnectionStatus, Panel, Slider } from "ui";
import { useSelector } from "react-redux";
import { sendDeviceCommand } from "components/CompanionSync/deviceCommands";
import { devicesApi } from "ducks/devices";
import type { LiveDeviceState } from "ducks/deviceLive";
import styles from "../../styles.module.scss";

type BrightnessSettingsProps = {
  patient: any;
  embedded?: boolean;
};

type RemoteBrightness = {
  available: boolean | null;
  percent: number | null;
  controller: string | null;
};

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function remoteBrightness(
  state: Record<string, unknown> | null | undefined,
): RemoteBrightness {
  const brightness = record(state?.brightness);
  const rawPercent = brightness?.percent;
  return {
    available:
      typeof brightness?.available === "boolean" ? brightness.available : null,
    percent:
      typeof rawPercent === "number" &&
      Number.isFinite(rawPercent) &&
      rawPercent >= 0 &&
      rawPercent <= 100
        ? Math.round(rawPercent)
        : null,
    controller:
      typeof brightness?.controller === "string" ? brightness.controller : null,
  };
}

function timeLabel(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleTimeString("de-DE", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

const controllerLabels: Record<string, string> = {
  "electron-linux-backlight": "Nativer Linux-Bildschirmregler",
  "electron-windows-wmi": "Nativer Windows-Bildschirmregler",
  "electron-macos-brightness": "Nativer macOS-Bildschirmregler",
  "windows-helper": "Lokaler Windows-Geräte-Helper",
};

export default function BrightnessSettings({
  patient,
  embedded = false,
}: BrightnessSettingsProps) {
  const deviceQuery = devicesApi.useSearchDevicesQuery({ patient: patient.id });
  const patientDevices = deviceQuery.currentData || [];
  const device = patientDevices.find(
    (candidate: any) => candidate?.kind === "avatarmediki",
  );
  const deviceId = device?.id as string | undefined;
  const liveDevice = useSelector((state: any) =>
    deviceId
      ? (state.deviceLive?.[deviceId] as LiveDeviceState | undefined)
      : undefined,
  );
  const brightness = remoteBrightness(liveDevice?.state);
  const [draftPercent, setDraftPercent] = useState(brightness.percent ?? 70);
  const [pending, setPending] = useState(false);
  const [commandMessage, setCommandMessage] = useState("");
  const [commandError, setCommandError] = useState("");

  useEffect(() => {
    if (brightness.percent !== null) setDraftPercent(brightness.percent);
  }, [brightness.percent]);

  const applyBrightness = async () => {
    if (!deviceId) return;
    setPending(true);
    setCommandMessage("");
    setCommandError("");
    try {
      await sendDeviceCommand({
        deviceId,
        type: "brightness.set",
        payload: { percent: draftPercent },
      });
      setCommandMessage(
        `Die Bildschirmhelligkeit wurde auf ${draftPercent} % gesetzt.`,
      );
    } catch (error) {
      setCommandError(
        error instanceof Error
          ? error.message
          : "Die Bildschirmhelligkeit konnte nicht geändert werden.",
      );
    } finally {
      setPending(false);
    }
  };

  const controlsDisabled =
    !liveDevice?.online || brightness.available !== true || pending;

  return (
    <AppSettingsPanel title="Bildschirmhelligkeit" embedded={embedded}>
      {!deviceId ? (
        <DeviceAvailability query={deviceQuery} />
      ) : (
        <>
          <ConnectionStatus name={device?.meta?.name || "Hallo Inge"} online={liveDevice?.online} updated={liveDevice?.changedAt ? timeLabel(liveDevice.changedAt) : undefined} />

          <Panel as="article" className={styles.brightnessRemoteCard}>
            <header>
              <div>
                <span>Gerätebildschirm</span>
                <h3>
                  {brightness.percent === null
                    ? "Status wird ermittelt"
                    : `${draftPercent} % Helligkeit`}
                </h3>
              </div>
              <AppIcon icon={IconSunHigh} />
            </header>

            {brightness.available === false ? (
              <p className={styles.brightnessUnavailable}>
                Das Gerät meldet keinen nativ steuerbaren Bildschirm. Bei
                externen Windows-Monitoren muss Helligkeit gegebenenfalls über
                DDC/CI oder die Herstellersoftware gesteuert werden.
              </p>
            ) : (
              <>
                <Slider
                  labelText="Helligkeit"
                  hideTextInput
                  fullWidth
                  id="remote-device-brightness"
                  min={0}
                  max={100}
                  minLabel="%"
                  maxLabel="%"
                  step={1}
                  value={draftPercent}
                  disabled={controlsDisabled}
                  onChange={(event) => {
                    setDraftPercent(Number(event.currentTarget.value));
                    setCommandMessage("");
                    setCommandError("");
                  }}
                />
                <Actions className={styles.volumeActions}>
                  <Button
                    type="button"
                    disabled={controlsDisabled}
                    onClick={() => void applyBrightness()}
                  >
                    {pending ? "Wird gesetzt…" : "Helligkeit übernehmen"}
                  </Button>
                </Actions>
              </>
            )}

            <p className={styles.brightnessController}>
              {brightness.controller
                ? controllerLabels[brightness.controller] ||
                  "Nativer Bildschirmregler"
                : "Warte auf den Gerätestatus…"}
            </p>
          </Panel>

          {commandError ? (
            <Callout kind="error">{commandError}</Callout>
          ) : null}
          {commandMessage ? (
            <Callout kind="success">{commandMessage}</Callout>
          ) : null}
        </>
      )}
    </AppSettingsPanel>
  );
}
