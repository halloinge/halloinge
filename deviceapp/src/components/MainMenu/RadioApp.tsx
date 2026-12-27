import { useCallback, useEffect, useState } from "react";
import { IconRadio } from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import {
  ChoiceNavigation,
  ChoicePanel,
  ContentNavigation,
  MediaTransportControls,
  VolumeControl,
  ReturnButton,
  ScreenState,
  SelectableCard,
  SelectableGrid,
  SplitDetailLayout,
  StatusIndicator,
  type StatusIndicatorKind,
} from "@/components/DeviceUI";
import {
  type RadioControlResult,
  type RegisteredAppActionResult,
  useDeviceControl,
  useRegisterActiveAppControls,
} from "../DeviceControl";
import VolumeFeedbackOverlay from "../VolumeFeedbackOverlay";
import { usePlayerVolume } from "../VolumeFeedbackOverlay/usePlayerVolume";
import styles from "./radioApp.module.scss";

function StationLogo({
  logoSrc,
  className,
  size,
}: {
  logoSrc: string;
  className: string;
  size: number;
}) {
  const [failed, setFailed] = useState(!logoSrc);

  useEffect(() => setFailed(!logoSrc), [logoSrc]);

  if (failed) {
    return (
      <span className={`${className} ${styles.stationLogoFallback}`} aria-hidden="true">
        <AppIcon icon={IconRadio} />
      </span>
    );
  }

  return (
    <img
      src={logoSrc}
      alt=""
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

function appActionResult(result: RadioControlResult): RegisteredAppActionResult {
  if (!result.ok) {
    return {
      ok: false,
      error: result.error,
    };
  }

  return {
    ok: true,
    message: result.message,
    state: {
      stationId: result.station?.id || null,
      stationName: result.station?.name || null,
      playbackState: result.playbackState,
    },
  };
}

type RadioAppProps = {
  view: "selection" | "player";
  onReturn: () => void;
  onOpenPlayer: () => void;
  onOpenSelection: () => void;
};

export default function RadioApp({ view, onReturn, onOpenPlayer, onOpenSelection }: RadioAppProps) {
  const {
    changeRadioStation,
    effectiveVolumePercent,
    radioState,
    radioStations,
    selectedRadioStation,
    startRadio,
    stopRadio,
  } = useDeviceControl();
  const volume = usePlayerVolume();
  const { playbackState, selectedStationId, errorMessage } = radioState;

  const [choice, setChoice] = useState<string>();
  const playingIndex = Math.max(
    0,
    radioStations.findIndex((s) => s.id === selectedStationId),
  );
  const choiceIndex = radioStations.findIndex((s) => s.id === choice);
  const index = choiceIndex < 0 ? playingIndex : choiceIndex;
  const station = radioStations[index];
  const move = (position: number) => setChoice(radioStations[position]?.id);

  const runStationChange = useCallback(
    async (direction: "next" | "previous") => {
      const result = await changeRadioStation(direction);
      if (result.ok) onOpenPlayer();
      return appActionResult(result);
    },
    [changeRadioStation, onOpenPlayer],
  );
  const showNextStation = useCallback(() => runStationChange("next"), [runStationChange]);
  const showPreviousStation = useCallback(() => runStationChange("previous"), [runStationChange]);
  const getRadioState = useCallback(
    () => ({
      stationId: selectedRadioStation?.id || null,
      stationName: selectedRadioStation?.name || null,
      playbackState,
      volumePercent: effectiveVolumePercent,
      availableStations: radioStations.map(({ id, name }) => ({ id, name })),
    }),
    [effectiveVolumePercent, playbackState, radioStations, selectedRadioStation],
  );

  useRegisterActiveAppControls({
    id: "radio",
    label: "Radio",
    back:
      view === "player"
        ? () => {
            onOpenSelection();
            return { message: "Die Senderauswahl wird angezeigt." };
          }
        : undefined,
    next:
      view === "player"
        ? showNextStation
        : () => {
            move(Math.min(index + 1, radioStations.length - 1));
            return { message: "Die Senderauswahl wird angezeigt." };
          },
    previous:
      view === "player"
        ? showPreviousStation
        : () => {
            move(Math.max(index - 1, 0));
            return { message: "Die Senderauswahl wird angezeigt." };
          },
    getState: getRadioState,
  });

  const isActive = playbackState === "playing" || playbackState === "loading";
  const playerViewVisible = view === "player" && Boolean(selectedRadioStation);
  const selectedStationName = selectedRadioStation?.name;
  const statusMessage = errorMessage
    ? errorMessage
    : playbackState === "loading"
      ? `${selectedStationName || "Sender"} wird gestartet.`
      : playbackState === "playing"
        ? `${selectedStationName || "Sender"} läuft.`
        : playbackState === "paused"
          ? "Radio gestoppt."
          : "Radio bereit.";
  const statusKind: StatusIndicatorKind = errorMessage
    ? "error"
    : playbackState === "loading"
      ? "loading"
      : playbackState === "playing"
        ? "success"
        : "neutral";

  const selectStation = useCallback(
    async (stationId: string) => {
      setChoice(stationId);
      const result = await startRadio(stationId);
      if (result.ok) onOpenPlayer();
    },
    [onOpenPlayer, startRadio],
  );

  const stop = () => {
    stopRadio();
    onOpenSelection();
  };

  return (
    <>
      <VolumeFeedbackOverlay {...volume.feedback} />
      <ReturnButton
        onReturn={
          playerViewVisible
            ? () => {
                setChoice(selectedStationId ?? undefined);
                onOpenSelection();
              }
            : onReturn
        }
        ariaLabel={playerViewVisible ? "Zurück zur Senderauswahl" : "Zurück zum Hauptmenü"}
      />
      <main className={styles.radioApp}>
        <StatusIndicator kind={statusKind} announce className={styles.visuallyHidden}>
          {statusMessage}
        </StatusIndicator>

        {playerViewVisible && selectedRadioStation ? (
          <section className={styles.playerView} aria-label="Radio-Wiedergabe">
            <SplitDetailLayout
              visual={
                <StationLogo
                  logoSrc={selectedRadioStation.logoSrc}
                  size={360}
                  className={styles.currentStationLogo}
                />
              }
              contentClassName={styles.playerDetails}
            >
              <div className={styles.stationCopy}>
                <p>Jetzt läuft</p>
                <h1>{selectedRadioStation.name}</h1>
                <span>{selectedRadioStation.description}</span>
              </div>

              <MediaTransportControls
                ariaLabel="Radio-Steuerung"
                className={styles.playerControls}
                busy={playbackState === "loading"}
                onStop={stop}
                stopDisabled={!isActive}
                additionalActions={
                  <VolumeControl source="Radio" className={styles.volumeButton} {...volume.controls} />
                }
              />
            </SplitDetailLayout>
          </section>
        ) : (
          <ChoicePanel
            title="Radiosender auswählen"
            hint={
              errorMessage && (
                <p className={styles.errorMessage} role="alert">
                  {errorMessage}
                </p>
              )
            }
          >
            {radioStations.length === 0 ? (
              <ScreenState
                kind="empty"
                title="Keine Radiosender freigegeben"
                description="Eine Betreuungsperson kann Sender in der Companion App auswählen."
              />
            ) : (
              <SelectableGrid ariaLabel="Radiosender">
                {radioStations.map((station, position) => {
                  const isSelected = position === index;

                  return (
                    <SelectableCard
                      key={station.id}
                      type="button"
                      onClick={() => void selectStation(station.id)}
                      onFocus={() => move(position)}
                      selected={isSelected}
                      aria-label={`${station.name} abspielen`}
                      title={station.name}
                      description={station.description}
                      media={
                        <StationLogo
                          logoSrc={station.logoSrc}
                          size={196}
                          className={styles.stationLogo}
                        />
                      }
                    />
                  );
                })}
              </SelectableGrid>
            )}
          </ChoicePanel>
        )}

        {playerViewVisible && errorMessage ? (
          <StatusIndicator kind="error" announce className={styles.playerErrorMessage}>
            {errorMessage}
          </StatusIndicator>
        ) : null}
      </main>
      {playerViewVisible ? (
        <ContentNavigation
          ariaLabel="Radiosender wechseln"
          statusTitle={selectedStationName}
          status={
            <span>
              Sender {playingIndex + 1} von {radioStations.length}
            </span>
          }
          controllerEnabled={false}
          previousDisabled={playingIndex <= 0 || playbackState === "loading"}
          nextDisabled={playingIndex >= radioStations.length - 1 || playbackState === "loading"}
          onPrevious={showPreviousStation}
          onNext={showNextStation}
        />
      ) : (
        station && (
          <ChoiceNavigation
            label="Radiosender auswählen"
            title={station.name}
            index={index}
            count={radioStations.length}
            onMove={move}
            busy={playbackState === "loading"}
            onSelect={() => void selectStation(station.id)}
          />
        )
      )}
    </>
  );
}
