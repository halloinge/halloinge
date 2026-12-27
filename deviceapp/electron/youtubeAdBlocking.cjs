const fs = require("node:fs/promises");
const path = require("node:path");
const { FiltersEngine, Request } = require("@ghostery/adblocker");

const CACHE_FILE_NAME = "youtube-adblocker-v1.bin";
const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const FILTER_FETCH_TIMEOUT_MS = 10_000;
const INJECT_COSMETIC_FILTERS_CHANNEL =
  "avatarmediki:youtube-adblocker:inject-cosmetic-filters";
const STYLE_ELEMENT_ID = "avatarmediki-youtube-adblocker-styles";

// This small local list keeps the most common ad endpoints blocked if the
// maintained lists cannot be downloaded on the first start. The fetched
// EasyList/uBlock-compatible engine remains the primary implementation.
const FALLBACK_FILTERS = `
||doubleclick.net^$domain=youtube.com|youtube-nocookie.com
||googlesyndication.com^$domain=youtube.com|youtube-nocookie.com
||googleadservices.com^$domain=youtube.com|youtube-nocookie.com
||youtube.com/pagead/
||youtube.com/youtubei/v1/player/ad_break
||youtube.com/get_midroll_
||youtube.com/ptracking
`;

function isYouTubeUrl(value) {
  try {
    const hostname = new URL(value).hostname.toLowerCase();
    return (
      hostname === "youtube.com" ||
      hostname.endsWith(".youtube.com") ||
      hostname === "youtube-nocookie.com" ||
      hostname.endsWith(".youtube-nocookie.com")
    );
  } catch {
    return false;
  }
}

function isYouTubeRequest(details) {
  return [details?.url, details?.referrer, details?.frame?.url].some((value) =>
    isYouTubeUrl(value),
  );
}

function shouldEnableYouTubeAdBlocking(env = process.env) {
  const value = env.AVATARMEDIKI_YOUTUBE_AD_BLOCKING?.trim().toLowerCase();
  return !["0", "false", "no", "off"].includes(value);
}

function requestFromElectronDetails(details) {
  return Request.fromRawDetails({
    requestId: `${details.id}`,
    sourceUrl: details.referrer || details.frame?.url || "",
    ...(details.webContentsId ? { tabId: details.webContentsId } : {}),
    type: details.resourceType || "other",
    url: details.url,
  });
}

function youtubeDomainFromUrl(value) {
  const hostname = new URL(value).hostname.toLowerCase();
  return hostname.endsWith("youtube-nocookie.com")
    ? "youtube-nocookie.com"
    : "youtube.com";
}

function cosmeticStyleInjection(styles) {
  const serializedStyles = JSON.stringify(styles).replaceAll("<", "\\u003c");
  return `(() => {
    const styleId = ${JSON.stringify(STYLE_ELEMENT_ID)};
    let style = document.getElementById(styleId);
    if (!style) {
      style = document.createElement("style");
      style.id = styleId;
      (document.head || document.documentElement).appendChild(style);
    }
    style.textContent = ${serializedStyles};
  })()`;
}

async function injectYouTubeCosmeticFilters(blocker, event, url, phase) {
  if (!isYouTubeUrl(url) || !event.senderFrame) return;

  const parsedUrl = new URL(url);
  const { active, scripts, styles } = blocker.getCosmeticsFilters({
    domain: youtubeDomainFromUrl(url),
    hostname: parsedUrl.hostname,
    url,
    getBaseRules: true,
    getInjectionRules: true,
    getExtendedRules: false,
    getRulesFromHostname: true,
    getRulesFromDOM: false,
  });
  if (active === false) return;

  if (styles.length > 0) {
    await event.senderFrame
      .executeJavaScript(cosmeticStyleInjection(styles), true)
      .catch(() => undefined);
  }
  if (phase !== "dom-ready") {
    for (const script of scripts) {
      await event.senderFrame
        .executeJavaScript(script, true)
        .catch(() => undefined);
    }
  }
}

