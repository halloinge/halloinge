import React, { useState } from "react";
import { AppIcon } from "ui/AppIcon";
import { IconCheck, IconLink, IconNews, IconPlus, IconTrash } from "@tabler/icons-react";
import {
  Actions,
  Callout,
  Button,
  Empty,
  InlineLoading,
  NativeInput,
  Panel,
  Pressable,
  TextInput,
} from "ui";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import { appsApi } from "ducks/appsApi";
import useSettingsForm from "helpers/useSettingsFormNew";
import { useLocation } from "react-router-dom";
import styles from "../../styles.module.scss";

type NewsSource = {
  id: string;
  name: string;
  description: string;
  color: string;
};

type CustomNewsSource = {
  id: string;
  name: string;
  feedUrl: string;
  color: string;
};

type NewsCatalog = {
  sources: NewsSource[];
  selected: NewsSource[];
  customSources: CustomNewsSource[];
};

const MAX_SOURCES = 12;
const MAX_CUSTOM_SOURCES = 5;
const CUSTOM_COLORS = ["#6D5FB8", "#9A4E72", "#287A71", "#80552E", "#485F99"];

function normalizedSourceIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids = value.filter(
    (id): id is string => typeof id === "string" && Boolean(id.trim()),
  );
  return ids
    .filter((id, index) => ids.indexOf(id) === index)
    .slice(0, MAX_SOURCES);
}

function normalizedCustomSources(value: unknown): CustomNewsSource[] {
  if (!Array.isArray(value)) return [];
  const sources = value.flatMap((candidate): CustomNewsSource[] => {
    if (
      !candidate ||
      typeof candidate !== "object" ||
      typeof candidate.id !== "string" ||
      !/^custom-[a-f\d]{32}$/i.test(candidate.id) ||
      typeof candidate.name !== "string" ||
      !candidate.name.trim() ||
      typeof candidate.feedUrl !== "string" ||
      typeof candidate.color !== "string" ||
      !/^#[0-9a-f]{6}$/i.test(candidate.color)
    ) {
      return [];
    }
    try {
      const url = new URL(candidate.feedUrl);
      if (url.protocol !== "https:" || url.username || url.password) return [];
      url.hash = "";
      return [
        {
          id: candidate.id.toLowerCase(),
          name: candidate.name.trim().slice(0, 160),
          feedUrl: url.toString(),
          color: candidate.color.toUpperCase(),
        },
      ];
    } catch {
      return [];
    }
  });
  const seenUrls = new Set<string>();
  return sources
    .filter(({ feedUrl }) => {
      if (seenUrls.has(feedUrl)) return false;
      seenUrls.add(feedUrl);
      return true;
    })
    .slice(0, MAX_CUSTOM_SOURCES);
}

function createCustomSourceId(): string {
  return `custom-${crypto.randomUUID().replaceAll("-", "")}`;
}

