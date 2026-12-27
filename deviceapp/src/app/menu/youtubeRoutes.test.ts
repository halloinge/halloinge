import assert from "node:assert/strict";
import test from "node:test";
import {
  playlistFromRouteSegment,
  playlistRouteSegment,
  youtubeParentPath,
  youtubePlaylistPath,
  youtubeRouteFromPathname,
  youtubeVideoPath,
} from "./youtubeRoutes";

const playlists = [
  { playlistId: "PL1234567890", name: "Lieblings Videos" },
  { playlistId: "PLABCDEFGHIJ", name: "Lieblings-Videos" },
  { playlistId: "PLZYXWVUTSRQ", name: "Search" },
];

test("builds readable, unique playlist paths", () => {
  assert.equal(
    youtubePlaylistPath(playlists[0], playlists),
    "/menu/youtube/lieblings-videos",
  );
  assert.equal(
    playlistRouteSegment(playlists[1], playlists),
    "lieblings-videos-2",
  );
  assert.equal(playlistRouteSegment(playlists[2], playlists), "search-playlist");
  assert.equal(
    playlistFromRouteSegment(playlists, "lieblings-videos-2")?.playlistId,
    "PLABCDEFGHIJ",
  );
});

test("parses overview, playlist, and playlist video paths", () => {
  assert.deepEqual(youtubeRouteFromPathname("/menu/youtube/"), {
    kind: "overview",
  });
  assert.deepEqual(
    youtubeRouteFromPathname("/menu/youtube/lieblings-videos"),
    {
      kind: "playlist",
      playlistSegment: "lieblings-videos",
    },
  );
  assert.deepEqual(
    youtubeRouteFromPathname(
      youtubeVideoPath(playlists[0], playlists, "abcdefghijk"),
    ),
    {
      kind: "playlist-video",
      playlistSegment: "lieblings-videos",
      videoId: "abcdefghijk",
    },
  );
});

test("returns the correct parent for each YouTube level", () => {
  assert.equal(
    youtubeParentPath({
      kind: "playlist-video",
      playlistSegment: "lieblings-videos",
      videoId: "abcdefghijk",
    }),
    "/menu/youtube/lieblings-videos",
  );
  assert.equal(
    youtubeParentPath({
      kind: "playlist",
      playlistSegment: "lieblings-videos",
    }),
    "/menu/youtube",
  );
  assert.equal(youtubeParentPath({ kind: "overview" }), "/menu");
});

test("rejects malformed and unvalidated nested paths", () => {
  assert.equal(youtubeRouteFromPathname("/menu/youtube/../../settings"), null);
  assert.equal(
    youtubeRouteFromPathname("/menu/youtube/playlist/too-short"),
    null,
  );
});
