import { WatchTogether } from "./WatchTogether";
import { useCompanionScreen } from "./useCompanionScreen";
import { PracticeAudio } from "./PracticeAudio";
import { useCallCaptions } from "./useCallCaptions";
import { callbackApi, needLabels, type Need } from "@/store/callbackApi";
import { useGetPairedDeviceIdentityQuery } from "@/store/deviceSettingsApi";
import { useDeviceText } from "@/components/DeviceAddress/context";
import {
  IconArrowsDiagonal,
  IconHandFinger,
  IconPhone,
  IconPhoneOff,
  IconRotateClockwise,
  IconUserPlus,
  IconVideo,
  IconVolume,
} from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import { useEffect, useRef, useState } from "react";
import {
  AccessibleButton,
  ChoiceNavigation,
  ChoicePanel,
  ActionGroup,
  ScreenState,
  SelectableCard,
  SelectableGrid,
  SplitDetailLayout,
  DialogSurface,
  Disclosure,
  DisclosureTrigger,
} from "@/components/DeviceUI";
import { type CallContact } from "./contacts";
import { useVideoCall } from "./context";
import {
  useDeviceControl,
  useRegisterActiveAppControls,
} from "../DeviceControl";
import styles from "./videoCall.module.scss";

function ConferenceVideo({ stream, name }: { stream: MediaStream; name: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  return (
    <figure className={styles.conferenceTile}>
      <video ref={ref} autoPlay muted playsInline />
      <figcaption>{name}</figcaption>
    </figure>
  );
}

function ContactPhoto({
  contact,
  priority = false,
}: {
  contact: CallContact;
  priority?: boolean;
}) {
  const [failedImage, setFailedImage] = useState<string>();

  if (!contact.image || failedImage === contact.image) {
    return (
      <img
        src="/call-contacts/placeholder.svg"
        alt=""
        className={styles.photoFallback}
      />
    );
  }

  return (
    <img
      src={contact.image}
      alt=""
      className={styles.contactPhoto}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : "auto"}
      onError={() => setFailedImage(contact.image)}
    />
  );
}

