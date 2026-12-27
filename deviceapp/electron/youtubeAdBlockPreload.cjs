/* global window */

const { ipcRenderer } = require("electron");

const INJECT_COSMETIC_FILTERS_CHANNEL =
  "avatarmediki:youtube-adblocker:inject-cosmetic-filters";

function isYouTubeFrame() {
  const hostname = window.location.hostname.toLowerCase();
  return (
    hostname === "youtube.com" ||
    hostname.endsWith(".youtube.com") ||
    hostname === "youtube-nocookie.com" ||
    hostname.endsWith(".youtube-nocookie.com")
  );
}

if (isYouTubeFrame()) {
  const inject = (phase) =>
    ipcRenderer
      .invoke(INJECT_COSMETIC_FILTERS_CHANNEL, window.location.href, phase)
      .catch(() => undefined);

  void inject("start");
  window.addEventListener("DOMContentLoaded", () => void inject("dom-ready"), {
    once: true,
    passive: true,
  });
}
