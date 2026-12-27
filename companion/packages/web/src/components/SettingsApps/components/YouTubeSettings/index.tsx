import React, { useState } from "react";
import {
  Anchor,
  Callout,
  Checkbox,
  Button,
  Hint,
  InlineLoading,
  LoadError,
  NativeInput,
  Pagination,
  Panel,
  ReorderActions,
  TextInput,
} from "ui";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import { appsApi } from "ducks/appsApi";
import useSettingsForm from "helpers/useSettingsFormNew";
import { useLocation } from "react-router-dom";
import styles from "../../styles.module.scss";

type YouTubeSettingsProps = {
  patient: any;
  organization: string;
};

type YouTubePlaylist = {
  latestFirst?: boolean;
  playlistId: string;
  name: string;
};

function playlistIdFromInput(value: string): string | null {
  const input = value.trim();
  if (/^[A-Za-z0-9_-]{10,64}$/.test(input)) return input;

  try {
    const url = new URL(input);
    const host = url.hostname.toLowerCase();
    if (host !== "youtube.com" && !host.endsWith(".youtube.com")) return null;
    const playlistId = url.searchParams.get("list") || "";
    return /^[A-Za-z0-9_-]{10,64}$/.test(playlistId) ? playlistId : null;
  } catch {
    return null;
  }
}

function normalizedPlaylists(value: unknown): YouTubePlaylist[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((playlist) =>
    typeof playlist?.playlistId === "string" &&
    typeof playlist?.name === "string"
      ? [{ playlistId: playlist.playlistId, name: playlist.name, latestFirst: playlist.latestFirst === true }]
      : [],
  );
}

