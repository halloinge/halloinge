import React, { useState } from "react";
import {
  Anchor,
  Callout,
  Button,
  ConfirmAction,
  Hint,
  InlineLoading,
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

type SpotifySettingsProps = {
  patient: any;
  organization: string;
};

type SpotifyPlaylist = {
  playlistId: string;
  name: string;
};

function playlistIdFromInput(value: string): string | null {
  const input = value.trim();
  if (/^[A-Za-z0-9]{22}$/.test(input)) return input;

  const uriMatch = /^spotify:playlist:([A-Za-z0-9]{22})$/i.exec(input);
  if (uriMatch) return uriMatch[1];

  try {
    const url = new URL(input);
    if (url.hostname !== "open.spotify.com") return null;
    const match = /^\/playlist\/([A-Za-z0-9]{22})\/?$/.exec(url.pathname);
    return match?.[1] || null;
  } catch {
    return null;
  }
}

function normalizedPlaylists(value: unknown): SpotifyPlaylist[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((playlist) =>
    typeof playlist?.playlistId === "string" &&
    typeof playlist?.name === "string"
      ? [{ playlistId: playlist.playlistId, name: playlist.name }]
      : [],
  );
}

export default function SpotifySettings({
  patient,
  organization,
}: SpotifySettingsProps) {
  const routeLocation = useLocation();
  const [connectionError, setConnectionError] = useState("");
  const connection = appsApi.useGetSpotifyConnectionQuery({ patientId: patient.id }, {
    pollingInterval: 10_000, refetchOnFocus: true, refetchOnMountOrArgChange: true,
  });
  const [connectSpotify, connectState] = appsApi.useConnectSpotifyMutation();
  const [disconnectSpotify, disconnectState] = appsApi.useDisconnectSpotifyMutation();
  const connect = async () => {
    setConnectionError("");
    const popup = window.open("about:blank", "_blank");
    if (!popup) {
      setConnectionError("Bitte erlauben Sie das Öffnen eines neuen Fensters und versuchen Sie es erneut.");
      return;
    }
    popup.opener = null;
    try {
      const { authorizeUrl } = await connectSpotify({ patientId: patient.id }).unwrap();
      popup.location.href = authorizeUrl;
    } catch {
      popup.close();
      setConnectionError("Die Spotify-Anmeldung konnte nicht gestartet werden. Bitte versuchen Sie es erneut.");
    }
  };
  const disconnect = async () => {
    setConnectionError("");
    try { await disconnectSpotify({ patientId: patient.id }).unwrap(); }
    catch { setConnectionError("Die Verbindung konnte nicht getrennt werden. Bitte versuchen Sie es erneut."); }
  };
  const [newName, setNewName] = useState("");
  const [newPlaylist, setNewPlaylist] = useState("");
  const [saveError, setSaveError] = useState("");
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState({ q: "", offset: 0 });
  const searchResult = appsApi.useSearchSpotifyPlaylistsQuery(
    { patientId: patient.id, ...search },
    { skip: search.q.length < 2 },
  );
  const runSearch = () => {
    const q = searchText.trim();
    if (q.length < 2) return;
    if (q === search.q && search.offset === 0) searchResult.refetch();
    else setSearch({ q, offset: 0 });
  };
  const store = useSettingsForm({
    api: appsApi,
    id: patient.id,
    customOverviewUrl: `/${organization}/apps${routeLocation.search}`,
    prepareFormEntry: (entryData) => ({
      playlists: normalizedPlaylists(entryData?.spotify?.playlists),
    }),
    prepareSubmit: (values) => ({
      spotify: {
        playlists: normalizedPlaylists(values.playlists).map((playlist) => ({
          ...playlist,
          name: playlist.name.trim(),
        })),
      },
    }),
  });
  const { register, setValue, watch } = store.form;
  const playlists = normalizedPlaylists(watch("playlists"));

  const updatePlaylists = (next: SpotifyPlaylist[]) => {
    setSaveError("");
    setValue("playlists", next, {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  const addSelectedPlaylist = (playlist: SpotifyPlaylist) => {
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
      setSaveError("Geben Sie einen gültigen Spotify-Playlist-Link ein.");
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
      title="Spotify"
    >
      <NativeInput
        type="hidden"
        {...register("playlists", {
          validate: (value) =>
            normalizedPlaylists(value).every(({ name }) => name.trim()) ||
            "Jede Playlist benötigt einen Namen.",
        })}
      />
      <h3 className={styles.callContactsLabel}>Spotify-Konto</h3>
      <Hint>
        Verbinden Sie einmalig ein Spotify-Premium-Konto für diesen Patienten.
        Die Verbindung bleibt bei einem Gerätewechsel erhalten. Neu zugeordnete Geräte
        können sie automatisch nutzen.
      </Hint>
      <div aria-live="polite">
        {connection.isLoading ? <InlineLoading description="Verbindung wird geprüft …" /> : connection.isError ? (
          <Callout kind="error" title="Die Spotify-Verbindung konnte nicht geprüft werden. Bitte versuchen Sie es erneut." />
        ) : !connection.currentData?.configured ? (
          <Callout kind="info" title="Spotify muss zunächst auf dem Server eingerichtet werden." />
        ) : (
          <>
            <p>{connection.currentData.connected ? "Spotify ist für diesen Patienten verbunden." : "Es ist noch kein Spotify-Konto verbunden."}</p>
            <Button type="button" onClick={() => void connect()} disabled={connectState.isLoading || disconnectState.isLoading}>
              {connection.currentData.connected ? "Spotify-Konto wechseln" : "Spotify verbinden"}
            </Button>
            {connection.currentData.connected && (
              <ConfirmAction
                kind="secondary"
                onConfirm={() => void disconnect()}
                disabled={disconnectState.isLoading || connectState.isLoading}
                heading="Spotify-Konto wirklich trennen?"
                confirmLabel="Trennen"
              >
                Verbindung trennen
              </ConfirmAction>
            )}
            <Hint>Die Anmeldung öffnet sich in einem neuen Fenster. Danach können Sie hierher zurückkehren. „Verbindung trennen“ gilt für alle Geräte dieses Patienten.</Hint>
          </>
        )}
        {connectionError && <Callout kind="error" role="alert" title={connectionError} />}
      </div>
      <h3 className={styles.callContactsLabel}>Playlists suchen</h3>
      <Hint>
        Suchen Sie auf Spotify nach einem Namen, Künstler oder Musikstil und
        fügen Sie passende Playlists hinzu. Bestätigen Sie Ihre Auswahl anschließend
        mit „Playlists speichern“.
      </Hint>
      <div className={styles.spotifySearchBar}>
        <TextInput
          id="spotify-playlist-search"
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
              {searchResult.currentData.results.map((result: SpotifyPlaylist & { owner: string }) => {
                const added = playlists.some((entry) => entry.playlistId === result.playlistId);
                return (
                  <Panel as="article" key={result.playlistId} className={`${styles.spotifyPlaylistCard} ${styles.spotifySearchResult}`}>
                    <div>
                      <Anchor href={`https://open.spotify.com/playlist/${result.playlistId}`} target="_blank" rel="noopener noreferrer">{result.name}</Anchor>
                      {result.owner && <p>Von {result.owner}</p>}
                    </div>
                    <Button type="button" kind="secondary" disabled={added || playlists.length >= 24}
                      aria-label={added ? `${result.name} bereits hinzugefügt` : `${result.name} hinzufügen`}
                      onClick={() => addSelectedPlaylist(result)}>
                      {added ? "Hinzugefügt" : "Hinzufügen"}
                    </Button>
                  </Panel>
                );
              })}
            </div>
            <Pagination
              previousLabel="Zurück"
              nextLabel="Weitere Ergebnisse"
              onPrevious={search.offset > 0 ? () => setSearch({ ...search, offset: Math.max(0, search.offset - 10) }) : undefined}
              onNext={searchResult.currentData.nextOffset != null ? () => setSearch({ ...search, offset: searchResult.currentData.nextOffset }) : undefined}
            />
          </>
        )}
      </div>
      {playlists.length >= 24 && <Hint>Es können höchstens 24 Playlists eingerichtet werden.</Hint>}
      <h3 className={styles.callContactsLabel}>Freigegebene Playlists</h3>
      <Hint>
        Suchen Sie oben nach Playlists oder fügen Sie unten einen Spotify-Link ein. Die Reihenfolge hier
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
                id={`spotifysettings-field-1-${playlist.playlistId}`}
                labelText="Anzeigename"
              />
              <p>open.spotify.com/playlist/{playlist.playlistId}</p>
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
          placeholder="Zum Beispiel Lieblingsmusik"
          onChange={(event) => setNewName(event.target.value)}
          id={`spotifysettings-field-2`}
          labelText="Anzeigename"
        />
        <TextInput
          value={newPlaylist}
          placeholder="https://open.spotify.com/playlist/…"
          onChange={(event) => setNewPlaylist(event.target.value)}
          id={`spotifysettings-field-3`}
          labelText="Spotify-Playlist-Link"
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
