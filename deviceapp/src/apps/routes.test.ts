/// <reference types="node" />
import assert from "node:assert/strict";
import test from "node:test";
import { MAIN_MENU_APP_IDS, MAIN_MENU_APP_VOICE_VIEWS } from "@/components/MainMenu/mainMenuApps";
import { navigationTarget } from "@/components/DeviceVoiceAssistant";
import { appIdForView, appTarget, mainMenuPath, mainMenuViewFromPath } from "./routes";

test("each bundled app round-trips through its original path and voice target", () => {
  for (const id of MAIN_MENU_APP_IDS) {
    const view = appTarget(id);
    assert.equal(appIdForView(view), id);
    assert.equal(mainMenuViewFromPath(mainMenuPath(view) + "/"), view);
    assert.equal(mainMenuViewFromPath(navigationTarget(MAIN_MENU_APP_VOICE_VIEWS[id]).path), view);
  }
  assert.equal(mainMenuViewFromPath("/menu/assistant"), null);
  assert.equal(mainMenuViewFromPath("/menu/medication-intake"), null);
  assert.equal(mainMenuViewFromPath("/menu/movement/gait"), "gait");
  assert.equal(mainMenuViewFromPath("/menu/movement/coach"), "movement");
  for (const view of ["radio-play", "music-making-play", "spotify-play"] as const) {
    assert.equal(mainMenuViewFromPath(mainMenuPath(view)), view);
    assert.equal(appIdForView(view), view.slice(0, -5));
  }
  assert.equal(mainMenuViewFromPath("/menu/youtube/search/abcdefghijk"), "youtube-play");
});

test("installed app routes cannot select built-ins or arbitrary URLs", () => {
  for (const id of ["community.einkaufsliste", "private.de.leipzig-1", "official.erzaehlkarten"]) {
    assert.equal(mainMenuViewFromPath("/menu/apps/" + id), "apps/" + id);
  }
  for (const id of ["", "clock", "settings", "private.__proto__", "official.x/other", "private.x%2F..", "https://example.org"]) {
    assert.equal(mainMenuViewFromPath("/menu/apps/" + id), null);
  }
});