function enableBlockerInSession({ blocker, deviceSession, ipcMain }) {
  const preloadScriptId = deviceSession.registerPreloadScript({
    type: "frame",
    filePath: require.resolve("./youtubeAdBlockPreload.cjs"),
  });

  ipcMain.handle(
    INJECT_COSMETIC_FILTERS_CHANNEL,
    (event, url, phase) =>
      injectYouTubeCosmeticFilters(blocker, event, url, phase),
  );

  deviceSession.webRequest.onBeforeRequest(
    { urls: ["<all_urls>"] },
    (details, callback) => {
      if (!isYouTubeRequest(details) || details.resourceType === "mainFrame") {
        callback({});
        return;
      }

      const request = requestFromElectronDetails(details);
      if (blocker.config.guessRequestTypeFromUrl && request.type === "other") {
        request.guessTypeOfRequest();
      }
      const { match, redirect } = blocker.match(request);
      if (redirect) callback({ redirectURL: redirect.dataUrl });
      else if (match) callback({ cancel: true });
      else callback({});
    },
  );

  deviceSession.webRequest.onHeadersReceived(
    { urls: ["<all_urls>"] },
    (details, callback) => {
      if (
        !isYouTubeRequest(details) ||
        !["mainFrame", "subFrame"].includes(details.resourceType)
      ) {
        callback({});
        return;
      }

      const directives = blocker.getCSPDirectives(
        requestFromElectronDetails(details),
      );
      if (!directives) {
        callback({});
        return;
      }

      const responseHeaders = { ...(details.responseHeaders || {}) };
      const policies = directives.split(";").map((value) => value.trim());
      for (const [name, values] of Object.entries(responseHeaders)) {
        if (name.toLowerCase() !== "content-security-policy") continue;
        policies.push(...values);
        delete responseHeaders[name];
      }
      responseHeaders["content-security-policy"] = [policies.join(";")];
      callback({ responseHeaders });
    },
  );

  return { preloadScriptId };
}

async function readCachedBlocker(cachePath, now, blockerClass, fsImpl) {
  try {
    const [buffer, stats] = await Promise.all([
      fsImpl.readFile(cachePath),
      fsImpl.stat(cachePath),
    ]);
    return {
      blocker: blockerClass.deserialize(buffer),
      fresh: now() - stats.mtimeMs < CACHE_MAX_AGE_MS,
    };
  } catch {
    return null;
  }
}

async function downloadBlocker(fetchImpl, blockerClass) {
  const abortController = new AbortController();
  const timeout = setTimeout(
    () => abortController.abort(),
    FILTER_FETCH_TIMEOUT_MS,
  );
  timeout.unref?.();

  try {
    return await blockerClass.fromPrebuiltAdsOnly(async (url) => {
      const response = await fetchImpl(url, {
        signal: abortController.signal,
      });
      if (!response.ok) {
        throw new Error(`Filter download failed with HTTP ${response.status}.`);
      }
      return response;
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function saveBlocker(blocker, cachePath, fsImpl) {
  await fsImpl.mkdir(path.dirname(cachePath), { recursive: true });
  await fsImpl.writeFile(cachePath, blocker.serialize());
}

async function refreshBlockerCache({
  blockerClass,
  cachePath,
  fetchImpl,
  fsImpl,
  logger,
}) {
  try {
    const blocker = await downloadBlocker(fetchImpl, blockerClass);
    await saveBlocker(blocker, cachePath, fsImpl);
    logger.info("YouTube ad-blocking filters were refreshed.");
  } catch (error) {
    logger.warn("Could not refresh YouTube ad-blocking filters:", error);
  }
}

async function initializeYouTubeAdBlocking({
  cacheDirectory,
  deviceSession,
  ipcMain,
  blockerClass = FiltersEngine,
  env = process.env,
  fetchImpl = fetch,
  fsImpl = fs,
  logger = console,
  now = Date.now,
}) {
  if (!shouldEnableYouTubeAdBlocking(env)) {
    logger.info("YouTube ad blocking is disabled for this launch.");
    return { enabled: false, source: "disabled" };
  }

  const cachePath = path.join(cacheDirectory, CACHE_FILE_NAME);
  const cached = await readCachedBlocker(
    cachePath,
    now,
    blockerClass,
    fsImpl,
  );
  let blocker;
  let source;

  if (cached) {
    blocker = cached.blocker;
    source = cached.fresh ? "cache" : "stale-cache";
    if (!cached.fresh) {
      void refreshBlockerCache({
        blockerClass,
        cachePath,
        fetchImpl,
        fsImpl,
        logger,
      });
    }
  } else {
    try {
      blocker = await downloadBlocker(fetchImpl, blockerClass);
      source = "network";
      await saveBlocker(blocker, cachePath, fsImpl).catch((error) => {
        logger.warn("Could not cache YouTube ad-blocking filters:", error);
      });
    } catch (error) {
      logger.warn(
        "Could not download YouTube ad-blocking filters; using the built-in fallback:",
        error,
      );
      blocker = blockerClass.parse(FALLBACK_FILTERS);
      source = "fallback";
    }
  }

  enableBlockerInSession({ blocker, deviceSession, ipcMain });
  logger.info(`YouTube ad blocking is active (${source}).`);
  return { enabled: true, source };
}

module.exports = {
  INJECT_COSMETIC_FILTERS_CHANNEL,
  FALLBACK_FILTERS,
  cosmeticStyleInjection,
  enableBlockerInSession,
  initializeYouTubeAdBlocking,
  isYouTubeRequest,
  isYouTubeUrl,
  shouldEnableYouTubeAdBlocking,
};