export default function YouTubeSettings({
  patient,
  organization,
}: YouTubeSettingsProps) {
  const routeLocation = useLocation();
  const [newName, setNewName] = useState("");
  const [newPlaylist, setNewPlaylist] = useState("");
  const [saveError, setSaveError] = useState("");
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState({ q: "", pageToken: undefined as string | undefined });
  const searchResult = appsApi.useSearchYouTubePlaylistsQuery(
    { patientId: patient.id, ...search },
    { skip: !patient.id || search.q.length < 2 },
  );
  const runSearch = () => {
    const q = searchText.trim();
    if (q.length < 2) return;
    if (q === search.q && !search.pageToken) searchResult.refetch();
    else setSearch({ q, pageToken: undefined });
  };
  const recommendationsQuery = appsApi.useGetYouTubeRecommendationsQuery(
    { patientId: patient.id },
    { skip: !patient.id },
  );
  const recommendations = normalizedPlaylists(recommendationsQuery.data?.playlists);
  const store = useSettingsForm({
    api: appsApi,
    id: patient.id,
    customOverviewUrl: `/${organization}/apps${routeLocation.search}`,
    prepareFormEntry: (entryData) => ({
      playlists: normalizedPlaylists(entryData?.youtube?.playlists),
    }),
    prepareSubmit: (values) => ({
      youtube: {
        playlists: normalizedPlaylists(values.playlists).map((playlist) => ({
          ...playlist,
          name: playlist.name.trim(),
        })),
      },
    }),
  });
  const { register, setValue, watch } = store.form;
  const playlists = normalizedPlaylists(watch("playlists"));

  const updatePlaylists = (next: YouTubePlaylist[]) => {
    setSaveError("");
    setValue("playlists", next, {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  const addSelectedPlaylist = (playlist: YouTubePlaylist) => {
    if (!store.singleQuery.isSuccess) return false;
    if (playlists.some((entry) => entry.playlistId === playlist.playlistId)) {
      setSaveError("Diese Playlist ist bereits eingerichtet.");
      return false;
    }
    if (playlists.length >= 24) {
      setSaveError("Es können höchstens 24 Playlists eingerichtet werden.");
      return false;
    }
    updatePlaylists([...playlists, { playlistId: playlist.playlistId, name: playlist.name }]);
    return true;
  };

  const addPlaylist = () => {
    const playlistId = playlistIdFromInput(newPlaylist);
    const name = newName.trim();
    if (!name) {
      setSaveError("Geben Sie einen Namen für die Playlist ein.");
      return;
    }
    if (!playlistId) {
      setSaveError("Geben Sie einen gültigen YouTube-Playlist-Link ein.");
      return;
    }
    if (!addSelectedPlaylist({ playlistId, name })) return;
    setNewName("");
    setNewPlaylist("");
  };

  const movePlaylist = (index: number, direction: -1 | 1) => {
    const destination = index + direction;
    if (destination < 0 || destination >= playlists.length) return;
    const next = [...playlists];
    [next[index], next[destination]] = [next[destination], next[index]];
    updatePlaylists(next);
  };

  return (
    <SettingsContentWrapper
      {...store}
      allowScroll
      hideDelete
      sidebarBackButtonTitle="Apps"
      submitButtonTitle="Playlists speichern"
      title="YouTube"
    >
      <NativeInput
        type="hidden"
        {...register("playlists", {
          validate: (value) =>
            normalizedPlaylists(value).every(({ name }) => name.trim()) ||
            "Jede Playlist benötigt einen Namen.",
        })}
      />
      <h3 className={styles.callContactsLabel}>Playlists suchen</h3>
      <Hint>
        Suchen Sie auf YouTube nach einem Namen, Künstler oder Musikstil und
        fügen Sie passende Playlists hinzu. Bestätigen Sie Ihre Auswahl anschließend
        mit „Playlists speichern“.
      </Hint>
      <div className={styles.spotifySearchBar}>
        <TextInput
          id="youtube-playlist-search"
          labelText="Suchbegriff"
          placeholder="Zum Beispiel Schlager oder Musik der 60er"
          value={searchText}
          maxLength={100}
          onChange={(event) => setSearchText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              runSearch();
            }
          }}
        />
        <Button type="button" onClick={runSearch} disabled={searchText.trim().length < 2 || searchResult.isFetching}>
          Suchen
        </Button>
      </div>
      <div aria-live="polite" aria-busy={searchResult.isFetching}>
        {searchResult.isFetching && <InlineLoading description="Playlists werden gesucht …" />}
        {searchResult.isError && (
          <Callout kind="error" role="alert"
            title={searchResult.error?.data?.message || "Die Playlist-Suche ist derzeit nicht erreichbar. Bitte versuchen Sie es erneut."} />
        )}
        {!searchResult.isFetching && !searchResult.isError && searchResult.currentData && (
          <>
            <Hint>
              {searchResult.currentData.results.length === 0
                ? `Keine Playlists für „${search.q}“ gefunden. Versuchen Sie einen anderen Suchbegriff.`
                : `Suchergebnisse für „${search.q}“`}
            </Hint>
            <div className={styles.spotifyPlaylistList}>
              {searchResult.currentData.results.map((result: YouTubePlaylist & { owner: string }) => {
                const added = playlists.some((entry) => entry.playlistId === result.playlistId);
                return (
                  <Panel as="article" key={result.playlistId} className={`${styles.spotifyPlaylistCard} ${styles.spotifySearchResult}`}>
                    <div>
                      <Anchor href={`https://www.youtube.com/playlist?list=${result.playlistId}`} target="_blank" rel="noopener noreferrer">{result.name}</Anchor>
                      {result.owner && <p>Von {result.owner}</p>}
                    </div>
                    <Button type="button" kind="secondary" disabled={added || playlists.length >= 24 || !store.singleQuery.isSuccess}
                      aria-label={added ? `${result.name} bereits hinzugefügt` : `${result.name} hinzufügen`}
                      onClick={() => addSelectedPlaylist(result)}>
                      {added ? "Hinzugefügt" : "Hinzufügen"}
                    </Button>
                  </Panel>
                );
              })}
            </div>
            <Pagination
              previousLabel="Erste Ergebnisse"
              nextLabel="Weitere Ergebnisse"
              onPrevious={search.pageToken ? () => setSearch({ ...search, pageToken: undefined }) : undefined}
              onNext={searchResult.currentData.nextPageToken ? () => setSearch({ ...search, pageToken: searchResult.currentData.nextPageToken }) : undefined}
            />
          </>
        )}
      </div>
      <h3 className={styles.callContactsLabel}>Empfohlene Playlists</h3>
      <Hint>
        Aktivieren Sie passende Vorschläge und übernehmen Sie die Auswahl mit
        „Playlists speichern“. Ohne eigene Auswahl zeigt das Gerät automatisch
        diese vier Beispiel-Playlists.
      </Hint>
      {recommendationsQuery.isLoading ? (
        <InlineLoading description="Empfehlungen werden geladen …" />
      ) : recommendationsQuery.isError ? (
        <LoadError title="Empfehlungen konnten nicht geladen werden." onReload={() => recommendationsQuery.refetch()} retryLabel="Erneut versuchen" />
      ) : (
        <div className={styles.spotifyPlaylistList}>
          {recommendations.map((recommendation) => {
            const selected = playlists.some(({ playlistId }) => playlistId === recommendation.playlistId);
            return (
              <Panel as="article" key={recommendation.playlistId} className={styles.spotifyPlaylistCard}>
                <strong>{recommendation.name}</strong>
                <Button
                  type="button"
                  kind="secondary"
                  disabled={selected || playlists.length >= 24 || !store.singleQuery.isSuccess}
                  aria-label={`${recommendation.name}: ${selected ? "Bereits ausgewählt" : "Aktivieren"}`}
                  onClick={() => addSelectedPlaylist(recommendation)}
                >
                  {selected ? "Ausgewählt" : "Aktivieren"}
                </Button>
              </Panel>
            );
          })}
        </div>
      )}
      {playlists.length >= 24 ? (
        <Hint>Es sind bereits 24 Playlists ausgewählt. Entfernen Sie eine Playlist, um eine weitere zu aktivieren.</Hint>
      ) : null}
      <h3 className={styles.callContactsLabel}>Freigegebene Playlists</h3>
      <Hint>
        Suchen Sie oben nach Playlists oder fügen Sie unten einen YouTube-Link ein. Die Reihenfolge hier
        entspricht der Reihenfolge auf dem Gerät.
      </Hint>
      <div className={styles.spotifyPlaylistList}>
        {playlists.map((playlist, index) => (
          <Panel as="article" key={playlist.playlistId}
            className={styles.spotifyPlaylistCard}>
            <div>
              <TextInput
                value={playlist.name}
                maxLength={160}
                onChange={(event) => {
                  const next = [...playlists];
                  next[index] = {
                    ...playlist,
                    name: event.target.value,
                  };
                  updatePlaylists(next);
                }}
                id={`youtubesettings-field-1-${playlist.playlistId}`}
                labelText="Anzeigename"
              />
              <Checkbox id={"series-" + playlist.playlistId}
                labelText="Als Sendung anzeigen (neueste Folge steht an erster Stelle)"
                checked={!!playlist.latestFirst} onChange={event => {
                  const next = [...playlists];
                  next[index] = { ...playlist, latestFirst: event.currentTarget.checked };
                  updatePlaylists(next);
                }} />
              <p>youtube.com/playlist?list={playlist.playlistId}</p>
            </div>
            <ReorderActions
              className={styles.spotifyPlaylistActions}
              name={playlist.name}
              index={index}
              count={playlists.length}
              onMove={direction => movePlaylist(index, direction)}
              onRemove={() => updatePlaylists(playlists.filter(item => item.playlistId !== playlist.playlistId))}
            />
          </Panel>
        ))}
      </div>
      <h3 className={styles.callContactsLabel}>Playlist per Link hinzufügen</h3>
      <div className={styles.spotifyPlaylistAdd}>
        <TextInput
          value={newName}
          maxLength={160}
          placeholder="Zum Beispiel Alte Schlager"
          onChange={(event) => setNewName(event.target.value)}
          id={`youtubesettings-field-2`}
          labelText="Anzeigename"
        />
        <TextInput
          value={newPlaylist}
          placeholder="https://www.youtube.com/playlist?list=…"
          onChange={(event) => setNewPlaylist(event.target.value)}
          id={`youtubesettings-field-3`}
          labelText="YouTube-Playlist-Link"
        />
        <Button type="button" onClick={addPlaylist}>
          Playlist hinzufügen
        </Button>
      </div>
      {saveError ? (
        <Callout
          kind="error"
          role="alert"
          title={<> {saveError} </>}
        />
      ) : null}
    </SettingsContentWrapper>
  );
}
