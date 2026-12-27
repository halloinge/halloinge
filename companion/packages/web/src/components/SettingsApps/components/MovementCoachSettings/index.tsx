import React, { useEffect } from "react";
import { Checkbox, Hint, Select, SelectItem } from "ui";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import { appsApi } from "ducks/appsApi";
import useSettingsForm from "helpers/useSettingsFormNew";
import { useLocation } from "react-router-dom";
import styles from "../../styles.module.scss";

const DEFAULT_SETTINGS = {
  speechEnabled: true,
  speechModel: "system",
  speechVoice: "marin",
  speakingSpeed: 0.9,
} as const;

const SPEECH_MODELS = [
  {
    value: "system",
    label: "Tablet-Systemstimme – intern und offline",
  },
  {
    value: "gpt-4o-mini-tts",
    label: "GPT-4o Mini TTS – natürlich (empfohlen)",
  },
  {
    value: "tts-1",
    label: "TTS-1 – besonders schnell",
  },
  {
    value: "tts-1-hd",
    label: "TTS-1 HD – qualitätsoptimiert",
  },
] as const;

type SpeechModel = (typeof SPEECH_MODELS)[number]["value"];

const GPT_SPEECH_VOICES = [
  { value: "marin", label: "Marin – warm und klar (empfohlen)" },
  { value: "cedar", label: "Cedar – ruhig und kräftig" },
] as const;

const LEGACY_SPEECH_VOICES = [
  { value: "nova", label: "Nova" },
  { value: "shimmer", label: "Shimmer" },
  { value: "coral", label: "Coral" },
  { value: "sage", label: "Sage" },
  { value: "alloy", label: "Alloy" },
  { value: "ash", label: "Ash" },
  { value: "echo", label: "Echo" },
  { value: "fable", label: "Fable" },
  { value: "onyx", label: "Onyx" },
] as const;

const SPEAKING_SPEEDS = [
  { value: 0.75, label: "Langsam" },
  { value: 0.9, label: "Ruhig (empfohlen)" },
  { value: 1, label: "Normal" },
  { value: 1.1, label: "Etwas schneller" },
] as const;

const modelValues = new Set<string>(SPEECH_MODELS.map(({ value }) => value));
const speedValues = new Set<number>(SPEAKING_SPEEDS.map(({ value }) => value));

const normalizedModel = (value: unknown): SpeechModel =>
  typeof value === "string" && modelValues.has(value)
    ? (value as SpeechModel)
    : DEFAULT_SETTINGS.speechModel;

const voiceOptionsForModel = (model: SpeechModel) =>
  model === "tts-1" || model === "tts-1-hd"
    ? LEGACY_SPEECH_VOICES
    : GPT_SPEECH_VOICES;

const normalizedVoice = (value: unknown, model: SpeechModel) => {
  const options = voiceOptionsForModel(model);
  return typeof value === "string" &&
    options.some((option) => option.value === value)
    ? value
    : options[0].value;
};

const modelHint = (model: SpeechModel) => {
  if (model === "system") {
    return "Die interne Stimme reagiert sofort, funktioniert offline und hängt klanglich vom verwendeten Tablet ab.";
  }
  if (model === "tts-1") {
    return "TTS-1 ist auf eine möglichst schnelle Cloud-Ausgabe optimiert. Bei einem Verbindungsfehler übernimmt automatisch die Tablet-Systemstimme.";
  }
  if (model === "tts-1-hd") {
    return "TTS-1 HD ist die qualitätsoptimierte klassische Cloud-Stimme. Bei einem Verbindungsfehler übernimmt automatisch die Tablet-Systemstimme.";
  }
  return "GPT-4o Mini TTS erzeugt die natürlichste steuerbare Ansage. Bei einem Verbindungsfehler übernimmt automatisch die Tablet-Systemstimme.";
};

const normalizedSpeed = (value: unknown) => {
  const parsed = typeof value === "number" ? value : Number(value);
  return speedValues.has(parsed) ? parsed : DEFAULT_SETTINGS.speakingSpeed;
};

type MovementCoachSettingsProps = {
  patient: any;
  organization: string;
};

