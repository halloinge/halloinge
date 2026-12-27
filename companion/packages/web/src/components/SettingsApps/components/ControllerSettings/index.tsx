import PhotoButtons from "./PhotoButtons";
import React, { useEffect, useState } from "react";
import {
  Button,
  Callout,
  Checkbox,
  Hint,
  Panel,
  Select,
  SelectItem,
  SettingsIntro,
} from "ui";
import { AppIcon } from "ui/AppIcon";
import { IconKeyboard, IconTools } from "@tabler/icons-react";
import { useSelector } from "react-redux";
import { useLocation } from "react-router-dom";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import { sendDeviceCommand } from "components/CompanionSync/deviceCommands";
import { appsApi } from "ducks/appsApi";
import { devicesApi } from "ducks/devices";
import type { LiveDeviceState } from "ducks/deviceLive";
import useSettingsForm from "helpers/useSettingsFormNew";
import styles from "../../styles.module.scss";

const DEFAULT_BINDINGS = {
  topLeft: "assistant",
  topRight: "select",
  rotateClockwise: "next",
  rotateCounterClockwise: "previous",
  knobPress: "back",
};

const ACTIONS = [
  { value: "back", label: "Zurück zur vorherigen Ansicht" },
  { value: "select", label: "Auswählen" },
  { value: "next", label: "Weiter / nächstes Element" },
  { value: "previous", label: "Zurück / vorheriges Element" },
  { value: "assistant", label: "Sprachassistent starten / beenden" },
  { value: "readSelection", label: "Auswahl vorlesen" },
  { value: "none", label: "Keine Aktion" },
];

const CARD_ACTIVATION_OPTIONS = [
  { value: "direct", label: "Direkt öffnen (empfohlen)" },
  { value: "selectThenOpen", label: "Erst auswählen, dann öffnen" },
  { value: "doubleTap", label: "Mit Doppeltipp öffnen" },
];

const CONTROLS = [
  {
    id: "topLeft",
    title: "Linke Taste",
    signal: "Werkssignal „Vorheriger Titel“",
  },
  {
    id: "rotateCounterClockwise",
    title: "Nach links / oben",
    signal: "Werkssignal „Lautstärke leiser“",
  },
  {
    id: "rotateClockwise",
    title: "Nach rechts / unten",
    signal: "Werkssignal „Lautstärke lauter“",
  },
  {
    id: "topRight",
    title: "Rechte Taste",
    signal: "Werkssignal „Nächster Titel“",
  },
  {
    id: "knobPress",
    title: "Drehknopf drücken",
    signal: "Werkssignal „Stummschalten“",
  },
] as const;

type ControllerControl = (typeof CONTROLS)[number]["id"];
type ControllerAction = (typeof ACTIONS)[number]["value"];

const CONTROL_LABELS = Object.fromEntries(
  CONTROLS.map((control) => [control.id, control.title])
) as Record<ControllerControl, string>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function controllerControl(value: unknown): ControllerControl | null {
  return CONTROLS.some((control) => control.id === value)
    ? (value as ControllerControl)
    : null;
}

function controllerAction(value: unknown): ControllerAction {
  return ACTIONS.some((action) => action.value === value)
    ? (value as ControllerAction)
    : "select";
}

