import React, { useEffect, useMemo, useState } from "react";
import { AppIcon } from "ui/AppIcon";
import {
  IconCheck,
  IconGuitarPick,
  IconMapPin,
  IconMicrophone2,
  IconMusic,
  IconNews,
  IconPlus,
  IconRadio,
  IconRefresh,
  IconSearch,
  IconWorld,
} from "@tabler/icons-react";
import {
  Button,
  Callout,
  Empty,
  InlineLoading,
  NativeInput,
  Panel,
  ReorderActions,
  Search,
  Tag,
} from "ui";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import { appsApi } from "ducks/appsApi";
import useSettingsForm from "helpers/useSettingsFormNew";
import { useLocation } from "react-router-dom";
import styles from "../../styles.module.scss";

type RadioStation = {
  id: string;
  name: string;
  description: string;
  logoSrc: string;
  streamUrl: string;
  countryCode: string;
  country: string;
  state: string;
  tags: string[];
};

type RadioCatalog = {
  location: string | null;
  local: RadioStation[];
  stations: RadioStation[];
  selected: RadioStation[];
  fallback: boolean;
};

const MAX_STATIONS = 24;
const genres = [
  { id: "", label: "Alle", icon: IconWorld },
  { id: "news", label: "Nachrichten", icon: IconNews },
  { id: "pop", label: "Pop", icon: IconMusic },
  { id: "talk", label: "Talk", icon: IconMicrophone2 },
  { id: "rock", label: "Rock", icon: IconGuitarPick },
] as const;

function normalizedStationIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids = value.filter(
    (id): id is string => typeof id === "string" && Boolean(id.trim()),
  );
  return ids
    .filter((id, index) => ids.indexOf(id) === index)
    .slice(0, MAX_STATIONS);
}

function StationArtwork({ station }: { station: RadioStation }) {
  const [showImage, setShowImage] = useState(Boolean(station.logoSrc));

  useEffect(() => setShowImage(Boolean(station.logoSrc)), [station.logoSrc]);

  return (
    <span className={styles.radioArtwork} aria-hidden="true">
      <AppIcon icon={IconRadio} />
      {showImage ? (
        <img
          src={station.logoSrc}
          alt=""
          loading="lazy"
          onError={() => setShowImage(false)}
        />
      ) : null}
    </span>
  );
}

function CatalogStationCard({
  station,
  local,
  selected,
  disabled,
  onAdd,
}: {
  station: RadioStation;
  local: boolean;
  selected: boolean;
  disabled: boolean;
  onAdd: () => void;
}) {
  const region = [station.state, station.country].filter(Boolean).join(" · ");

  return (
    <Panel as="article" className={styles.radioCatalogCard}>
      <StationArtwork station={station} />
      <div className={styles.radioStationCopy}>
        <div className={styles.radioStationTitle}>
          <strong>{station.name}</strong>
          {local ? (
            <Tag type="success">
              <AppIcon icon={IconMapPin} /> Lokal
            </Tag>
          ) : null}
        </div>
        <p>{station.description || "Live-Radio"}</p>
        {region ? <small>{region}</small> : null}
      </div>
      <Button
        small
        kind="primary"
        type="button"
        onClick={onAdd}
        disabled={selected || disabled}
        aria-label={
          selected
            ? `${station.name} ist bereits ausgewählt`
            : `${station.name} hinzufügen`
        }
        title={selected ? "Bereits ausgewählt" : "Sender hinzufügen"}
      >
        <AppIcon icon={selected ? IconCheck : IconPlus} />
      </Button>
    </Panel>
  );
}

