import React, { useMemo, useState } from "react";
import { AppIcon } from "ui/AppIcon";
import { IconTrash } from "@tabler/icons-react";
import {
  Actions,
  Callout,
  Button,
  Checkbox,
  ComboBox,
  Hint,
  FilePicker,
  NativeInput,
  Panel,
  Select,
  TextInput,
} from "ui";
import AvatarEditor from "./AvatarEditor";
import Avatar from "components/Avatar";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import { UserNameNew } from "components/UserName";
import { appsApi } from "ducks/appsApi";
import { devicesApi } from "ducks/devices";
import useSettingsForm from "helpers/useSettingsFormNew";
import { useUsersRequest } from "helpers/useUsers";
import { useVideoCall } from "components/VideoCall";
import { useLocation } from "react-router-dom";
import fileBase64 from "../fileBase64";
import styles from "../../styles.module.scss";

type CallContactDraft = {
  id: string;
  kind: "memo" | "phone";
  name: string;
  image: string;
  acceptsCallbacks?: boolean;
  acceptsNeeds?: boolean;
  phoneNumber: string;
  phoneType: "landline" | "mobile";
};

type CallSettingsProps = {
  patient: any;
  organization: string;
};

function userDisplayName(user: any): string {
  return (
    `${user?.meta?.firstName || ""} ${user?.meta?.lastName || ""}`.trim() ||
    user?.name ||
    user?.email ||
    user?.id ||
    "Unbekannter Kontakt"
  );
}

function normalizedCallContacts(value: unknown): CallContactDraft[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();

  return value.flatMap((contact) => {
    const idValue = contact?.id ?? contact?.userId;
    const id = typeof idValue === "string" ? idValue.trim() : "";
    if (!id || seen.has(id)) return [];
    seen.add(id);

    return [
      {
        id,
        kind: contact?.kind === "phone" ? "phone" : "memo",
        acceptsNeeds: contact?.kind !== "phone" && contact?.acceptsNeeds === true,
        acceptsCallbacks: contact?.kind !== "phone" && contact?.acceptsCallbacks === true,
        name: typeof contact?.name === "string" ? contact.name : "",
        image: typeof contact?.image === "string" ? contact.image : "",
        phoneNumber:
          typeof contact?.phoneNumber === "string" ? contact.phoneNumber : "",
        phoneType: contact?.phoneType === "mobile" ? "mobile" : "landline",
      },
    ];
  });
}