export default function ControllerSettings({
  patient,
  organization,
}: {
  patient: any;
  organization: string;
}) {
  const location = useLocation();
  const { data: patientDevices = [] } = devicesApi.useSearchDevicesQuery({
    patient: patient.id,
  });
  const device = patientDevices.find(
    (candidate: any) => candidate?.kind === "avatarmediki"
  );
  const deviceId = device?.id as string | undefined;
  const liveDevice = useSelector((state: any) =>
    deviceId
      ? (state.deviceLive?.[deviceId] as LiveDeviceState | undefined)
      : undefined
  );
  const [maintenancePending, setMaintenancePending] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState("");
  const [maintenanceError, setMaintenanceError] = useState("");
  const [learning, setLearning] = useState<{
    baselineTimestamp: number | null;
  } | null>(null);
  const [detectedControl, setDetectedControl] =
    useState<ControllerControl | null>(null);
  const [learnedAction, setLearnedAction] =
    useState<ControllerAction>("select");
  const [learnedMessage, setLearnedMessage] = useState("");
  const store = useSettingsForm({
    api: appsApi,
    id: patient.id,
    customOverviewUrl: `/${organization}/apps${location.search}`,
    prepareFormEntry: (entryData) => ({
      cards: entryData?.controller?.cards ?? [],
      photoButtons: entryData?.controller?.photoButtons ?? [],
      enabled: entryData?.controller?.enabled === true,
      addressMode: entryData?.deviceUi?.addressMode === "informal" ? "informal" : "formal",
      cardActivation: entryData?.deviceUi?.cardActivation || "direct",
      reduceMotion: entryData?.deviceUi?.reduceMotion === true,
      swipeGestures: entryData?.deviceUi?.swipeGestures !== false,
      buttonSounds: entryData?.deviceUi?.buttonSounds !== false,
      textSize: entryData?.deviceUi?.textSize === "large" ? "large" : "standard",
      dataSaver: entryData?.deviceUi?.dataSaver === true,
      announceSelection: entryData?.deviceUi?.announceSelection === true,
      powerButtonMode: entryData?.deviceUi?.powerButtonMode || "",
      topLeft:
        entryData?.controller?.bindings?.topLeft || DEFAULT_BINDINGS.topLeft,
      topRight:
        entryData?.controller?.bindings?.topRight || DEFAULT_BINDINGS.topRight,
      rotateClockwise:
        entryData?.controller?.bindings?.rotateClockwise ||
        DEFAULT_BINDINGS.rotateClockwise,
      rotateCounterClockwise:
        entryData?.controller?.bindings?.rotateCounterClockwise ||
        DEFAULT_BINDINGS.rotateCounterClockwise,
      knobPress:
        entryData?.controller?.bindings?.knobPress ||
        DEFAULT_BINDINGS.knobPress,
    }),
    prepareSubmit: (values) => ({
      deviceUi: {
        addressMode: values.addressMode === "informal" ? "informal" : "formal",
        cardActivation: values.cardActivation,
        reduceMotion: Boolean(values.reduceMotion),
        swipeGestures: values.swipeGestures !== false,
        buttonSounds: values.buttonSounds !== false,
        textSize: values.textSize === "large" ? "large" : "standard",
        dataSaver: values.dataSaver === true,
        announceSelection: values.announceSelection === true,
        ...(values.powerButtonMode ? { powerButtonMode: values.powerButtonMode } : {}),
      },
      controller: {
        cards: values.cards,
        photoButtons: values.photoButtons,
        enabled: Boolean(values.enabled),
        bindings: {
          topLeft: values.topLeft,
          topRight: values.topRight,
          rotateClockwise: values.rotateClockwise,
          rotateCounterClockwise: values.rotateCounterClockwise,
          knobPress: values.knobPress,
        },
      },
    }),
  });
  const { getValues, register, setValue, watch } = store.form;
  const enabled = watch("enabled");

  const reportedController = isRecord(liveDevice?.state?.controller)
    ? liveDevice.state.controller
    : null;
  const bridgeState = isRecord(reportedController?.bridge)
    ? reportedController.bridge
    : null;
  const lastInput = isRecord(reportedController?.lastInput)
    ? reportedController.lastInput
    : null;
  const lastInputControl = controllerControl(lastInput?.control);
  const lastInputTimestamp =
    typeof lastInput?.timestamp === "number" &&
    Number.isFinite(lastInput.timestamp)
      ? lastInput.timestamp
      : null;
  const bridgeMessage =
    typeof bridgeState?.message === "string"
      ? bridgeState.message
      : liveDevice?.online
        ? "Die Desktop-App hat noch keinen Controller-Status gemeldet."
        : "Das Gerät ist derzeit offline.";
  const accessibilityRequired = bridgeState?.permission === "required";

  useEffect(() => {
    if (
      !learning ||
      !lastInputControl ||
      lastInputTimestamp === null ||
      lastInputTimestamp === learning.baselineTimestamp
    ) {
      return;
    }

    setDetectedControl(lastInputControl);
    setLearnedAction(
      controllerAction(
        getValues(lastInputControl) || DEFAULT_BINDINGS[lastInputControl]
      )
    );
    setLearnedMessage("");
    setLearning(null);
  }, [getValues, lastInputControl, lastInputTimestamp, learning]);

  const startLearning = () => {
    setDetectedControl(null);
    setLearnedMessage("");
    setLearning({ baselineTimestamp: lastInputTimestamp });
  };

  const applyLearnedAction = () => {
    if (!detectedControl) return;
    setValue(detectedControl, learnedAction, {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: true,
    });
    setLearnedMessage(
      `${CONTROL_LABELS[detectedControl]} ist jetzt „${
        ACTIONS.find((action) => action.value === learnedAction)?.label ||
        learnedAction
      }“ zugeordnet. Bitte die Bedienung noch speichern.`
    );
  };

  const openMaintenanceMode = async () => {
    if (!deviceId) return;
    setMaintenancePending(true);
    setMaintenanceMessage("");
    setMaintenanceError("");
    try {
      await sendDeviceCommand({
        deviceId,
        type: "maintenance.open",
        payload: { durationMinutes: 10 },
      });
      setMaintenanceMessage(
        "Der Wartungsmodus ist am Gerät für zehn Minuten geöffnet."
      );
    } catch (error) {
      setMaintenanceError(
        error instanceof Error
          ? error.message
          : "Der Wartungsmodus konnte nicht geöffnet werden."
      );
    } finally {
      setMaintenancePending(false);
    }
  };

  return (
    <SettingsContentWrapper
      {...store}
      allowScroll
      hideDelete
      sidebarBackButtonTitle="Apps"
      submitButtonTitle="Bedienung speichern"
      title="Bedienung"
      wrapperClasses={styles.controllerSettings}
    >
      <SettingsIntro icon={<AppIcon icon={IconKeyboard} />} title="Einfache Bedienung am Gerät">
        <p>
          Lege fest, wie Karten auf Antippen reagieren. Fernbedienung und
          Sprache verwenden weiterhin dieselben eindeutigen Aktionen.
        </p>
      </SettingsIntro>

      <Panel as="section" className={styles.touchActivation}>
        <div>
          <h3>Anrede auf dem Gerät</h3>
          <p>
            Wähle, wie die Person in der Device App angesprochen wird.
            Die Auswahl gilt für Bildschirmtexte und Sprachausgabe.
            In der Companion App bleiben wir beim Du.
          </p>
        </div>
        <Select
          id="device-address-mode"
          labelText="Anrede in der Device App"
          {...register("addressMode", { required: true })}
        >
          <SelectItem value="formal" text="Siezen (Standard)" />
          <SelectItem value="informal" text="Duzen" />
        </Select>
      </Panel>

      <Panel as="section" className={styles.touchActivation}>
        <div>
          <h3>Schrift und Ansagen</h3>
          <p>
            Mit F2 oder einer Taste mit der Funktion „Auswahl vorlesen“
            lässt sich die markierte Taste anhören. Das Gerät braucht dafür
            eine installierte deutsche Stimme.
          </p>
        </div>
        <Select id="device-text-size" labelText="Schriftgröße auf dem Gerät" {...register("textSize")}>
          <SelectItem value="standard" text="Standard" />
          <SelectItem value="large" text="Größer" />
        </Select>
        <Checkbox
          id="announce-selection"
          labelText="Beim Blättern mit den Pfeiltasten die Auswahl automatisch vorlesen"
          {...register("announceSelection")}
        />
      </Panel>

      <Panel as="section" className={styles.touchActivation}>
        <div>
          <h3>Mobilfunk und Datenverbrauch</h3>
          <p>Bei jedem Anruf sendet das Gerät ein kleineres Bild. Neue Anhänge ab 2 MB warten auf erkanntes WLAN oder ein Netzwerkkabel. Falls das Gerät die Verbindung nicht erkennt, kannst du den Sparmodus hier ausschalten.</p>
        </div>
        <Checkbox id="data-saver" labelText="Weniger Daten für Videoanrufe und Fotoalbum nutzen" {...register("dataSaver")} />
      </Panel>
      <Panel as="section" className={styles.touchActivation}>
        <div>
          <h3>Karten antippen</h3>
          <p>
            Diese Auswahl gilt für Karten im Hauptmenü. „Direkt öffnen“ ist
            für die meisten Personen am einfachsten.
          </p>
        </div>
        <Select
          id="card-activation"
          labelText="Reaktion auf Antippen"
          {...register("cardActivation", { required: true })}
        >
          {CARD_ACTIVATION_OPTIONS.map((option) => (
            <SelectItem
              key={option.value}
              value={option.value}
              text={option.label}
            />
          ))}
        </Select>
      </Panel>

      <Panel as="section" className={styles.touchActivation}>
        <div>
          <h3>Ein/Aus-Taster am Tablet</h3>
          <p>
            „Nur Bildschirm aus“ lässt App, Ton und WLAN weiterlaufen.
            Ein weiterer Druck schaltet den Bildschirm wieder ein.
            Standby spart mehr Akku, pausiert aber App und Netzwerk.
          </p>
          <p>
            Gilt für unterstützte Balena-Tablets. Ein Gerät im Standby übernimmt
            Änderungen erst nach dem Aufwecken und erneuten Verbinden.
          </p>
        </div>
        <Select
          id="power-button-mode"
          labelText="Beim Drücken des Ein/Aus-Tasters"
          {...register("powerButtonMode")}
        >
          <SelectItem value="" text="Einstellung am Gerät beibehalten" />
          <SelectItem value="screen-off" text="Nur Bildschirm aus" />
          <SelectItem value="suspend" text="Standby" />
        </Select>
      </Panel>

      <Panel as="section" className={styles.motionPreference}>
        <Checkbox
          id="swipe-gestures"
          labelText="Wischgesten aktivieren"
          aria-describedby="swipe-gestures-description"
          {...register("swipeGestures")}
        />
        <p id="swipe-gestures-description">
          Im Hauptmenü durch Wischen nach links oder rechts die Seite wechseln.
          Standardmäßig aktiviert. Die Seitenbuttons bleiben immer verfügbar.
        </p>
      </Panel>

      <Panel as="section" className={styles.motionPreference}>
        <Checkbox
          id="button-sounds"
          labelText="Tastentöne aktivieren"
          aria-describedby="button-sounds-description"
          {...register("buttonSounds")}
        />
        <p id="button-sounds-description">
          Ein kurzer, leiser Ton bestätigt das Drücken einer Taste in der
          Device-App. Standardmäßig aktiviert. Lautstärke und Stummschaltung
          des Geräts werden berücksichtigt.
        </p>
      </Panel>

      <Panel as="section" className={styles.motionPreference}>
        <Checkbox
          id="reduce-motion"
          labelText="Animationen reduzieren"
          aria-describedby="reduce-motion-description"
          {...register("reduceMotion")}
        />
        <p id="reduce-motion-description">
          Schaltet Bewegungsanimationen am Gerät aus, zum Beispiel beim
          Öffnen des Menüs und beim Seitenwechsel. Eine im Betriebssystem
          aktivierte Bewegungsreduktion bleibt immer wirksam.
        </p>
      </Panel>

      <Checkbox
        id="controller-enabled"
        labelText="Externe Fernbedienung aktivieren"
        {...register("enabled")}
      />
      <p>
        Aktiviert die Bedienung per Fernbedienung und die sichtbare Markierung
        des ausgewählten Elements. „Vorherige“ und „Nächste“ bleiben am Gerät
        auch ohne Fernbedienung verfügbar, bei Fotos und Videos auch während
        einer Diashow.
      </p>

      <section className={styles.controllerLearning}>
        <div>
          <h3>Controller testen und Eingabe lernen</h3>
          <p>{bridgeMessage}</p>
          {accessibilityRequired ? (
            <Callout kind="warning">
              Auf dem Mac ist Hallo Inge unter „Datenschutz &amp; Sicherheit
              → Bedienungshilfen“ noch ausgeschaltet. Solange das so ist,
              verarbeitet macOS Rad und Druck weiterhin als Lautstärke und
              Stummschalten.
            </Callout>
          ) : null}
        </div>

        <Button
          type="button"
          disabled={
            !enabled ||
            !deviceId ||
            !liveDevice?.online ||
            accessibilityRequired ||
            Boolean(learning)
          }
          onClick={startLearning}
        >
          {learning ? "Warte auf Eingabe…" : "Eingabe erkennen"}
        </Button>

        {learning ? (
          <p className={styles.controllerLearningPrompt}>
            Jetzt genau eine Taste drücken oder das Rad um eine Rastung drehen.
          </p>
        ) : null}

        {detectedControl ? (
          <div className={styles.controllerLearningResult}>
            <strong>Erkannt: {CONTROL_LABELS[detectedControl]}</strong>
            <Select
              id="controller-learned-action"
              labelText="Gewünschte Aktion"
              value={learnedAction}
              onChange={(event: React.ChangeEvent<HTMLSelectElement>) =>
                setLearnedAction(controllerAction(event.target.value))
              }
            >
              {ACTIONS.map((action) => (
                <SelectItem
                  key={action.value}
                  value={action.value}
                  text={action.label}
                />
              ))}
            </Select>
            <Button type="button" onClick={applyLearnedAction}>
              Aktion zuordnen
            </Button>
          </div>
        ) : null}

        {lastInputControl && !learning && !detectedControl ? (
          <small>
            Zuletzt erkannt: {CONTROL_LABELS[lastInputControl]}
          </small>
        ) : null}
        {learnedMessage ? (
          <Callout kind="success">{learnedMessage}</Callout>
        ) : null}
      </section>

      <fieldset className={styles.controllerBindings} disabled={!enabled}>
        <legend>Belegung des Controllers</legend>
        {CONTROLS.map((control) => (
          <div className={styles.controllerBinding} key={control.id}>
            <span>
              <strong>{control.title}</strong>
              <small>{control.signal}</small>
            </span>
            <Select
              id={`controller-${control.id}`}
              className={styles.controllerSelect}
              hideLabel
              labelText={`Aktion für ${control.title}`}
              aria-label={`Aktion für ${control.title}`}
              disabled={!enabled}
              {...register(control.id, { required: true })}
            >
              {ACTIONS.map((action) => (
                <SelectItem
                  key={action.value}
                  value={action.value}
                  text={action.label}
                />
              ))}
            </Select>
          </div>
        ))}
      </fieldset>

      <Hint>
        In der Desktop-App werden die werkseitigen Medien- und Lautstärkesignale
        des Ulanzi D100H abgefangen. Auf macOS muss dafür einmalig der Zugriff
        unter „Datenschutz &amp; Sicherheit → Bedienungshilfen“ erlaubt werden.
        Änderungen werden nach dem Speichern automatisch an die Device-App
        übertragen.
      </Hint>

      <PhotoButtons
        key={patient.id}
        live={store.entryData?.everyday?.tv?.favorites ?? []}
        buttons={watch("photoButtons") ?? []}
        albums={store.entryData?.photoGallery?.albums ?? []}
        contacts={store.entryData?.call?.contacts ?? []}
        stations={store.entryData?.radio?.stations ?? []}
        onChange={buttons => setValue("photoButtons", buttons, { shouldDirty: true })}
      />

      <PhotoButtons
        key={"cards-" + patient.id}
        cards
        buttons={watch("cards") ?? []}
        albums={store.entryData?.photoGallery?.albums ?? []}
        contacts={store.entryData?.call?.contacts ?? []}
        stations={store.entryData?.radio?.stations ?? []}
        books={store.entryData?.everyday?.books ?? []}
        playlists={store.entryData?.spotify?.playlists ?? []}
        apps={store.entryData?.mainMenu?.items}
        onChange={cards => setValue("cards", cards, { shouldDirty: true })}
      />

      <Panel as="section" className={styles.maintenanceCard}>
        <AppIcon icon={IconTools} />
        <div>
          <h3>Wartung am Gerät</h3>
          <p>
            Öffnet die technischen Einstellungen am verbundenen Gerät für zehn
            Minuten. Im normalen Hauptmenü sind sie nicht sichtbar.
          </p>
          <Button
            type="button"
            disabled={!deviceId || !liveDevice?.online || maintenancePending}
            onClick={() => void openMaintenanceMode()}
          >
            {maintenancePending
              ? "Wird geöffnet…"
              : "Wartungsmodus am Gerät öffnen"}
          </Button>
          {!deviceId ? <small>Kein Gerät zugeordnet.</small> : null}
          {deviceId && !liveDevice?.online ? (
            <small>Das Gerät ist derzeit offline.</small>
          ) : null}
          {maintenanceError ? (
            <Callout kind="error">{maintenanceError}</Callout>
          ) : null}
          {maintenanceMessage ? (
            <Callout kind="success">
              {maintenanceMessage}
            </Callout>
          ) : null}
        </div>
      </Panel>
    </SettingsContentWrapper>
  );
}