export default function NewsSettings({
  patient,
  organization,
}: {
  patient: any;
  organization: string;
}) {
  const routeLocation = useLocation();
  const catalogQuery = appsApi.useGetNewsSourcesQuery({
    patientId: patient.id,
  });
  const catalog = catalogQuery.data as NewsCatalog | undefined;
  const [customName, setCustomName] = useState("");
  const [customFeedUrl, setCustomFeedUrl] = useState("");
  const [customError, setCustomError] = useState("");
  const store = useSettingsForm({
    api: appsApi,
    id: patient.id,
    customOverviewUrl: `/${organization}/apps${routeLocation.search}`,
    prepareFormEntry: (entryData) => ({
      sourceIds: normalizedSourceIds(
        entryData?.news?.sourceIds ||
          entryData?.news?.sources?.map(({ id }: NewsSource) => id),
      ),
      customSources: normalizedCustomSources(
        entryData?.news?.customSources || catalog?.customSources,
      ),
    }),
    prepareSubmit: (values) => ({
      news: {
        sourceIds: normalizedSourceIds(values.sourceIds),
        customSources: normalizedCustomSources(values.customSources),
      },
    }),
  });
  const { register, setValue, watch } = store.form;
  const sourceIds = normalizedSourceIds(watch("sourceIds"));
  const customSources = normalizedCustomSources(watch("customSources"));
  const selectedIds = new Set(sourceIds);

  const updateSources = (
    nextSourceIds: string[],
    nextCustomSources = customSources,
  ) => {
    setValue("sourceIds", normalizedSourceIds(nextSourceIds), {
      shouldDirty: true,
      shouldValidate: true,
    });
    setValue("customSources", normalizedCustomSources(nextCustomSources), {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  const toggleSource = (sourceId: string) => {
    const next = selectedIds.has(sourceId)
      ? sourceIds.filter((id) => id !== sourceId)
      : [...sourceIds, sourceId];
    if (next.length === 0) return;
    updateSources(next);
  };

  const addCustomSource = () => {
    const name = customName.trim();
    if (!name) {
      setCustomError("Bitte geben Sie einen Namen für die Quelle ein.");
      return;
    }
    if (customSources.length >= MAX_CUSTOM_SOURCES) {
      setCustomError(
        `Es können höchstens ${MAX_CUSTOM_SOURCES} eigene RSS-Quellen gespeichert werden.`,
      );
      return;
    }
    let feedUrl: string;
    try {
      const url = new URL(customFeedUrl.trim());
      if (url.protocol !== "https:" || url.username || url.password)
        throw new Error();
      url.hash = "";
      feedUrl = url.toString();
    } catch {
      setCustomError(
        "Bitte geben Sie eine vollständige öffentliche HTTPS-Adresse ein.",
      );
      return;
    }
    if (customSources.some((source) => source.feedUrl === feedUrl)) {
      setCustomError("Diese RSS-Adresse ist bereits eingetragen.");
      return;
    }
    const source: CustomNewsSource = {
      id: createCustomSourceId(),
      name: name.slice(0, 160),
      feedUrl,
      color: CUSTOM_COLORS[customSources.length % CUSTOM_COLORS.length],
    };
    updateSources([...sourceIds, source.id], [...customSources, source]);
    setCustomName("");
    setCustomFeedUrl("");
    setCustomError("");
  };

  const removeCustomSource = (sourceId: string) => {
    const nextCustomSources = customSources.filter(({ id }) => id !== sourceId);
    const nextSourceIds = sourceIds.filter((id) => id !== sourceId);
    updateSources(
      nextSourceIds.length ? nextSourceIds : ["tagesschau"],
      nextCustomSources,
    );
  };

  return (
    <SettingsContentWrapper
      {...store}
      allowScroll
      hideDelete
      sidebarBackButtonTitle="Apps"
      submitButtonTitle="Nachrichtenquellen speichern"
      title="Nachrichten"
    >
      <NativeInput
        type="hidden"
        {...register("sourceIds", {
          validate: (value) =>
            (Array.isArray(value) && value.length > 0) ||
            "Wählen Sie mindestens eine Nachrichtenquelle aus.",
        })}
      />
      <NativeInput type="hidden" {...register("customSources")} />

      <section
        className={styles.newsSettingsSection}
        aria-labelledby="news-source-heading"
      >
        <div className={styles.newsSettingsHeading}>
          <span>
            <AppIcon icon={IconNews} />
          </span>
          <div>
            <h3 id="news-source-heading">Empfohlene Nachrichtenquellen</h3>
            <p>
              Überregionale und regionale Angebote können einzeln aktiviert
              werden.
            </p>
          </div>
        </div>

        {catalogQuery.isLoading ? (
          <InlineLoading description="Nachrichtenquellen werden geladen …" />
        ) : catalogQuery.isError ? (
          <Callout
            kind="error"
            role="alert"
            title={<> Die Nachrichtenquellen konnten nicht geladen werden.</>}
          />
        ) : (
          <div className={styles.newsSettingsGrid}>
            {(catalog?.sources || []).map((source) => {
              const selected = selectedIds.has(source.id);
              const isLastSelected = selected && sourceIds.length === 1;
              return (
                <Pressable
                  key={source.id}
                  type="button"
                  className={styles.newsSettingsCard}
                  style={
                    {
                      "--news-source-color": source.color,
                    } as React.CSSProperties
                  }
                  data-selected={selected}
                  aria-pressed={selected}
                  disabled={isLastSelected}
                  onClick={() => toggleSource(source.id)}
                >
                  <span className={styles.newsSettingsMark} aria-hidden="true">
                    <AppIcon icon={selected ? IconCheck : IconNews} />
                  </span>
                  <span>
                    <strong>{source.name}</strong>
                    <small>{source.description}</small>
                  </span>
                  <em>{selected ? "Aktiv" : "Nicht aktiv"}</em>
                </Pressable>
              );
            })}
          </div>
        )}
      </section>

      <section
        className={styles.newsCustomSection}
        aria-labelledby="custom-news-heading"
      >
        <div className={styles.newsSettingsHeading}>
          <span className={styles.newsCustomIcon}>
            <AppIcon icon={IconLink} />
          </span>
          <div>
            <h3 id="custom-news-heading">Eigene RSS-Quelle</h3>
            <p>
              Ergänzen Sie bis zu {MAX_CUSTOM_SOURCES} öffentliche RSS-Feeds mit
              HTTPS-Adresse.
            </p>
          </div>
        </div>

        <div className={styles.newsCustomForm}>
          <TextInput
            type="text"
            value={customName}
            maxLength={160}
            placeholder="Zum Beispiel Lokalzeitung"
            onChange={(event) => setCustomName(event.target.value)}
            id={`newssettings-field-1`}
            labelText="Name der Quelle"
          />
          <TextInput
            type="url"
            value={customFeedUrl}
            maxLength={2048}
            placeholder="https://beispiel.de/nachrichten.rss"
            onChange={(event) => setCustomFeedUrl(event.target.value)}
            id={`newssettings-field-2`}
            labelText="RSS-Adresse"
          />
          <Button
            kind="primary"
            type="button"
            disabled={customSources.length >= MAX_CUSTOM_SOURCES}
            onClick={addCustomSource}
          >
            <AppIcon icon={IconPlus} /> Quelle hinzufügen
          </Button>
        </div>
        {customError ? (
          <Callout
            kind="error"
            role="alert"
            title={<> {customError} </>}
          />
        ) : null}

        {customSources.length ? (
          <div className={styles.newsCustomList}>
            {customSources.map((source) => {
              const selected = selectedIds.has(source.id);
              return (
                <Panel as="article" key={source.id}
                  className={styles.newsCustomCard}
                  style={
                    {
                      "--news-source-color": source.color,
                    } as React.CSSProperties
                  }>
                  <span className={styles.newsSettingsMark} aria-hidden="true">
                    <AppIcon icon={IconLink} />
                  </span>
                  <div>
                    <strong>{source.name}</strong>
                    <small title={source.feedUrl}>{source.feedUrl}</small>
                  </div>
                  <Actions>
                    <Button
                      kind="secondary"
                      type="button"
                      onClick={() => toggleSource(source.id)}
                      disabled={selected && sourceIds.length === 1}
                      aria-pressed={selected}
                    >
                      <AppIcon
                        icon={selected ? IconCheck : IconNews}
                      />
                      {selected ? "Aktiv" : "Aktivieren"}
                    </Button>
                    <Button
                      small
                      kind="danger"
                      type="button"
                      onClick={() => removeCustomSource(source.id)}
                      aria-label={`${source.name} entfernen`}
                      title="Quelle entfernen"
                    >
                      <AppIcon icon={IconTrash} />
                    </Button>
                  </Actions>
                </Panel>
              );
            })}
          </div>
        ) : (
          <Empty compact>
            Noch keine eigene RSS-Quelle eingetragen.
          </Empty>
        )}
      </section>
    </SettingsContentWrapper>
  );
}