export default function CallSettings({
  patient,
  organization,
}: CallSettingsProps) {
  const routeLocation = useLocation();
  const users = useUsersRequest();
  const [contactToAdd, setContactToAdd] = useState<any>(null);
  const [contactImageError, setContactImageError] = useState("");
  const [phoneContactName, setPhoneContactName] = useState("");
  const [phoneContactNumber, setPhoneContactNumber] = useState("");
  const [phoneContactType, setPhoneContactType] = useState<
    "landline" | "mobile"
  >("landline");
  const [phoneContactError, setPhoneContactError] = useState("");
  const {
    callState,
    participants,
    isSignalingReady,
    startCall,
    inviteParticipant,
  } = useVideoCall();
  const { data: patientDevices = [], isLoading: devicesLoading } =
    devicesApi.useSearchDevicesQuery({ patient: patient.id });
  const avatarMediKi = patientDevices.find(
    (device: any) => device?.kind === "avatarmediki",
  );
  // The paired device browser uses the paired device record ID for signaling.
  // `deviceId` is the hardware serial and is not the call endpoint ID.
  const deviceIdentity = avatarMediKi?.id || avatarMediKi?.deviceId;
  const deviceCallId = deviceIdentity
    ? `device.${String(deviceIdentity).toLowerCase()}`
    : "";
  const canInviteDevice =
    callState.phase === "active" &&
    !participants.some(({ id }) => id === deviceCallId);
  const callInProgress = !["idle", "ended", "error"].includes(callState.phase);

  const availableContacts = useMemo(
    () =>
      (users.data || []).filter(
        (user: any) =>
          user.id && user.id !== patient.id && user.category !== "patient",
      ),
    [patient.id, users.data],
  );
  const usersById = useMemo(
    () =>
      new Map<string, any>(
        availableContacts.map((user: any) => [user.id, user]),
      ),
    [availableContacts],
  );
  const store = useSettingsForm({
    api: appsApi,
    id: patient.id,
    customOverviewUrl: `/${organization}/apps${routeLocation.search}`,
    prepareFormEntry: (entryData) => ({
      contacts: normalizedCallContacts(entryData?.call?.contacts),
      twilioPhoneNumber: entryData?.call?.twilioPhoneNumber || "",
      allowUnknownIncoming: entryData?.call?.allowUnknownIncoming === true,
    }),
    prepareSubmit: (values) => ({
      call: {
        twilioPhoneNumber: values.twilioPhoneNumber?.trim() || null,
        allowUnknownIncoming: values.allowUnknownIncoming === true,
        contacts: normalizedCallContacts(values.contacts).map((contact) =>
          contact.kind === "phone"
            ? {
                kind: "phone",
                id: contact.id,
                name: contact.name.trim(),
                phoneNumber: contact.phoneNumber.trim(),
                phoneType: contact.phoneType,
                ...(contact.image ? { image: contact.image } : {}),
              }
            : {
                kind: "memo",
                userId: contact.id,
                acceptsNeeds: contact.acceptsNeeds === true,
                acceptsCallbacks: contact.acceptsCallbacks === true,
                name: contact.name.trim(),
                ...(contact.image ? { image: contact.image } : {}),
              },
        ),
      },
    }),
  });
  const { register, setValue, watch } = store.form;
  const callContacts = normalizedCallContacts(watch("contacts"));
  const contactOptions = useMemo(
    () =>
      availableContacts
        .filter(
          (user: any) =>
            !callContacts.some(
              (contact) => contact.kind === "memo" && contact.id === user.id,
            ),
        )
        .map((user: any) => ({
          value: user.id,
          label: userDisplayName(user),
          user,
        })),
    [availableContacts, callContacts],
  );

  const updateContacts = (next: CallContactDraft[]) => {
    setValue("contacts", next, {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  const updateContact = (id: string, patch: Partial<CallContactDraft>) => {
    updateContacts(
      callContacts.map((contact) =>
        contact.id === id ? { ...contact, ...patch } : contact,
      ),
    );
  };

  const moveContact = (id: string, direction: -1 | 1) => {
    const index = callContacts.findIndex((contact) => contact.id === id);
    const destination = index + direction;
    if (index < 0 || destination < 0 || destination >= callContacts.length)
      return;
    const next = [...callContacts];
    [next[index], next[destination]] = [next[destination], next[index]];
    updateContacts(next);
  };

  const addContact = () => {
    if (!contactToAdd?.user?.id) return;
    updateContacts([
      ...callContacts,
      {
        id: contactToAdd.user.id,
        kind: "memo",
        name: userDisplayName(contactToAdd.user),
        image: "",
        phoneNumber: "",
        phoneType: "landline",
      },
    ]);
    setContactToAdd(null);
  };

  const addPhoneContact = () => {
    const name = phoneContactName.trim();
    const phoneNumber = phoneContactNumber.replace(/[\s()-]/g, "");
    if (!name || !/^\+[1-9]\d{7,14}$/.test(phoneNumber)) {
      setPhoneContactError(
        "Bitte geben Sie einen Namen und eine internationale Rufnummer wie +4930123456 ein.",
      );
      return;
    }
    if (
      callContacts.some(
        (contact) =>
          contact.kind === "phone" && contact.phoneNumber === phoneNumber,
      )
    ) {
      setPhoneContactError(
        "Diese Telefonnummer ist bereits als Kontakt gespeichert.",
      );
      return;
    }
    updateContacts([
      ...callContacts,
      {
        id: crypto.randomUUID(),
        kind: "phone",
        name,
        image: "",
        phoneNumber,
        phoneType: phoneContactType,
      },
    ]);
    setPhoneContactName("");
    setPhoneContactNumber("");
    setPhoneContactError("");
  };

  const changeContactImage = async (id: string, file: File | undefined) => {
    if (!file) return;
    setContactImageError("");
    if (
      !file.type.match(/^image\/(jpeg|png|webp|gif|avif)$/) ||
      file.size > 350 * 1024
    ) {
      setContactImageError(
        "Bitte wählen Sie ein JPEG-, PNG-, WebP-, GIF- oder AVIF-Bild mit höchstens 350 KB.",
      );
      return;
    }
    try {
      updateContact(id, {
        image: `data:${file.type};base64,${await fileBase64(file)}`,
      });
    } catch {
      setContactImageError("Das Kontaktbild konnte nicht gelesen werden.");
    }
  };

  return (
    <SettingsContentWrapper
      {...store}
      allowScroll
      hideDelete
      sidebarBackButtonTitle="Apps"
      submitButtonTitle="Anrufe speichern"
      title="Anrufen"
    >
      <NativeInput type="hidden" {...register("contacts")} />
      <Hint>
        Wählen Sie die Personen aus, die{" "}
        {`${patient.meta?.firstName || "dieser Patient"}`} auf dem Gerät
        anrufen kann.
      </Hint>
      <section
        className={styles.telephonySettings}
        aria-labelledby="twilio-settings-title"
      >
        <div>
          <h3 id="twilio-settings-title">Twilio-Telefonie</h3>
          <Hint>
            Die Twilio-Rufnummer muss im internationalen E.164-Format hinterlegt
            und im Twilio-Konto gekauft oder portiert sein. Sie wird als
            Absender und für eingehende Anrufe verwendet.
          </Hint>
        </div>
        <TextInput
          type="tel"
          inputMode="tel"
          placeholder="+4930123456"
          {...register("twilioPhoneNumber")}
          id={`callsettings-field-1`}
          labelText="Twilio-Rufnummer"
        />
        <Checkbox
          {...register("allowUnknownIncoming")}
          id={`callsettings-field-2`}
          wrapperClassName={styles.telephonyCheckbox}
          labelText="Auch Anrufe von nicht gespeicherten Nummern durchstellen"
        />
      </section>
      <h3 className={styles.callContactsLabel}>Freigegebene Anruf-Kontakte</h3>
      <Hint>
        Die Reihenfolge wird auf dem Gerät übernommen. Für jeden Kontakt
        können Sie Name und Bild anpassen. App-Kontakte werden per Video,
        Telefonkontakte per Twilio angerufen. Wähle gemeinsam aus, wer
        welche Bitten in der Übersicht der Companion App sehen darf.
        Diese Funktion ersetzt keinen Notruf.
      </Hint>
      <div className={styles.callContactList}>
        {callContacts.map((contact, index) => {
          const user =
            contact.kind === "memo" ? usersById.get(contact.id) : undefined;
          const linkedUserName = userDisplayName(user);
          return (
            <Panel as="article" key={contact.id} className={styles.callContactCard}>
              <div className={styles.callContactPreview}>
                <Avatar
                  kind="medium"
                  user={user}
                  image={contact.image || undefined}
                />
                <FilePicker
                  label="Kontaktbild"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                  onSelect={(file) => void changeContactImage(contact.id, file)}
                >
                  Bild ändern
                </FilePicker>
                {contact.image ? (
                  <Button
                    kind="secondary"
                    type="button"
                    onClick={() => updateContact(contact.id, { image: "" })}
                  >
                    Standard-Avatar
                  </Button>
                ) : null}
              </div>
              <div className={styles.callContactDetails}>
                <AvatarEditor id={contact.id} save={image => updateContact(contact.id, { image })} />
                <TextInput
                  labelText="Anzeigename"
                  id={`call-contact-name-${contact.id}`}
                  value={contact.name}
                  maxLength={160}
                  onChange={(event) =>
                    updateContact(contact.id, { name: event.target.value })
                  }
                />
                {contact.kind === "memo" && (
                  <Checkbox
                    id={`callback-${contact.id}`}
                    labelText="Rückrufbitten erhalten"
                    checked={contact.acceptsCallbacks === true}
                    onChange={(event) => updateContact(contact.id, { acceptsCallbacks: event.target.checked })}
                  />
                )}
                {contact.kind === "memo" && (
                  <Checkbox
                    id={`needs-${contact.id}`}
                    labelText="Bitten um Getränke, Gesellschaft oder Alltagshilfe erhalten"
                    checked={contact.acceptsNeeds === true}
                    onChange={(event) => updateContact(contact.id, { acceptsNeeds: event.target.checked })}
                  />
                )}
                <p>
                  {contact.kind === "phone"
                    ? `${contact.phoneNumber} · ${
                        contact.phoneType === "mobile"
                          ? "Mobilfunk"
                          : "Festnetz"
                      }`
                    : user && linkedUserName !== user.id
                      ? linkedUserName
                      : user
                        ? "Verknüpftes Benutzerkonto"
                        : "Benutzer ist nicht mehr verfügbar"}
                </p>
              </div>
              <Actions className={styles.callContactActions}>
                <Button
                  kind="secondary"
                  type="button"
                  onClick={() => moveContact(contact.id, -1)}
                  disabled={index === 0}
                  aria-label={`${contact.name} nach oben`}
                >
                  ↑
                </Button>
                <Button
                  kind="secondary"
                  type="button"
                  onClick={() => moveContact(contact.id, 1)}
                  disabled={index === callContacts.length - 1}
                  aria-label={`${contact.name} nach unten`}
                >
                  ↓
                </Button>
                <Button
                  small
                  kind="secondary"
                  type="button"
                  onClick={() => {
                    updateContacts(
                      callContacts.filter(
                        (candidate) => candidate.id !== contact.id,
                      ),
                    );
                  }}
                  aria-label={`${contact.name} entfernen`}
                >
                  <AppIcon icon={IconTrash} />
                </Button>
              </Actions>
            </Panel>
          );
        })}
      </div>
      <div className={styles.addCallContact}>
        <ComboBox
          inputId="call-contact-add"
          people
          options={contactOptions}
          value={contactToAdd}
          isDisabled={users.isLoading}
          isLoading={users.isLoading}
          isSearchable={contactOptions.length > 5}
          placeholder="Person hinzufügen"
          noOptionsMessage={() => "Keine weiteren Personen verfügbar"}
          formatOptionLabel={(option: any) => (
            <span className={styles.patientOption}>
              <Avatar kind="medium" user={option.user} />
              <UserNameNew user={option.user} />
            </span>
          )}
          onChange={(option: any) => setContactToAdd(option)}
        />
        <Button type="button" onClick={addContact} disabled={!contactToAdd}>
          Kontakt hinzufügen
        </Button>
      </div>
      {callContacts.length === 0 ? (
        <Hint>
          Noch keine Anruf-Kontakte hinzugefügt.
        </Hint>
      ) : null}
      <section
        className={styles.addPhoneContact}
        aria-labelledby="phone-contact-title"
      >
        <div>
          <h3 id="phone-contact-title">Telefonkontakt hinzufügen</h3>
          <Hint>
            Telefonanrufe sind nur zu diesen ausdrücklich freigegebenen Nummern
            möglich.
          </Hint>
        </div>
        <TextInput
          value={phoneContactName}
          maxLength={160}
          onChange={(event) => setPhoneContactName(event.target.value)}
          id={`callsettings-field-3`}
          labelText="Name"
        />
        <TextInput
          type="tel"
          inputMode="tel"
          placeholder="+4930123456"
          value={phoneContactNumber}
          onChange={(event) => setPhoneContactNumber(event.target.value)}
          id={`callsettings-field-4`}
          labelText="Rufnummer"
        />
        <Select
          value={phoneContactType}
          onChange={(event) =>
            setPhoneContactType(event.target.value as "landline" | "mobile")
          }
          id={`callsettings-field-5`}
          labelText="Tarifart für die Kostenschätzung"
        >
          <option value="landline">Festnetz</option>
          <option value="mobile">Mobilfunk</option>
        </Select>
        <Button type="button" onClick={addPhoneContact}>
          Telefonkontakt hinzufügen
        </Button>
        {phoneContactError ? (
          <Callout
            kind="error"
            role="alert"
            title={<> {phoneContactError} </>}
          />
        ) : null}
      </section>
      {contactImageError ? (
        <Callout
          kind="error"
          role="alert"
          title={<> {contactImageError} </>}
        />
      ) : null}
      <CallMediaSettings />
      <div className={styles.callDeviceAction}>
        <strong>Hallo Inge anrufen</strong>
        <p>
          {devicesLoading
            ? "Gerät wird gesucht …"
            : !avatarMediKi
              ? "Diesem Patienten ist noch kein Gerät zugeordnet."
              : !isSignalingReady
                ? "Anruffunktion wird verbunden …"
                : "Startet einen Videoanruf auf dem verbundenen Gerät."}
        </p>
        <Button
          type="button"
          disabled={
            !deviceIdentity ||
            !isSignalingReady ||
            (callInProgress && !canInviteDevice)
          }
          onClick={() => {
            if (!deviceIdentity) return;
            const contact = {
              id: deviceCallId,
              name:
                avatarMediKi?.name ||
                avatarMediKi?.meta?.name ||
                "Hallo Inge",
            };
            if (callState.phase === "active") {
              inviteParticipant(contact);
            } else {
              void startCall(contact);
            }
          }}
        >
          {canInviteDevice ? "Zum Gespräch hinzufügen" : "Videoanruf starten"}
        </Button>
      </div>
    </SettingsContentWrapper>
  );
}

function CallMediaSettings() {
  const {
    mediaDevices,
    mediaDevicesLoading,
    selectedVideoDeviceId,
    selectedAudioInputDeviceId,
    selectedAudioOutputDeviceId,
    setSelectedVideoDeviceId,
    setSelectedAudioInputDeviceId,
    setSelectedAudioOutputDeviceId,
    refreshMediaDevices,
  } = useVideoCall();
  const cameras = mediaDevices.filter((device) => device.kind === "videoinput");
  const microphones = mediaDevices.filter(
    (device) => device.kind === "audioinput",
  );
  const speakers = mediaDevices.filter(
    (device) => device.kind === "audiooutput",
  );
  const canSelectAudioOutput =
    typeof HTMLMediaElement !== "undefined" &&
    "setSinkId" in HTMLMediaElement.prototype;

  return (
    <section
      className={styles.mediaSettings}
      aria-labelledby="call-media-settings-title"
    >
      <div>
        <h3 id="call-media-settings-title">Kamera und Audio</h3>
        <p>Diese Auswahl wird für den nächsten Videoanruf verwendet.</p>
      </div>

      <Select
        labelText="Kamera"
        id="call-camera"
        value={selectedVideoDeviceId}
        onChange={(event) => setSelectedVideoDeviceId(event.target.value)}
      >
        <option value="">Standardkamera des Systems</option>
        {cameras.map((device) => (
          <option key={device.id} value={device.id}>
            {device.label}
          </option>
        ))}
      </Select>

      <Select
        labelText="Mikrofon"
        id="call-microphone"
        value={selectedAudioInputDeviceId}
        onChange={(event) => setSelectedAudioInputDeviceId(event.target.value)}
      >
        <option value="">Standardmikrofon des Systems</option>
        {microphones.map((device) => (
          <option key={device.id} value={device.id}>
            {device.label}
          </option>
        ))}
      </Select>
      {canSelectAudioOutput ? (
        <>
          <label htmlFor="call-speaker">Wiedergabegerät</label>
          <Select
            id="call-speaker"
            value={selectedAudioOutputDeviceId}
            onChange={(event) =>
              setSelectedAudioOutputDeviceId(event.target.value)
            }
          >
            <option value="">Systemstandard</option>
            {speakers.map((device) => (
              <option key={device.id} value={device.id}>
                {device.label}
              </option>
            ))}
          </Select>
        </>
      ) : null}
      <Button
        type="button"
        kind="secondary"
        onClick={() => void refreshMediaDevices()}
        disabled={mediaDevicesLoading}
      >
        {mediaDevicesLoading
          ? "Geräte werden gesucht …"
          : "Kamera- und Audiogeräte aktualisieren"}
      </Button>
      {mediaDevices.length === 0 && !mediaDevicesLoading ? (
        <Hint>
          Erlauben Sie Kamera und Mikrofon im Browser, damit die Gerätenamen
          angezeigt werden.
        </Hint>
      ) : null}
    </section>
  );
}
