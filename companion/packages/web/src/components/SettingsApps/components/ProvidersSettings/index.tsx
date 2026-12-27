import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppIcon } from "ui/AppIcon";
import { IconPlus, IconTrash, IconUserHeart } from "@tabler/icons-react";
import {
  Actions,
  Callout,
  Button,
  Empty,
  InlineLoading,
  LoadError,
  NativeInput,
  Panel,
  Select,
  SettingsConflict,
  SettingsIntro,
  TextArea,
  TextInput,
} from "ui";
import { useForm } from "react-hook-form";
import { useLocation } from "react-router-dom";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import { appsApi } from "ducks/appsApi";
import styles from "../../styles.module.scss";

const MAX_PROVIDERS = 24;
const E164_PATTERN = /^\+[1-9]\d{7,14}$/;
const COLOR_PATTERN = /^#[0-9A-F]{6}$/i;
const DEFAULT_PROVIDER_COLOR = "#238D68";
const PROVIDER_COLORS = [
  DEFAULT_PROVIDER_COLOR,
  "#2F6FED",
  "#9A4FB0",
  "#C45D13",
  "#C43D4E",
  "#167D91",
] as const;
const PROVIDER_CATEGORIES = [
  "Hausarztpraxis",
  "Facharztpraxis",
  "Apotheke",
  "Pflegedienst",
  "Physiotherapie",
  "Ergotherapie",
  "Logopädie",
  "Sanitätshaus",
  "Fahrdienst",
  "Beratungsstelle",
  "Essen auf Rädern",
];

type ProviderDraft = {
  id: string;
  name: string;
  category: string;
  color: string;
  phoneNumber: string;
  phoneType: "landline" | "mobile";
  openingHours: string;
  address: string;
  notes: string;
};

