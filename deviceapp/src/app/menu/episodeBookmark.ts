type Bookmark = { videoId: string; seconds: number };
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const LIMIT = 20;

// The first item is the most recently watched, unfinished episode. Keep the
// older positions too, so trying a new release never resets the previous one.
function bookmarks(raw: string | null): Bookmark[] {
  try {
    const data = JSON.parse(raw || "null");
    return (Array.isArray(data) ? data.slice(0, LIMIT) : [data]).flatMap(value =>
      typeof value?.videoId === "string" && VIDEO_ID.test(value.videoId) &&
      Number.isFinite(value.seconds) && value.seconds >= 3 && value.seconds <= 86400
        ? [{ videoId: value.videoId, seconds: Math.floor(value.seconds) }] : []);
  } catch { return []; }
}

export function parseBookmark(raw: string | null, videoId?: string): Bookmark | null {
  return bookmarks(raw).find(item => !videoId || item.videoId === videoId) ?? null;
}

export function readBookmark(key: string, videoId?: string) {
  try { return key ? parseBookmark(localStorage.getItem(key), videoId) : null; }
  catch { return null; }
}

export function rememberEpisode(key: string, videoId: string, seconds: number, duration: number) {
  if (!key || !VIDEO_ID.test(videoId) || !Number.isFinite(seconds) ||
      !Number.isFinite(duration) || duration <= 0 || seconds < 0 || seconds > 86400) return;
  try {
    const items = bookmarks(localStorage.getItem(key)).filter(item => item.videoId !== videoId);
    if (seconds < duration - 3) {
      if (seconds < 3) return;
      items.unshift({ videoId, seconds: Math.floor(seconds) });
    }
    if (items.length) localStorage.setItem(key, JSON.stringify(items.slice(0, LIMIT)));
    else localStorage.removeItem(key);
  } catch { /* Playback is independent of persistent storage. */ }
}