export function VideoCallDirectory() {
  const t = useDeviceText();
  const {
    contacts,
    contactsLoading,
    contactsError,
    refreshContacts,
    startCall,
  } = useVideoCall();

  const [choice, setChoice] = useState<string>();
  const patientId = useGetPairedDeviceIdentityQuery().currentData?.patientId || "";
  const callback = callbackApi.useGetCallbackQuery(patientId, {
    skip: !patientId, pollingInterval: 10000, refetchOnFocus: true, refetchOnReconnect: true,
  });
  const [changeCallback, changing] = callbackApi.useChangeCallbackMutation();
  const status = callback.currentData;
  const requestId = status?.requestId;
  const need = status?.need ?? "callback";
  const requestTitle = need === "callback" ? "Rückruf" : needLabels[need];
  const callbackDetail = status?.claimedBy
    ? status.claimedBy + (need === "callback" ? " ruft zurück." : " kümmert sich.")
    : status?.names.length ? "Noch nicht übernommen." : "Niemand ist mehr erreichbar.";
  const options: Need[] = !status || status.otherDevice ? [] : requestId ? [need] : [
    ...(status.enabled ? ["callback" as const] : []),
    ...(status.needsNames?.length ? ["drink", "company", "help"] as const : []),
  ];
  const requests = options.map(kind => ({
    id: kind, name: requestId ? "Bitte zurücknehmen" : needLabels[kind],
    detail: requestId ? requestTitle : (kind === "callback" ? status?.names : status?.needsNames)?.join(", "),
  }));
  const choices = [...contacts, ...requests];
  const index = Math.max(0, choices.findIndex(contact => contact.id === choice));
  const selected = choices[index];
  const sending = useRef(false);
  const changeRequest = async (kind: Need) => {
    const error = { ok: false as const, error: { message: "Bitte die Verbindung prüfen und erneut versuchen." } };
    if (!patientId || !options.includes(kind) || sending.current || callback.isError) return error;
    setChoice(kind);
    sending.current = true;
    try {
      await changeCallback(requestId ? { action: "cancel", requestId, patientId } : { action: "request", need: kind, patientId }).unwrap();
      await callback.refetch();
      return { message: requestId ? "Die Bitte wurde zurückgenommen." : "Die Bitte wurde verschickt." };
    } catch {
      return error;
    } finally { sending.current = false; }
  };
  const selectedRequest = options.find(id => id === selected?.id);
  useRegisterActiveAppControls({
    id: "call_directory",
    label: "Anrufen",
    actions: options.map(kind => ({
      id: requestId ? "cancel_callback" : "request_" + kind,
      description: requestId ? "Nimmt die bestehende Bitte zurück." : "Sendet eine Bitte an vertraute Kontakte. " + needLabels[kind],
      execute: () => changeRequest(kind),
    })),
    getState: () => ({
      status: contactsLoading ? "loading" : "ready",
      contacts: contacts.map(({ name }) => name),
      contactCount: contacts.length,
      callback: requestId ? callbackDetail : null,
    }),
  });

  return (
    <>
    <main className={styles.directory}>
      <ChoicePanel title={requests.length ? "Anrufen oder um etwas bitten" : t("Wen möchtest du anrufen?")}
        hint={requestId && <span role="status">{callbackDetail}</span>}>
      {choices.length > 0 ? (
        <SelectableGrid ariaLabel="Kontakte" className={styles.contactGrid}>
          {contacts.map((contact, position) => (
            <SelectableCard
              type="button"
              key={contact.id}
              className={styles.contactCard}
              selected={selected?.id === contact.id}
              onFocus={() => setChoice(contact.id)}
              onClick={() => { setChoice(contact.id); void startCall(contact.id); }}
              aria-label={`${contact.name} ${contact.kind === "phone" ? "per Telefon" : "per Video"} anrufen`}
              title={<span className={styles.contactName}>{contact.name}</span>}
              meta={contact.kind === "phone" ? "Telefonanruf" : "Videoanruf"}
              media={
                <span className={styles.contactPhotoFrame}>
                  <ContactPhoto contact={contact} priority={position < 2} />
                </span>
              }
            />
          ))}
          {requests.map(item => (
            <SelectableCard
              key={item.id}
              type="button"
              selected={selected?.id === item.id}
              busy={changing.isLoading && choice === item.id}
              disabled={changing.isLoading || callback.isError}
              onFocus={() => setChoice(item.id)}
              onClick={() => void changeRequest(item.id)}
              title={item.name}
              description={<span role="status">{changing.isError || callback.isError
                ? "Bitte Verbindung prüfen. Erneut versuchen." : item.detail}</span>}
              meta="Kein Notruf"
              media={<AppIcon icon={item.id === "callback" ? IconPhone : IconHandFinger} />}
            />
          ))}
        </SelectableGrid>
      ) : contactsError ? (
        <ScreenState
          kind="error"
          title="Kontakte konnten nicht geladen werden"
          description={contactsError}
          action={
            <AccessibleButton
              type="button"
              intent="primary"
              onClick={() => void refreshContacts()}
              busy={contactsLoading}
              busyLabel="Wird geladen …"
              icon={<AppIcon icon={IconRotateClockwise} />}
              iconReverse
            >
              Erneut laden
            </AccessibleButton>
          }
        />
      ) : contactsLoading ? (
        <ScreenState kind="loading" title="Kontakte werden geladen …" />
      ) : (
        <ScreenState
          kind="empty"
          title="Noch keine Kontakte eingerichtet"
          description="Eine Betreuungsperson kann Kontakte in der Companion App auswählen."
        />
      )}
      </ChoicePanel>
    </main>
    {selected && (
      <ChoiceNavigation label="Kontakt auswählen" title={selected.name}
        index={index} count={choices.length} onMove={i => setChoice(choices[i].id)}
        busy={!!selectedRequest && (changing.isLoading || callback.isError)}
        onSelect={() => selectedRequest ? void changeRequest(selectedRequest) : void startCall(selected.id)} />
    )}
    </>
  );
}