export default function MovementCoachSettings({
  patient,
  organization,
}: MovementCoachSettingsProps) {
  const routeLocation = useLocation();
  const store = useSettingsForm({
    api: appsApi,
    id: patient.id,
    customOverviewUrl: `/${organization}/apps${routeLocation.search}`,
    prepareFormEntry: (entryData) => {
      const speechModel = normalizedModel(
        entryData?.movementCoach?.speechModel
      );
      return {
        backgroundBeatEnabled: entryData?.movementCoach?.backgroundBeatEnabled !== false,
        successSoundEnabled: entryData?.movementCoach?.successSoundEnabled !== false,
        speechEnabled: entryData?.movementCoach?.speechEnabled !== false,
        speechModel,
        speechVoice: normalizedVoice(
          entryData?.movementCoach?.speechVoice,
          speechModel
        ),
        speakingSpeed: normalizedSpeed(entryData?.movementCoach?.speakingSpeed),
      };
    },
    prepareSubmit: (values) => {
      const speechModel = normalizedModel(values.speechModel);
      return {
        movementCoach: {
          backgroundBeatEnabled: Boolean(values.backgroundBeatEnabled),
          successSoundEnabled: Boolean(values.successSoundEnabled),
          speechEnabled: Boolean(values.speechEnabled),
          speechModel,
          speechVoice: normalizedVoice(values.speechVoice, speechModel),
          speakingSpeed: normalizedSpeed(values.speakingSpeed),
        },
      };
    },
  });
  const { register, setValue, watch } = store.form;
  const speechEnabled = watch("speechEnabled");
  const speechModel = normalizedModel(watch("speechModel"));
  const speechVoice = watch("speechVoice");
  const speechVoiceOptions = voiceOptionsForModel(speechModel);

  useEffect(() => {
    const compatibleVoice = normalizedVoice(speechVoice, speechModel);
    if (compatibleVoice !== speechVoice) {
      setValue("speechVoice", compatibleVoice, { shouldDirty: true });
    }
  }, [setValue, speechModel, speechVoice]);

  return (
    <SettingsContentWrapper
      {...store}
      allowScroll
      hideDelete
      sidebarBackButtonTitle="Apps"
      submitButtonTitle="Einstellungen speichern"
      title="Bewegungscoach"
    >
      <div className={styles.voiceAssistantForm}>
        <Checkbox
          id="movement-coach-background-beat-enabled"
          labelText="Hintergrund-Beat während der Übungen"
          {...register("backgroundBeatEnabled")}
        />
        <Hint>
          Ein leiser, ruhiger Rhythmus begleitet die Bewegung. Bei Sprachansagen
          wird er leiser, in Pausen verstummt er.
        </Hint>
        <Checkbox
          id="movement-coach-success-sound-enabled"
          labelText="Erfolgstöne beim Sternesammeln"
          {...register("successSoundEnabled")}
        />
        <Hint>
          Ein kurzer Klang bestätigt jede geschaffte Bewegung. Beide Klänge
          funktionieren offline und unabhängig von den Sprachansagen.
        </Hint>
        <Checkbox
          id="movement-coach-speech-enabled"
          labelText="Sprachansagen während der Übungen"
          {...register("speechEnabled")}
        />
        <Hint>
          Die Ansagen zählen herunter, erklären den nächsten Schritt und geben
          kurze Rückmeldungen.
        </Hint>

        {speechEnabled ? (
          <>
            <Select
              id="movement-coach-speech-model"
              labelText="Sprachausgabe"
              {...register("speechModel")}
            >
              {SPEECH_MODELS.map((option) => (
                <SelectItem
                  key={option.value}
                  value={option.value}
                  text={option.label}
                />
              ))}
            </Select>
            <Hint>
              {modelHint(speechModel)}
            </Hint>

            {speechModel !== "system" ? (
              <Select
                id="movement-coach-speech-voice"
                labelText="KI-Stimme"
                {...register("speechVoice")}
              >
                {speechVoiceOptions.map((option) => (
                  <SelectItem
                    key={option.value}
                    value={option.value}
                    text={option.label}
                  />
                ))}
              </Select>
            ) : null}

            <Select
              id="movement-coach-speaking-speed"
              labelText="Sprechgeschwindigkeit"
              {...register("speakingSpeed", { valueAsNumber: true })}
            >
              {SPEAKING_SPEEDS.map((option) => (
                <SelectItem
                  key={option.value}
                  value={String(option.value)}
                  text={option.label}
                />
              ))}
            </Select>
          </>
        ) : null}
      </div>
    </SettingsContentWrapper>
  );
}