function createId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (token) => {
    const random = Math.floor(Math.random() * 16);
    const value = token === "x" ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

function normalizeProviderColor(value: unknown): string {
  return typeof value === "string" && COLOR_PATTERN.test(value.trim())
    ? value.trim().toUpperCase()
    : DEFAULT_PROVIDER_COLOR;
}

function readableTextColor(color: string): "#111820" | "#FFFFFF" {
  const [red, green, blue] = [1, 3, 5].map((offset) =>
    Number.parseInt(color.slice(offset, offset + 2), 16),
  );
  const brightness = (red * 299 + green * 587 + blue * 114) / 1000;
  return brightness > 160 ? "#111820" : "#FFFFFF";
}

function newProvider(index = 0): ProviderDraft {
  return {
    id: createId(),
    name: "",
    category: "Hausarztpraxis",
    color: PROVIDER_COLORS[index % PROVIDER_COLORS.length],
    phoneNumber: "",
    phoneType: "landline",
    openingHours: "Nach Vereinbarung",
    address: "",
    notes: "",
  };
}

function providerDraft(value: any): ProviderDraft | null {
  if (!value || typeof value !== "object" || typeof value.id !== "string") {
    return null;
  }
  return {
    id: value.id,
    name: typeof value.name === "string" ? value.name : "",
    category: typeof value.category === "string" ? value.category : "",
    color: normalizeProviderColor(value.color),
    phoneNumber: typeof value.phoneNumber === "string" ? value.phoneNumber : "",
    phoneType: value.phoneType === "mobile" ? "mobile" : "landline",
    openingHours:
      typeof value.openingHours === "string" ? value.openingHours : "",
    address: typeof value.address === "string" ? value.address : "",
    notes: typeof value.notes === "string" ? value.notes : "",
  };
}

function providerDrafts(value: any): ProviderDraft[] {
  return Array.isArray(value?.providers?.entries)
    ? value.providers.entries
        .map(providerDraft)
        .filter((entry: ProviderDraft | null): entry is ProviderDraft =>
          Boolean(entry),
        )
    : [];
}

function settingsSignature(value: any): string {
  return JSON.stringify(value?.providers?.entries || []);
}

function normalizePhoneNumber(value: string): string {
  let normalized = value.trim().replace(/[\s()\-/]/g, "");
  if (normalized.startsWith("00")) normalized = `+${normalized.slice(2)}`;
  if (normalized.startsWith("0")) normalized = `+49${normalized.slice(1)}`;
  return normalized;
}

export default function ProvidersSettings({
  patient,
  organization,
}: {
  patient: any;
  organization: string;
}) {
  const routeLocation = useLocation();
  const form = useForm<{ providersDirty: boolean }>({
    defaultValues: { providersDirty: false },
  });
  const settings = appsApi.useGetSingleAppsQuery(patient.id);
  const currentSettings = settings.currentData;
  const [updateApps, updateState] = appsApi.useUpdateSingleAppsMutation();
  const [providers, setProviders] = useState<ProviderDraft[]>([]);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false);
  const [hasRemoteChanges, setHasRemoteChanges] = useState(false);
  const dirtyRef = useRef(false);
  const loadedSignatureRef = useRef<string | null>(null);

  const loadCurrentSettings = useCallback(() => {
    if (!currentSettings) return;
    const signature = settingsSignature(currentSettings);
    if (dirtyRef.current) {
      if (loadedSignatureRef.current !== signature) setHasRemoteChanges(true);
      return;
    }
    loadedSignatureRef.current = signature;
    setProviders(providerDrafts(currentSettings));
    form.reset({ providersDirty: false });
    setHasRemoteChanges(false);
    setSaveError("");
  }, [currentSettings, form]);

  useEffect(() => {
    loadCurrentSettings();
  }, [loadCurrentSettings]);

  const markDirty = () => {
    dirtyRef.current = true;
    form.setValue("providersDirty", true, { shouldDirty: true });
    setSaved(false);
    setSaveError("");
  };

  const updateProvider = (id: string, patch: Partial<ProviderDraft>) => {
    setProviders((current) =>
      current.map((provider) =>
        provider.id === id ? { ...provider, ...patch } : provider,
      ),
    );
    markDirty();
  };

  const save = async () => {
    setSaveError("");
    setSaved(false);
    if (hasRemoteChanges) {
      setSaveError(
        "Die Versorger wurden inzwischen an anderer Stelle geändert. Laden Sie zuerst den aktuellen Stand.",
      );
      return;
    }

    const normalized = [];
    for (let index = 0; index < providers.length; index += 1) {
      const provider = providers[index];
      const name = provider.name.trim();
      const category = provider.category.trim();
      const color = normalizeProviderColor(provider.color);
      const phoneNumber = normalizePhoneNumber(provider.phoneNumber);
      const openingHours = provider.openingHours.trim();
      if (!name) {
        setSaveError(
          `Bitte geben Sie für Versorger ${index + 1} einen Namen ein.`,
        );
        return;
      }
      if (!category) {
        setSaveError(`Bitte geben Sie für „${name}“ eine Versorgerart ein.`);
        return;
      }
      if (!E164_PATTERN.test(phoneNumber)) {
        setSaveError(
          `Bitte geben Sie für „${name}“ eine gültige Telefonnummer mit Vorwahl ein.`,
        );
        return;
      }
      if (!openingHours) {
        setSaveError(
          `Bitte geben Sie für „${name}“ Öffnungszeiten oder „Nach Vereinbarung“ ein.`,
        );
        return;
      }
      const address = provider.address.trim();
      const notes = provider.notes.trim();
      normalized.push({
        id: provider.id,
        name,
        category,
        color,
        phoneNumber,
        phoneType: provider.phoneType,
        openingHours,
        ...(address ? { address } : {}),
        ...(notes ? { notes } : {}),
      });
    }

    try {
      const result = await updateApps({
        id: patient.id,
        values: { organization, providers: { entries: normalized } },
      }).unwrap();
      dirtyRef.current = false;
      loadedSignatureRef.current = settingsSignature(
        result || { providers: { entries: normalized } },
      );
      setProviders(
        providerDrafts(result || { providers: { entries: normalized } }),
      );
      form.reset({ providersDirty: false });
      setHasRemoteChanges(false);
      setSaved(true);
    } catch {
      setSaveError("Die Versorger konnten nicht gespeichert werden.");
    }
  };

  const reloadCurrent = async () => {
    dirtyRef.current = false;
    form.reset({ providersDirty: false });
    const result = await settings.refetch();
    if (result.data) {
      loadedSignatureRef.current = settingsSignature(result.data);
      setProviders(providerDrafts(result.data));
      setHasRemoteChanges(false);
      setSaveError("");
    }
  };

  return (
    <SettingsContentWrapper
      allowScroll
      disabled={hasRemoteChanges}
      form={form}
      handleSubmit={form.handleSubmit}
      hideDelete
      hideSubmitButton={
        settings.isLoading || (!currentSettings && settings.isError)
      }
      isDirtyAlt={form.formState.isDirty || dirtyRef.current}
      loadingCrud={updateState.isLoading}
      mobileSubmitButtonTitle="Speichern"
      onSubmit={save}
      overviewUrl={`/${organization}/apps${routeLocation.search}`}
      sidebarBackButtonTitle="Apps"
      submitButtonTitle="Versorger speichern"
      title="Meine Versorger"
    >
      {settings.isLoading ? (
        <InlineLoading description="Versorger werden geladen …" />
      ) : settings.isError && !currentSettings ? (
        <LoadError title="Versorger konnten nicht geladen werden." onReload={() => void settings.refetch()} />
      ) : (
        <>
          <SettingsIntro icon={<AppIcon icon={IconUserHeart} />} title="Wichtige Versorgungskontakte">
            <p>
              Hinterlegen Sie Praxen, Apotheken, Pflegedienste, Therapien und
              weitere Versorger. Telefonnummern werden für sichere Anrufe vom
              gekoppelten Gerät freigegeben.
            </p>
          </SettingsIntro>

          <Actions className={styles.providersToolbar}>
            <div>
              <h3>Hinterlegte Versorger</h3>
              <p>
                {providers.length} von {MAX_PROVIDERS}
              </p>
            </div>
            <Button
              type="button"
              icon={<AppIcon icon={IconPlus} />}
              disabled={providers.length >= MAX_PROVIDERS}
              onClick={() => {
                setProviders((current) => [
                  ...current,
                  newProvider(current.length),
                ]);
                markDirty();
              }}
            >
              Versorger hinzufügen
            </Button>
          </Actions>

          {hasRemoteChanges ? (
            <SettingsConflict onReload={() => void reloadCurrent()} />
          ) : null}
          {saveError ? (
            <Callout
              kind="error"
              role="alert"
              title={<> {saveError} </>}
            />
          ) : null}
          {saved ? (
            <Callout
              kind="success"
              role="status"
              title={<> Versorger gespeichert. </>}
            />
          ) : null}

          {providers.length ? (
            <div className={styles.providersList}>
              {providers.map((provider, index) => (
                <Panel as="article" className={styles.providerCard} key={provider.id}>
                  <header>
                    <div>
                      <span
                        style={{
                          backgroundColor: provider.color,
                          color: readableTextColor(provider.color),
                        }}
                      >
                        {index + 1}
                      </span>
                      <div>
                        <strong>{provider.name || "Neuer Versorger"}</strong>
                        <small>
                          {provider.category || "Versorgerart fehlt"}
                        </small>
                      </div>
                    </div>
                    <Button
                      small
                      kind="secondary"
                      type="button"
                      aria-label={`${provider.name || "Versorger"} entfernen`}
                      onClick={() => {
                        setProviders((current) =>
                          current.filter(
                            (candidate) => candidate.id !== provider.id,
                          ),
                        );
                        markDirty();
                      }}
                    >
                      <AppIcon icon={IconTrash} />
                    </Button>
                  </header>

                  <div className={styles.providerFields}>
                    <TextInput
                      type="text"
                      maxLength={160}
                      required
                      value={provider.name}
                      onChange={(event) =>
                        updateProvider(provider.id, {
                          name: event.currentTarget.value,
                        })
                      }
                      id={`providerssettings-field-1-${provider.id}`}
                      labelText="Name"
                    />
                    <TextInput
                      type="text"
                      list="provider-categories"
                      maxLength={120}
                      required
                      value={provider.category}
                      onChange={(event) =>
                        updateProvider(provider.id, {
                          category: event.currentTarget.value,
                        })
                      }
                      id={`providerssettings-field-2-${provider.id}`}
                      labelText="Versorgerart"
                    />
                    <label className={styles.providerWideField}>
                      <span>Farbe auf dem Gerät</span>
                      <div className={styles.providerColorControl}>
                        <NativeInput
                          type="color"
                          aria-label={`Farbe für ${provider.name || `Versorger ${index + 1}`} auswählen`}
                          value={provider.color}
                          onChange={(event) =>
                            updateProvider(provider.id, {
                              color: event.currentTarget.value.toUpperCase(),
                            })
                          }
                        />
                        <span
                          aria-hidden="true"
                          style={{
                            backgroundColor: provider.color,
                            color: readableTextColor(provider.color),
                          }}
                        >
                          {provider.category || "Versorgerart"}
                        </span>
                      </div>
                      <small className={styles.providerColorHelp}>
                        So sieht die große Kachel in der Übersicht aus.
                      </small>
                    </label>
                    <TextInput
                      type="tel"
                      maxLength={32}
                      required
                      placeholder="0345 123456 oder +49 345 123456"
                      value={provider.phoneNumber}
                      onChange={(event) =>
                        updateProvider(provider.id, {
                          phoneNumber: event.currentTarget.value,
                        })
                      }
                      id={`providerssettings-field-3-${provider.id}`}
                      labelText="Telefonnummer"
                    />
                    <Select
                      value={provider.phoneType}
                      onChange={(event) =>
                        updateProvider(provider.id, {
                          phoneType: event.currentTarget.value as
                            | "landline"
                            | "mobile",
                        })
                      }
                      id={`providerssettings-field-4-${provider.id}`}
                      labelText="Nummernart"
                    >
                      <option value="landline">Festnetz</option>
                      <option value="mobile">Mobil</option>
                    </Select>
                    <TextInput
                      type="text"
                      maxLength={240}
                      value={provider.address}
                      onChange={(event) =>
                        updateProvider(provider.id, {
                          address: event.currentTarget.value,
                        })
                      }
                      id={`providerssettings-field-5-${provider.id}`}
                      className={styles.providerWideField}
                      labelText="Adresse (optional)"
                    />
                    <TextArea
                      rows={3}
                      maxLength={1000}
                      required
                      placeholder={
                        "Mo–Fr: 08:00–12:00 Uhr\nDo: 14:00–18:00 Uhr"
                      }
                      value={provider.openingHours}
                      onChange={(event) =>
                        updateProvider(provider.id, {
                          openingHours: event.currentTarget.value,
                        })
                      }
                      id={`providerssettings-field-6-${provider.id}`}
                      className={styles.providerWideField}
                      labelText="Öffnungszeiten"
                    />
                    <TextArea
                      rows={2}
                      maxLength={500}
                      placeholder="Zum Beispiel: Versichertenkarte bereithalten"
                      value={provider.notes}
                      onChange={(event) =>
                        updateProvider(provider.id, {
                          notes: event.currentTarget.value,
                        })
                      }
                      id={`providerssettings-field-7-${provider.id}`}
                      className={styles.providerWideField}
                      labelText="Hinweis (optional)"
                    />
                  </div>
                </Panel>
              ))}
            </div>
          ) : (
            <Empty title="Noch keine Versorger">
              Fügen Sie den ersten Versorgungskontakt hinzu.
            </Empty>
          )}

          <datalist id="provider-categories">
            {PROVIDER_CATEGORIES.map((category) => (
              <option value={category} key={category} />
            ))}
          </datalist>
        </>
      )}
    </SettingsContentWrapper>
  );
}