export default function RadioSettings({
  patient,
  organization,
}: {
  patient: any;
  organization: string;
}) {
  const routeLocation = useLocation();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [genre, setGenre] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedSearch(search.trim()),
      300,
    );
    return () => window.clearTimeout(timer);
  }, [search]);

  const catalogQuery = appsApi.useGetRadioStationsQuery({
    patientId: patient.id,
    q: debouncedSearch,
    tag: genre,
    limit: 36,
  });
  const catalog = catalogQuery.data as RadioCatalog | undefined;

  const store = useSettingsForm({
    api: appsApi,
    id: patient.id,
    customOverviewUrl: `/${organization}/apps${routeLocation.search}`,
    prepareFormEntry: (entryData) => ({
      stationIds: normalizedStationIds(
        entryData?.radio?.stationIds ||
          entryData?.radio?.stations?.map(({ id }: RadioStation) => id),
      ),
    }),
    prepareSubmit: (values) => ({
      radio: { stationIds: normalizedStationIds(values.stationIds) },
    }),
  });
  const { register, setValue, watch } = store.form;
  const stationIds = normalizedStationIds(watch("stationIds"));

  const stationsById = useMemo(() => {
    const stations = [
      ...(catalog?.selected || []),
      ...(catalog?.local || []),
      ...(catalog?.stations || []),
    ];
    return new Map(stations.map((station) => [station.id, station]));
  }, [catalog]);
  const configuredStations = stationIds.flatMap((id) => {
    const station = stationsById.get(id);
    return station ? [station] : [];
  });
  const selectedIds = new Set(stationIds);
  const atLimit = stationIds.length >= MAX_STATIONS;
  const isFiltered = Boolean(debouncedSearch || genre);

  const updateStations = (next: string[]) => {
    setValue("stationIds", normalizedStationIds(next), {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  const moveStation = (id: string, direction: -1 | 1) => {
    const index = stationIds.indexOf(id);
    const destination = index + direction;
    if (index < 0 || destination < 0 || destination >= stationIds.length)
      return;
    const next = [...stationIds];
    [next[index], next[destination]] = [next[destination], next[index]];
    updateStations(next);
  };

  const addStation = (station: RadioStation) => {
    if (selectedIds.has(station.id) || atLimit) return;
    updateStations([...stationIds, station.id]);
  };

  const renderCards = (stations: RadioStation[], local: boolean) => (
    <div className={styles.radioCatalogGrid}>
      {stations.map((station) => (
        <CatalogStationCard
          key={station.id}
          station={station}
          local={local}
          selected={selectedIds.has(station.id)}
          disabled={atLimit}
          onAdd={() => addStation(station)}
        />
      ))}
    </div>
  );

  return (
    <SettingsContentWrapper
      {...store}
      allowScroll
      hideDelete
      sidebarBackButtonTitle="Apps"
      submitButtonTitle="Radiosender speichern"
      title="Radio"
    >
      <NativeInput
        type="hidden"
        {...register("stationIds", {
          validate: (value) =>
            (Array.isArray(value) && value.length > 0) ||
            "Wählen Sie mindestens einen Radiosender aus.",
        })}
      />

      <section
        className={styles.radioConfiguredSection}
        aria-labelledby="selected-radio-heading"
      >
        <div className={styles.radioSectionHeading}>
          <div>
            <span className={styles.radioSectionIcon}>
              <AppIcon icon={IconCheck} />
            </span>
            <div>
              <h3 id="selected-radio-heading">Ausgewählte Sender</h3>
              <p>
                Diese Reihenfolge gilt auf dem Gerät und für die
                Sprachsteuerung.
              </p>
            </div>
          </div>
          <strong>
            {stationIds.length}/{MAX_STATIONS}
          </strong>
        </div>

        <div className={styles.radioStationList}>
          {configuredStations.map((station, index) => (
            <Panel as="article" key={station.id} className={styles.radioStationCard}>
              <StationArtwork station={station} />
              <div className={styles.radioStationCopy}>
                <strong>{station.name}</strong>
                <p>{station.description || "Live-Radio"}</p>
              </div>
              <ReorderActions
                className={styles.radioStationActions}
                name={station.name}
                index={index}
                count={configuredStations.length}
                onMove={direction => moveStation(station.id, direction)}
                onRemove={configuredStations.length > 1
                  ? () => updateStations(stationIds.filter(id => id !== station.id))
                  : undefined}
              />
            </Panel>
          ))}
          {!catalogQuery.isLoading && !catalogQuery.isError && configuredStations.length < stationIds.length && (
            catalogQuery.isFetching ? (
              <InlineLoading description="Gespeicherte Sender werden geladen …" />
            ) : (
              <Callout kind="warning">Einige gespeicherte Sender sind im aktuellen Katalog nicht verfügbar.</Callout>
            )
          )}
        </div>
      </section>

      <section
        className={styles.radioBrowseSection}
        aria-labelledby="browse-radio-heading"
      >
        <div className={styles.radioBrowseHeader}>
          <div>
            <span className={styles.radioSectionIcon}>
              <AppIcon icon={IconRadio} />
            </span>
            <div>
              <h3 id="browse-radio-heading">Sender entdecken</h3>
              <p>Viele aktuelle Webradios aus dem Radio-Browser-Verzeichnis.</p>
            </div>
          </div>
          <Button
            small
            kind="secondary"
            type="button"
            onClick={() => catalogQuery.refetch()}
            disabled={catalogQuery.isFetching}
            aria-label="Radiosender aktualisieren"
            title="Aktualisieren"
          >
            <AppIcon icon={IconRefresh} />
          </Button>
        </div>

        <Search
          id="radio-search"
          labelText="Radiosender suchen"
          hideLabel
          value={search}
          onChange={(_event, value) => setSearch(value || "")}
          placeholder="Sender oder Thema suchen"
          closeButtonLabelText="Suche leeren"
          maxLength={80}
        />

        <div
          className={styles.radioGenres}
          aria-label="Radiosender nach Genre filtern"
        >
          {genres.map((item) => (
            <Button
              kind={genre === item.id ? "primary" : "secondary"}
              key={item.id || "all"}
              type="button"
              aria-pressed={genre === item.id}
              onClick={() => setGenre(item.id)}
            >
              <AppIcon icon={item.icon} />
              {item.label}
            </Button>
          ))}
        </div>

        {catalogQuery.isLoading ? (
          <div className={styles.radioLoading}>
            <InlineLoading description="Radiosender werden geladen …" />
          </div>
        ) : catalogQuery.isError ? (
          <Callout
            kind="error"
            role="alert"
            title={
              <>
                {" "}
                Das Senderverzeichnis ist gerade nicht erreichbar. Bitte
                versuchen Sie es erneut.
              </>
            }
          />
        ) : (
          <>
            {catalog?.fallback ? (
              <Callout kind="warning">
                Das Online-Verzeichnis ist gerade nicht erreichbar. Es werden
                die sicheren Standardsender angezeigt.
              </Callout>
            ) : null}

            {!isFiltered && catalog?.local?.length ? (
              <section
                className={styles.radioCatalogSection}
                aria-labelledby="local-radio-heading"
              >
                <div className={styles.radioCatalogHeading}>
                  <AppIcon icon={IconMapPin} />
                  <div>
                    <h4 id="local-radio-heading">Zuerst aus deiner Nähe</h4>
                    <p>
                      Empfehlungen für{" "}
                      {catalog.location || "deinen gespeicherten Wetterort"}
                    </p>
                  </div>
                </div>
                {renderCards(catalog.local, true)}
              </section>
            ) : null}

            <section
              className={styles.radioCatalogSection}
              aria-labelledby="more-radio-heading"
            >
              <div className={styles.radioCatalogHeading}>
                <AppIcon
                  icon={isFiltered ? IconSearch : IconWorld}
                />
                <div>
                  <h4 id="more-radio-heading">
                    {isFiltered ? "Passende Sender" : "Beliebt in Deutschland"}
                  </h4>
                  <p>
                    {isFiltered
                      ? "Ergebnisse aus dem Radio-Browser-Verzeichnis"
                      : "Weitere häufig gehörte Sender"}
                  </p>
                </div>
              </div>
              {catalog?.stations?.length ? (
                renderCards(catalog.stations, false)
              ) : (
                <Empty compact>
                  Keine passenden Sender gefunden.
                </Empty>
              )}
            </section>
          </>
        )}
      </section>
    </SettingsContentWrapper>
  );
}
