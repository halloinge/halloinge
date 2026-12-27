import DeviceAvailability from "components/SettingsApps/DeviceAvailability";
import { Link, useLocation, useParams } from "react-router-dom";
import AppSettingsPanel from "components/SettingsApps/AppSettingsPanel";
import React, { useEffect, useState } from "react";
import { AppIcon } from "ui/AppIcon";
import { IconMusic, IconVolume } from "@tabler/icons-react";
import { Actions, Button, Callout, ConnectionStatus, Empty, Panel, Slider, Tag } from "ui";
import { useSelector } from "react-redux";
import { sendDeviceCommand } from "components/CompanionSync/deviceCommands";
import { devicesApi } from "ducks/devices";
import type { LiveDeviceState } from "ducks/deviceLive";
import styles from "../../styles.module.scss";

type PlaybackSettingsProps = {
  patient: any;
  embedded?: boolean;
  volumeOnly?: boolean;
};

type RemoteMediaState = {
  sourceLabel: string;
  title: string;
  subtitle: string | null;
  playback: "playing" | "paused" | "loading";
  artworkUrl: string | null;
};

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function remoteVolume(state: Record<string, unknown> | null | undefined) {
  const volume = record(state?.volume);
  const rawPercent = volume?.percent;
  const percent =
    typeof rawPercent === "number" && Number.isFinite(rawPercent)
      ? Math.min(100, Math.max(0, Math.round(rawPercent)))
      : null;
  return {
    percent,
    muted: volume?.muted === true,
  };
}

function remoteMedia(
  state: Record<string, unknown> | null | undefined,
): RemoteMediaState | null {
  const media = record(state?.media);
  if (!media || typeof media.title !== "string" || !media.title.trim()) {
    return null;
  }
  const playback =
    media.playback === "paused" || media.playback === "loading"
      ? media.playback
      : "playing";
  return {
    sourceLabel:
      typeof media.sourceLabel === "string" && media.sourceLabel.trim()
        ? media.sourceLabel.trim()
        : "Wiedergabe",
    title: media.title.trim(),
    subtitle:
      typeof media.subtitle === "string" && media.subtitle.trim()
        ? media.subtitle.trim()
        : null,
    playback,
    artworkUrl:
      typeof media.artworkUrl === "string" &&
      /^https?:\/\//i.test(media.artworkUrl)
        ? media.artworkUrl
        : null,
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

const playbackLabels: Record<RemoteMediaState["playback"], string> = {
  playing: "Wird abgespielt",
  paused: "Pausiert",
  loading: "Wird geladen",
};

export default function PlaybackSettings({ patient, embedded = false, volumeOnly = false }: PlaybackSettingsProps) {
  const { organization } = useParams<{ organization: string }>();
  const location = useLocation();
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
  const volume = remoteVolume(liveDevice?.state);
  const media = remoteMedia(liveDevice?.state);
  const [draftVolume, setDraftVolume] = useState(volume.percent ?? 60);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [commandMessage, setCommandMessage] = useState("");
  const [commandError, setCommandError] = useState("");

  useEffect(() => {
    if (volume.percent !== null) setDraftVolume(volume.percent);
  }, [volume.percent]);

  const sendVolume = async () => {
    if (!deviceId) return;
    setPendingAction("volume");
    setCommandMessage("");
    setCommandError("");
    try {
      await sendDeviceCommand({
        deviceId,
        type: "volume.set",
        payload: { percent: draftVolume },
      });
      setCommandMessage(`Die Lautstärke wurde auf ${draftVolume} % gesetzt.`);
    } catch (error) {
      setCommandError(
        error instanceof Error
          ? error.message
          : "Die Lautstärke konnte nicht geändert werden.",
      );
    } finally {
      setPendingAction(null);
    }
  };

  const toggleMute = async () => {
    if (!deviceId) return;
    const nextMuted = !volume.muted;
    setPendingAction("mute");
    setCommandMessage("");
    setCommandError("");
    try {
      await sendDeviceCommand({
        deviceId,
        type: "volume.mute",
        payload: { muted: nextMuted },
      });
      setCommandMessage(
        nextMuted
          ? "Das Gerät wurde stummgeschaltet."
          : "Der Ton wurde wieder eingeschaltet.",
      );
    } catch (error) {
      setCommandError(
        error instanceof Error
          ? error.message
          : "Die Stummschaltung konnte nicht geändert werden.",
      );
    } finally {
      setPendingAction(null);
    }
  };

  const controlsDisabled = !liveDevice?.online || pendingAction !== null;

  return (
    <AppSettingsPanel title={volumeOnly ? "Lautstärke" : "Wiedergabe"} embedded={embedded}>
      {!deviceId ? (
        <DeviceAvailability query={deviceQuery} />
      ) : (
        <>
          {!embedded && <ConnectionStatus name={device?.meta?.name || "Hallo Inge"} online={liveDevice?.online} updated={liveDevice?.changedAt ? timeLabel(liveDevice.changedAt) : undefined} />}

          {!volumeOnly && <p><Link to={{ pathname: `/${organization}/apps/audio`, search: location.search }}>Lautsprecher und Mikrofon einrichten</Link></p>}
          <div className={volumeOnly ? undefined : styles.playbackGrid}>
            {!volumeOnly && <Panel as="article" className={styles.nowPlayingCard}>
              <header>
                <div>
                  <span>Aktuell läuft</span>
                  <h3>{media ? media.sourceLabel : "Keine Wiedergabe"}</h3>
                </div>
                {media ? (
                  <Tag type="success">
                    {playbackLabels[media.playback]}
                  </Tag>
                ) : null}
              </header>
              {media ? (
                <div className={styles.nowPlayingMedia}>
                  {media.artworkUrl ? (
                    <img src={media.artworkUrl} alt="" />
                  ) : (
                    <span className={styles.nowPlayingArtwork}>
                      <AppIcon icon={IconMusic} />
                    </span>
                  )}
                  <div>
                    <strong>{media.title}</strong>
                    {media.subtitle ? <span>{media.subtitle}</span> : null}
                  </div>
                </div>
              ) : (
                <Empty compact>
                  Auf dem Gerät wird derzeit nichts abgespielt.
                </Empty>
              )}
            </Panel>}

            <Panel as="article" className={styles.volumeCard}>
              <header>
                <div>
                  <span>Gerätelautstärke</span>
                  <h3>{volume.muted ? "Stumm" : `${draftVolume} %`}</h3>
                </div>
                <AppIcon icon={IconVolume} />
              </header>
              <Slider
                labelText="Lautstärke"
                hideTextInput
                fullWidth
                id="remote-device-volume"
                min={0}
                max={100}
                minLabel="%"
                maxLabel="%"
                step={1}
                value={draftVolume}
                disabled={controlsDisabled || volume.percent === null}
                onChange={(event) => {
                  setDraftVolume(Number(event.currentTarget.value));
                  setCommandMessage("");
                  setCommandError("");
                }}
              />
              <Actions className={styles.volumeActions}>
                <Button
                  type="button"
                  disabled={controlsDisabled || volume.percent === null}
                  onClick={() => void sendVolume()}
                >
                  {pendingAction === "volume"
                    ? "Wird gesetzt…"
                    : "Lautstärke übernehmen"}
                </Button>
                <Button
                  kind="secondary"
                  type="button"
                  disabled={controlsDisabled || volume.percent === null}
                  onClick={() => void toggleMute()}
                >
                  {pendingAction === "mute"
                    ? "Wird geändert…"
                    : volume.muted
                      ? "Ton einschalten"
                      : "Stummschalten"}
                </Button>
              </Actions>
            </Panel>
          </div>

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
