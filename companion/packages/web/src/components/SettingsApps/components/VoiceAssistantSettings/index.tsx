import React from "react";
import { Button, Checkbox, Hint, Select, SelectItem, TextArea } from "ui";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import { appsApi } from "ducks/appsApi";
import useSettingsForm from "helpers/useSettingsFormNew";
import { useLocation } from "react-router-dom";
import { DEFAULT_VOICE_ASSISTANT_PROMPT } from "./defaultPrompt";

const DEFAULT_VOICE = "marin";
const DEFAULT_SPEAKING_SPEED = 1;
const DEFAULT_REALTIME_MODEL = "gpt-realtime-2.1";
const DEFAULT_TRANSCRIPTION_MODEL = "gpt-transcribe";

const REALTIME_MODEL_OPTIONS = [
  {
    value: "gpt-realtime-2.1",
    label: "GPT Realtime 2.1 – beste Steuerung (empfohlen)",
  },
  {
    value: "gpt-realtime-2.1-mini",
    label: "GPT Realtime 2.1 Mini – schneller und günstiger",
  },
] as const;

const TRANSCRIPTION_MODEL_OPTIONS = [
  {
    value: "gpt-transcribe",
    label: "GPT Transcribe – höchste Genauigkeit (empfohlen)",
  },
  {
    value: "gpt-live-transcribe",
    label: "GPT Live Transcribe – geringste Verzögerung",
  },
  {
    value: "local-qwen-leipzig",
    label: "Local Qwen (Leipzig)",
  },
] as const;

const VOICE_OPTIONS = [
  { value: "marin", label: "Marin – empfohlen" },
  { value: "cedar", label: "Cedar – empfohlen" },
  { value: "alloy", label: "Alloy – bisherige Stimme" },
  { value: "ash", label: "Ash" },
  { value: "ballad", label: "Ballad" },
  { value: "coral", label: "Coral" },
  { value: "echo", label: "Echo" },
  { value: "sage", label: "Sage" },
  { value: "shimmer", label: "Shimmer" },
  { value: "verse", label: "Verse" },
] as const;

type RealtimeVoice = (typeof VOICE_OPTIONS)[number]["value"];
type RealtimeModel = (typeof REALTIME_MODEL_OPTIONS)[number]["value"];
type TranscriptionModel =
  (typeof TRANSCRIPTION_MODEL_OPTIONS)[number]["value"];

const VOICE_VALUES = new Set<string>(VOICE_OPTIONS.map(({ value }) => value));
const REALTIME_MODEL_VALUES = new Set<string>(
  REALTIME_MODEL_OPTIONS.map(({ value }) => value),
);
const TRANSCRIPTION_MODEL_VALUES = new Set<string>(
  TRANSCRIPTION_MODEL_OPTIONS.map(({ value }) => value),
);

const SPEAKING_SPEED_OPTIONS = [
  { value: 0.75, label: "Langsam (0,75×)" },
  { value: 0.9, label: "Etwas langsamer (0,9×)" },
  { value: 1, label: "Normal (1×)" },
  { value: 1.1, label: "Etwas schneller (1,1×)" },
  { value: 1.25, label: "Schnell (1,25×)" },
] as const;

function normalizedVoice(value: unknown): RealtimeVoice {
  return typeof value === "string" && VOICE_VALUES.has(value)
    ? (value as RealtimeVoice)
    : DEFAULT_VOICE;
}

function normalizedSpeakingSpeed(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(value);
  return SPEAKING_SPEED_OPTIONS.some((option) => option.value === parsed)
    ? parsed
    : DEFAULT_SPEAKING_SPEED;
}

function normalizedRealtimeModel(value: unknown): RealtimeModel {
  return typeof value === "string" && REALTIME_MODEL_VALUES.has(value)
    ? (value as RealtimeModel)
    : DEFAULT_REALTIME_MODEL;
}

function normalizedTranscriptionModel(value: unknown): TranscriptionModel {
  return typeof value === "string" && TRANSCRIPTION_MODEL_VALUES.has(value)
    ? (value as TranscriptionModel)
    : DEFAULT_TRANSCRIPTION_MODEL;
}

type VoiceAssistantSettingsProps = {
  patient: any;
  organization: string;
};