export function VideoCallOverlay({
  audioSuppressed = false,
}: {
  audioSuppressed?: boolean;
} = {}) {
  const t = useDeviceText();
  const { activeAppControls, playbackVolumePercent: effectiveVolumePercent } = useDeviceControl();
  const {
    callState,
    contacts,
    localStream,
    remoteStream,
    remoteStreams,
    captionChannel,
    participants,
    startCall,
    inviteParticipant,
    acceptCall,
    declineCall,
    hangUp,
    dismissCall,
    isCallMinimized,
    restoreCall,
    isScreenSharing,
    startScreenShare, stopScreenShare, shareRequested, dismissShareRequest, sharedPoint, dismissPoint,
    canReceiveRemoteControl,
    isRemoteControlEnabled,
    setRemoteControlEnabled,
    setPhoneAudioSuppressed,
  } = useVideoCall();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const acceptButtonRef = useRef<HTMLButtonElement>(null);
  const hangupButtonRef = useRef<HTMLButtonElement>(null);
  const dismissButtonRef = useRef<HTMLButtonElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const ringtoneRef = useRef<HTMLAudioElement | null>(null);
  const ringtoneVolumeRef = useRef(effectiveVolumePercent / 100);
  const [ringtoneBlocked, setRingtoneBlocked] = useState(false);
  ringtoneVolumeRef.current = effectiveVolumePercent / 100;
  const directChannel = callState.phase === "active" && participants.length <= 1 &&
    !callState.callId?.startsWith("treff-") ? captionChannel : null;
  const companionScreen = useCompanionScreen(directChannel);
  const captions = useCallCaptions(
    callState.phase === "active" ? callState.callId : null, captionChannel, remoteStream,
  );
  const callOverlayVisible =
    callState.phase !== "idle" &&
    Boolean(callState.contact) &&
    (callState.phase !== "active" || !isCallMinimized);

  useRegisterActiveAppControls(
    {
      id: "video_call",
      label:
        callState.phase === "incoming"
          ? callState.contact?.kind === "phone"
            ? "Eingehender Telefonanruf"
            : "Eingehender Videoanruf"
          : callState.contact?.kind === "phone"
            ? "Telefonanruf"
            : "Videoanruf",
      priority: 100,
      actions:
        callState.phase === "incoming"
          ? [
              {
                id: "accept",
                description: "Nimmt den aktuell eingehenden Anruf an.",
                endAssistantSession: true,
                execute: async () => {
                  await acceptCall();
                  return {
                    message: `Der Anruf von ${callState.contact?.name || "dem Kontakt"} wird angenommen.`,
                  };
                },
              },
            ]
          : captions.ready ? [
              { id: "captions_toggle", description: "Schaltet lokale Untertitel um.", execute: () => {
                captions.toggle();
                return { message: "Die Untertitel-Einstellung wird auf dem Bildschirm angezeigt." };
              } },
              ...(captions.enabled ? [
                { id: "captions_size", description: "Wechselt die Schriftgröße der Untertitel.", execute: () => {
                  captions.toggleLarge();
                  return { message: "Schriftgröße geändert." };
                } },
                { id: "captions_contrast", description: "Wechselt den Kontrast der Untertitel.", execute: () => {
                  captions.toggleContrast();
                  return { message: "Kontrast geändert." };
                } },
              ] : []),
            ] : [],
      getState: () => ({
        phase: callState.phase,
        captionsEnabled: captions.enabled,
        contactName: callState.contact?.name || null,
        screenSharing: isScreenSharing,
        remoteControlAvailable: canReceiveRemoteControl,
        remoteControlEnabled: isRemoteControlEnabled,
      }),
    },
    callOverlayVisible,
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!callState.callId || isCallMinimized) {
      if (dialog?.open) dialog.close();
      return;
    }
    if (dialog && !dialog.open) dialog.showModal();

    return () => {
      if (dialog?.open) dialog.close();
    };
  }, [callState.callId, isCallMinimized]);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, callState.phase, isCallMinimized]);

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream;
      remoteVideoRef.current.volume = effectiveVolumePercent / 100;
      remoteVideoRef.current.muted = audioSuppressed;
    }
  }, [
    remoteStream,
    callState.phase,
    effectiveVolumePercent,
    audioSuppressed,
    isCallMinimized,
  ]);

  useEffect(() => {
    setPhoneAudioSuppressed(audioSuppressed);
    return () => setPhoneAudioSuppressed(false);
  }, [audioSuppressed, setPhoneAudioSuppressed]);

  useEffect(() => {
    if (isCallMinimized) return;
    if (callState.phase === "incoming") {
      acceptButtonRef.current?.focus();
    } else if (
      callState.phase === "ended" ||
      callState.phase === "error"
    ) {
      dismissButtonRef.current?.focus();
    } else if (callState.phase !== "idle") {
      hangupButtonRef.current?.focus();
    }
  }, [callState.phase, isCallMinimized]);

  useEffect(() => {
    if (callState.phase !== "incoming" || audioSuppressed) {
      setRingtoneBlocked(false);
      return;
    }

    const ringtone = new Audio("/notification.mp3");
    let disposed = false;
    ringtone.loop = true;
    ringtone.preload = "auto";
    ringtone.volume = ringtoneVolumeRef.current;
    ringtoneRef.current = ringtone;
    void ringtone.play().then(
      () => {
        if (!disposed) setRingtoneBlocked(false);
      },
      () => {
        // Browsers can block audio for calls that were not initiated by a tap.
        // Keep the call usable and offer an explicit user-gesture fallback.
        if (!disposed) setRingtoneBlocked(true);
      },
    );

    return () => {
      disposed = true;
      if (ringtoneRef.current === ringtone) ringtoneRef.current = null;
      ringtone.pause();
      ringtone.currentTime = 0;
      setRingtoneBlocked(false);
    };
  }, [audioSuppressed, callState.callId, callState.phase]);

  useEffect(() => {
    if (ringtoneRef.current) {
      ringtoneRef.current.volume = effectiveVolumePercent / 100;
    }
  }, [effectiveVolumePercent]);

  const enableRingtone = () => {
    const ringtone = ringtoneRef.current;
    if (!ringtone) return;
    void ringtone.play().then(
      () => setRingtoneBlocked(false),
      () => setRingtoneBlocked(true),
    );
  };

  if (callState.phase === "idle" || !callState.contact) return null;
  const group = callState.callId?.startsWith("treff-");
  const meetingVideo = group && (remoteStreams.length ? (
    <div className={styles.meetingGrid} data-count={remoteStreams.length} aria-label="Teilnehmende">
      {remoteStreams.map(({ id, name, stream }) => <ConferenceVideo key={id} name={name} stream={stream} />)}
    </div>
  ) : <div className={styles.meetingWaiting} role="status">Warten auf die anderen …</div>);

  const { contact } = callState;
  const isPhoneCall = contact.kind === "phone";
  const callLabel = isPhoneCall ? "Telefonanruf" : "Videoanruf";
  const isIncoming = callState.phase === "incoming";
  const isActive = callState.phase === "active";
  const isFinished =
    callState.phase === "ended" || callState.phase === "error";
  const availableParticipants = contacts.filter(
    (candidate) =>
      candidate.kind === "memo" &&
      !participants.some(({ id }) => id === candidate.id),
  );
  const statusText =
    callState.phase === "outgoing"
      ? `${contact.name} wird angerufen …`
      : callState.phase === "connecting"
        ? "Verbindung wird aufgebaut …"
        : callState.isMock && isActive
          ? `Testanruf mit ${contact.name}`
          : `Verbunden mit ${contact.name}`;
  const handleDialogCancel = (event: React.SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    if (isIncoming) {
      declineCall();
    } else if (isFinished) {
      dismissCall();
    } else {
      hangUp();
    }
  };

  const marker = isScreenSharing && sharedPoint && !isRemoteControlEnabled ? (
    <div className={styles.sharedPoint} style={{
      left: `clamp(1.5rem, ${sharedPoint.x * 100}%, 100% - 1.5rem)`,
      top: `clamp(1.5rem, ${sharedPoint.y * 100}%, 100% - 1.5rem)`,
    }}>
      <AccessibleButton kind="hidden" aria-label="Markierung ausblenden" onClick={dismissPoint}>
        <span className={styles.sharedRing} />
      </AccessibleButton>
    </div>
  ) : null;

  if (isActive && isCallMinimized) {
    return (
      <>{marker}<aside
        className={`${styles.minimizedCall} ${
          activeAppControls?.id === "sudoku" ? styles.minimizedCallTop : ""
        }`}
        aria-label={`Minimierter ${callLabel} mit ${contact.name}`}
      >
        {group ? meetingVideo : remoteStream ? (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className={styles.minimizedRemoteVideo}
          />
        ) : (
          <div className={styles.minimizedPhoto}>
            <ContactPhoto contact={contact} priority />
          </div>
        )}

        {localStream ? (
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className={`${styles.minimizedLocalVideo} ${
              isScreenSharing ? styles.minimizedLocalScreen : ""
            }`}
            aria-label={
              isScreenSharing ? "Geteilter Bildschirm" : "Eigenes Kamerabild"
            }
          />
        ) : null}

        {isScreenSharing ? (
          <AccessibleButton
            type="button"
            className={styles.minimizedStopSharing}
            data-remote-control-disabled="true"
            onClick={() => void stopScreenShare()}
          >
            Teilen beenden
          </AccessibleButton>
        ) : <div className={styles.minimizedHeader}>
          <span>{companionScreen ? "Bildschirm von " + contact.name : captions.peerEnabled || captions.enabled ? "Untertitel aktiv" : contact.name}</span>
          <span className={styles.minimizedLiveDot} aria-label="Verbunden" />
        </div>}
        <div className={styles.minimizedActions}>
          <AccessibleButton
            type="button"
            kind="hidden"
            className={styles.minimizedRestoreButton}
            onClick={restoreCall}
            aria-label={`${callLabel} vergrößern`}
            title="Vergrößern"
          >
            <AppIcon icon={IconArrowsDiagonal} />
            <span>Vergrößern</span>
          </AccessibleButton>
          <AccessibleButton
            type="button"
            kind="hidden"
            className={styles.minimizedHangupButton}
            onClick={hangUp}
            aria-label="Auflegen"
            title="Auflegen"
          >
            <AppIcon icon={IconPhoneOff} />
            <span>Auflegen</span>
          </AccessibleButton>
        </div>
      </aside></>
    );
  }

  if (isActive) {
    return (
      <DialogSurface
        ref={dialogRef}
        className={`${styles.callOverlay} ${styles.activeCall}`}
        aria-label={`${callLabel} mit ${contact.name}`}
        onCancel={handleDialogCancel}
      >
        {marker}
        {shareRequested && !isScreenSharing && (
          <section className={styles.sharingConsent} aria-label="Bildschirm teilen">
            <p>{contact.name} möchte auf dem Bildschirm etwas zeigen. Alle im Anruf sehen den geteilten Bildschirm.</p>
            <p>Ein Tipp auf den gelben Kreis blendet ihn aus.</p>
            <AccessibleButton onClick={dismissShareRequest}>Ablehnen</AccessibleButton>
            <AccessibleButton onClick={() => { dismissShareRequest(); void startScreenShare(); }}>Bildschirm teilen</AccessibleButton>
          </section>
        )}
        {isScreenSharing && (
          <div className={styles.stopSharing}>
            <AccessibleButton onClick={() => void stopScreenShare()}>Teilen beenden</AccessibleButton>
          </div>
        )}
        <div className={styles.remoteStage} data-call-stage="">
          {group ? meetingVideo : remoteStream ? (
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className={styles.remoteVideo}
              style={companionScreen ? { objectFit: "contain" } : undefined}
            />
          ) : (
            <div className={styles.remotePhoto}>
              <ContactPhoto contact={contact} priority />
            </div>
          )}
          {directChannel && !companionScreen && !isScreenSharing && <WatchTogether key={callState.callId} channel={directChannel} />}
          <div className={styles.activeStatus} aria-live="polite">
            <span className={styles.liveDot} />
            {participants.length > 1
              ? `${participants.length + 1} Teilnehmer`
              : companionScreen ? "Bildschirm von " + contact.name
              : isScreenSharing
              ? isRemoteControlEnabled
                ? "Bildschirm wird geteilt · Fernsteuerung aktiv"
                : canReceiveRemoteControl
                  ? "Bildschirm geteilt · Nur Zeigen erlaubt"
                  : "Bildschirm wird geteilt · Für Fernsteuerung diesen Browser-Tab teilen"
              : statusText}
          </div>
          {!group && remoteStreams.some(({ id }) => !remoteStream || id !== contact.id) ? (
            <div className={styles.conferenceStrip} aria-label="Weitere Gesprächsteilnehmer">
              {remoteStreams
                .filter(({ id }) => !remoteStream || id !== contact.id)
                .map(({ id, name, stream }) => (
                  <ConferenceVideo key={id} name={name} stream={stream} />
                ))}
            </div>
          ) : null}
        </div>

        {localStream ? (
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className={`${styles.localVideo} ${
              isScreenSharing ? styles.localScreen : ""
            }`}
            aria-label={
              isScreenSharing ? "Geteilter Bildschirm" : "Eigenes Kamerabild"
            }
          />
        ) : null}

        {callState.isMock && localStream && <PracticeAudio stream={localStream} />}
        {captions.ready && (
          <section className={styles.captions} aria-label="Untertitel">
            {captions.peerEnabled && <span role="status">{contact.name} hat Untertitel eingeschaltet.</span>}
            {captions.notice && <span role="status">{captions.notice}</span>}
            {captions.enabled && (
              <div className={styles.captionLine} data-large={captions.large} data-contrast={captions.contrast}
                data-sentry-block="" aria-live="polite">
                {captions.text || "Untertitel aktiv · Warte auf Sprache …"}
              </div>
            )}
            <div className={styles.captionControls}>
              <AccessibleButton aria-pressed={captions.enabled} onClick={captions.toggle}>
                {captions.label}
              </AccessibleButton>
              {captions.preparation === "confirm" && (
                <AccessibleButton onClick={captions.cancel}>Abbrechen</AccessibleButton>
              )}
              {captions.enabled && <>
                <AccessibleButton aria-pressed={captions.large} onClick={captions.toggleLarge}>
                  {captions.large ? "Kleinere Schrift" : "Größere Schrift"}
                </AccessibleButton>
                <AccessibleButton aria-pressed={captions.contrast} onClick={captions.toggleContrast}>
                  {captions.contrast ? "Normaler Kontrast" : "Mehr Kontrast"}
                </AccessibleButton>
              </>}
            </div>
          </section>
        )}

        {isScreenSharing && canReceiveRemoteControl ? (
          <AccessibleButton
            type="button"
            className={`${styles.callAction} ${styles.remoteControlButton} ${
              isRemoteControlEnabled ? styles.remoteControlButtonActive : ""
            }`}
            onClick={() => setRemoteControlEnabled(!isRemoteControlEnabled)}
            aria-pressed={isRemoteControlEnabled}
          >
            <AppIcon icon={IconHandFinger} />
            <span>
              {isRemoteControlEnabled
                ? "Fernsteuerung beenden"
                : "Fernsteuerung erlauben"}
            </span>
          </AccessibleButton>
        ) : null}

        {!callState.isMock && !callState.callId?.startsWith("treff-") && !isPhoneCall && availableParticipants.length > 0 ? (
          <Disclosure className={styles.invitePanel}>
            <DisclosureTrigger>
              <AppIcon icon={IconUserPlus} />
              Person hinzufügen
            </DisclosureTrigger>
            <div>
              {availableParticipants.map((candidate) => (
                <AccessibleButton
                  key={candidate.id}
                  type="button"
                  kind="hidden"
                  onClick={() => inviteParticipant(candidate.id)}
                >
                  {candidate.name}
                </AccessibleButton>
              ))}
            </div>
          </Disclosure>
        ) : null}

        <AccessibleButton
          ref={hangupButtonRef}
          type="button"
          intent="danger"
          className={`${styles.callAction} ${styles.hangupButton}`}
          onClick={hangUp}
        >
          <AppIcon icon={IconPhoneOff} />
          <span>Auflegen</span>
        </AccessibleButton>
      </DialogSurface>
    );
  }

  return (
    <DialogSurface
      ref={dialogRef}
      className={styles.callOverlay}
      aria-labelledby="video-call-title"
      onCancel={handleDialogCancel}
    >
      <SplitDetailLayout
        className={styles.callCard}
        contentClassName={styles.callContent}
        visual={
          <div className={styles.largePhotoFrame}>
            <ContactPhoto contact={contact} priority />
          </div>
        }
      >
        <div className={styles.callCopy} aria-live="assertive">
          {isIncoming ? (
            <>
              <h1 id="video-call-title">{callState.isMock ? "Übungsanruf mit " + contact.name : contact.name + " ruft an"}</h1>
              <p className={styles.incomingQuestion}>
                {t("Möchtest du den Anruf annehmen?")}</p>
              {callState.autoAcceptAt ? (
                <p className={styles.autoAcceptHint}>
                  {t("Ohne Auswahl wird der Videoanruf nach 30 Sekunden automatisch angenommen. Du kannst ihn bis dahin ablehnen.")}</p>
              ) : null}
              {ringtoneBlocked ? (
                <AccessibleButton
                  type="button"
                  className={styles.ringtoneButton}
                  onClick={enableRingtone}
                >
                  <AppIcon icon={IconVolume} />
                  Klingelton einschalten
                </AccessibleButton>
              ) : null}
            </>
          ) : isFinished ? (
            <>
              <h1
                id="video-call-title"
                role={callState.phase === "error" ? "alert" : undefined}
              >
                {t(callState.message || "") || `Der ${callLabel} wurde beendet.`}
              </h1>
            </>
          ) : (
            <>
              <h1 id="video-call-title">{statusText}</h1>
              <p className={styles.waitingHint}>{t("Warte bitte einen Moment.")}</p>
            </>
          )}
        </div>

        {isIncoming ? (
          <ActionGroup
            className={styles.incomingActions}
            ariaLabel="Anruf beantworten"
          >
            <AccessibleButton
              ref={acceptButtonRef}
              data-device-default
              type="button"
              intent="confirm"
              className={`${styles.callAction} ${styles.acceptButton}`}
              onClick={() => void acceptCall()}
            >
              <AppIcon icon={isPhoneCall ? IconPhone : IconVideo} />
              <span>Annehmen</span>
            </AccessibleButton>
            <AccessibleButton
              type="button"
              intent="danger"
              className={`${styles.callAction} ${styles.declineButton}`}
              onClick={declineCall}
            >
              <AppIcon icon={IconPhoneOff} />
              <span>Ablehnen</span>
            </AccessibleButton>
          </ActionGroup>
        ) : isFinished ? (
          <ActionGroup
            className={styles.finishedActions}
            ariaLabel="Anruf beendet"
          >
            {callState.phase === "error" && !callState.isMock ? (
              <AccessibleButton
                type="button"
                intent="primary"
                className={`${styles.callAction} ${styles.retryButton}`}
                onClick={() => void startCall(contact.id)}
              >
                <AppIcon icon={IconPhone} />
                <span>Noch einmal</span>
              </AccessibleButton>
            ) : null}
            <AccessibleButton
              ref={dismissButtonRef}
              type="button"
              className={`${styles.callAction} ${styles.neutralButton}`}
              onClick={dismissCall}
              role="back"
            >
              <span>Zurück</span>
            </AccessibleButton>
          </ActionGroup>
        ) : (
          <AccessibleButton
            ref={hangupButtonRef}
            type="button"
            intent="danger"
            className={`${styles.callAction} ${styles.hangupButton}`}
            onClick={hangUp}
          >
            <AppIcon icon={IconPhoneOff} />
            <span>Auflegen</span>
          </AccessibleButton>
        )}
      </SplitDetailLayout>
    </DialogSurface>
  );
}