export default function VoiceAssistantSettings({
  patient,
  organization,
}: VoiceAssistantSettingsProps) {
  const routeLocation = useLocation();
  const store = useSettingsForm({
    api: appsApi,
    id: patient.id,
    customOverviewUrl: `/${organization}/apps${routeLocation.search}`,
    prepareFormEntry: (entryData) => ({
      showButton: entryData?.voiceAssistant?.showButton === true,
      voice: normalizedVoice(entryData?.voiceAssistant?.voice),
      realtimeModel: normalizedRealtimeModel(
        entryData?.voiceAssistant?.realtimeModel,
      ),
      transcriptionModel: normalizedTranscriptionModel(
        entryData?.voiceAssistant?.transcriptionModel,
      ),
      transcriptionHints:
        typeof entryData?.voiceAssistant?.transcriptionHints === "string"
          ? entryData.voiceAssistant.transcriptionHints
          : "",
      prompt:
        typeof entryData?.voiceAssistant?.prompt === "string" &&
        entryData.voiceAssistant.prompt.trim()
          ? entryData.voiceAssistant.prompt
          : DEFAULT_VOICE_ASSISTANT_PROMPT,
      speakingSpeed: normalizedSpeakingSpeed(
        entryData?.voiceAssistant?.speakingSpeed,
      ),
    }),
    prepareSubmit: (values) => ({
      voiceAssistant: {
        showButton: Boolean(values.showButton),
        voice: normalizedVoice(values.voice),
        realtimeModel: normalizedRealtimeModel(values.realtimeModel),
        transcriptionModel: normalizedTranscriptionModel(
          values.transcriptionModel,
        ),
        transcriptionHints: values.transcriptionHints?.trim() || "",
        prompt: values.prompt,
        speakingSpeed: normalizedSpeakingSpeed(values.speakingSpeed),
      },
    }),
  });
  const { register, setValue, watch } = store.form;
  const prompt = watch("prompt");

  return (
    <SettingsContentWrapper
      {...store}
      allowScroll
      hideDelete
      sidebarBackButtonTitle="Apps"
      submitButtonTitle="Einstellungen speichern"
      title="Sprachassistent"
    >
      <Checkbox
        id="voice-assistant-show-button"
        labelText="Sprachchat-Button in der Device App anzeigen"
        {...register("showButton")}
      />
      <Hint>
        Zeigt oben rechts auf dem Gerät einen kompakten Mikrofon-Button an,
        über den die Person den Sprachchat direkt starten kann.
      </Hint>
      <Select
        id="voice-assistant-realtime-model"
        labelText="Dialog- und Steuerungsmodell"
        {...register("realtimeModel")}
      >
        {REALTIME_MODEL_OPTIONS.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
            text={option.label}
          />
        ))}
      </Select>
      <Hint>
        Das große Modell versteht komplexe Bildschirmaktionen zuverlässiger.
        Die Mini-Variante reduziert Kosten und Reaktionszeit.
      </Hint>
      <Select
        id="voice-assistant-transcription-model"
        labelText="Spracherkennung"
        {...register("transcriptionModel")}
      >
        {TRANSCRIPTION_MODEL_OPTIONS.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
            text={option.label}
          />
        ))}
      </Select>
      <TextArea
        id="voice-assistant-transcription-hints"
        labelText="Zusätzliche Begriffe für die Spracherkennung"
        helperText="Optional, zum Beispiel Namen, Orte oder schwer erkennbare Medikamentennamen. App-Namen, Kontakte und aktuelle Medikamente ergänzt das Gerät automatisch."
        rows={3}
        maxLength={1000}
        {...register("transcriptionHints")}
      />
      <Select
        id="voice-assistant-voice"
        labelText="Stimme"
        {...register("voice")}
      >
        {VOICE_OPTIONS.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
            text={option.label}
          />
        ))}
      </Select>
      <Select
        id="voice-assistant-speaking-speed"
        labelText="Sprechgeschwindigkeit"
        {...register("speakingSpeed", { valueAsNumber: true })}
      >
        {SPEAKING_SPEED_OPTIONS.map((option) => (
          <SelectItem
            key={option.value}
            value={String(option.value)}
            text={option.label}
          />
        ))}
      </Select>
      <TextArea
        id="voice-assistant-prompt"
        labelText="Dialog-Prompt"
        helperText="Diese Anweisung steuert den nächsten gestarteten Medikamentendialog."
        rows={14}
        {...register("prompt", {
          required: true,
          validate: (value) => Boolean(value.trim()),
        })}
      />
      <Button
        type="button"
        kind="tertiary"
        onClick={() => {
          setValue("prompt", DEFAULT_VOICE_ASSISTANT_PROMPT, {
            shouldDirty: true,
            shouldValidate: true,
          });
        }}
        disabled={prompt === DEFAULT_VOICE_ASSISTANT_PROMPT}
      >
        Prompt auf Standard zurücksetzen
      </Button>
      <Hint>
        Änderungen werden beim nächsten gestarteten Sprachdialog verwendet.
      </Hint>
    </SettingsContentWrapper>
  );
}
