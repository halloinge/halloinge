const assert = require("node:assert/strict");
const test = require("node:test");
const { FiltersEngine, Request } = require("@ghostery/adblocker");
const {
  FALLBACK_FILTERS,
  INJECT_COSMETIC_FILTERS_CHANNEL,
  cosmeticStyleInjection,
  enableBlockerInSession,
  initializeYouTubeAdBlocking,
  isYouTubeRequest,
  isYouTubeUrl,
  shouldEnableYouTubeAdBlocking,
} = require("./youtubeAdBlocking.cjs");

test("recognizes only YouTube and privacy-enhanced YouTube URLs", () => {
  assert.equal(isYouTubeUrl("https://www.youtube.com/embed/abcdefghijk"), true);
  assert.equal(
    isYouTubeUrl("https://www.youtube-nocookie.com/embed/abcdefghijk"),
    true,
  );
  assert.equal(isYouTubeUrl("https://youtube.com.evil.example/"), false);
  assert.equal(isYouTubeUrl("https://example.com/youtube.com"), false);
  assert.equal(isYouTubeUrl("not a URL"), false);
});

test("recognizes requests targeting or originating from a YouTube frame", () => {
  assert.equal(
    isYouTubeRequest({ url: "https://www.youtube-nocookie.com/embed/id" }),
    true,
  );
  assert.equal(
    isYouTubeRequest({
      url: "https://googleads.g.doubleclick.net/pagead/id",
      referrer: "https://www.youtube-nocookie.com/embed/id",
    }),
    true,
  );
  assert.equal(
    isYouTubeRequest({
      url: "https://example.com/content.js",
      frame: { url: "https://www.youtube.com/embed/id" },
    }),
    true,
  );
  assert.equal(
    isYouTubeRequest({
      url: "https://example.com/content.js",
      referrer: "https://omat.example/menu/youtube",
    }),
    false,
  );
});

test("the bundled fallback blocks common YouTube advertising endpoints", () => {
  const blocker = FiltersEngine.parse(FALLBACK_FILTERS);
  for (const url of [
    "https://www.youtube.com/pagead/interaction/?ai=test",
    "https://googleads.g.doubleclick.net/pagead/id",
  ]) {
    const { match } = blocker.match(
      Request.fromRawDetails({
        sourceUrl: "https://www.youtube-nocookie.com/embed/abcdefghijk",
        type: "xhr",
        url,
      }),
    );
    assert.equal(match, true, url);
  }
});

test("enables ad blocking by default and accepts explicit opt-out values", () => {
  assert.equal(shouldEnableYouTubeAdBlocking({}), true);
  for (const value of ["0", "false", "NO", " off "]) {
    assert.equal(
      shouldEnableYouTubeAdBlocking({
        AVATARMEDIKI_YOUTUBE_AD_BLOCKING: value,
      }),
      false,
    );
  }
  assert.equal(
    shouldEnableYouTubeAdBlocking({
      AVATARMEDIKI_YOUTUBE_AD_BLOCKING: "true",
    }),
    true,
  );
});

test("limits network and cosmetic filtering to YouTube frames", async () => {
  const listeners = {};
  const ipcHandlers = new Map();
  const matches = [];
  const scripts = [];
  const blocker = {
    config: { guessRequestTypeFromUrl: false },
    getCSPDirectives() {
      return undefined;
    },
    getCosmeticsFilters() {
      return {
        active: true,
        scripts: ["window.filtered = true"],
        styles: ".ad { display: none; }",
      };
    },
    match(request) {
      matches.push(request.url);
      return { match: true };
    },
  };
  const deviceSession = {
    registerPreloadScript(options) {
      assert.equal(options.type, "frame");
      assert.match(options.filePath, /youtubeAdBlockPreload\.cjs$/);
      return "preload-id";
    },
    webRequest: {
      onBeforeRequest(_filter, listener) {
        listeners.beforeRequest = listener;
      },
      onHeadersReceived(_filter, listener) {
        listeners.headersReceived = listener;
      },
    },
  };
  const ipcMain = {
    handle(channel, handler) {
      ipcHandlers.set(channel, handler);
    },
  };

  assert.deepEqual(
    enableBlockerInSession({ blocker, deviceSession, ipcMain }),
    { preloadScriptId: "preload-id" },
  );

  let response;
  listeners.beforeRequest(
    {
      id: 1,
      resourceType: "script",
      url: "https://ads.example/ad.js",
      referrer: "https://omat.example/",
    },
    (value) => {
      response = value;
    },
  );
  assert.deepEqual(response, {});
  assert.deepEqual(matches, []);

  listeners.beforeRequest(
    {
      id: 2,
      resourceType: "script",
      url: "https://ads.example/ad.js",
      referrer: "https://www.youtube-nocookie.com/embed/id",
    },
    (value) => {
      response = value;
    },
  );
  assert.deepEqual(response, { cancel: true });
  assert.deepEqual(matches, ["https://ads.example/ad.js"]);

  const inject = ipcHandlers.get(INJECT_COSMETIC_FILTERS_CHANNEL);
  await inject(
    {
      senderFrame: {
        executeJavaScript(script) {
          scripts.push(script);
          return Promise.resolve();
        },
      },
    },
    "https://omat.example/menu/youtube",
    "start",
  );
  assert.deepEqual(scripts, []);

  await inject(
    {
      senderFrame: {
        executeJavaScript(script) {
          scripts.push(script);
          return Promise.resolve();
        },
      },
    },
    "https://www.youtube-nocookie.com/embed/id",
    "start",
  );
  assert.equal(scripts.length, 2);
  assert.match(scripts[0], /\.ad \{ display: none; \}/);
  assert.equal(scripts[1], "window.filtered = true");

  await inject(
    {
      senderFrame: {
        executeJavaScript(script) {
          scripts.push(script);
          return Promise.resolve();
        },
      },
    },
    "https://www.youtube-nocookie.com/embed/id",
    "dom-ready",
  );
  assert.equal(scripts.length, 3);
  assert.match(scripts[2], /\.ad \{ display: none; \}/);
});

test("escapes cosmetic CSS before injecting it into the YouTube frame", () => {
  const script = cosmeticStyleInjection('</style><script>alert("x")</script>');
  assert.doesNotMatch(script, /style\.textContent = <\/style>/);
  assert.match(script, /style\.textContent = "\\u003c\/style>/);
  assert.doesNotThrow(() => new Function(script));
});

test("uses the built-in filters when the first maintained-list download fails", async () => {
  const registered = [];
  const fallbackBlocker = {
    config: {},
    getCSPDirectives() {
      return undefined;
    },
    getCosmeticsFilters() {
      return { active: true, scripts: [], styles: "" };
    },
    match() {
      return { match: false };
    },
  };
  const blockerClass = {
    deserialize() {
      throw new Error("no cache");
    },
    fromPrebuiltAdsOnly() {
      throw new Error("offline");
    },
    parse(filters) {
      assert.match(filters, /youtube\.com\/pagead/);
      return fallbackBlocker;
    },
  };
  const deviceSession = {
    registerPreloadScript() {
      registered.push("preload");
      return "preload-id";
    },
    webRequest: {
      onBeforeRequest() {
        registered.push("before-request");
      },
      onHeadersReceived() {
        registered.push("headers-received");
      },
    },
  };
  const ipcMain = {
    handle() {
      registered.push("ipc");
    },
  };
  const fsImpl = {
    readFile() {
      return Promise.reject(new Error("missing"));
    },
    stat() {
      return Promise.reject(new Error("missing"));
    },
  };
  const logger = { info() {}, warn() {} };

  const result = await initializeYouTubeAdBlocking({
    blockerClass,
    cacheDirectory: "/tmp/avatarmediki-test",
    deviceSession,
    fetchImpl: async () => {
      throw new Error("offline");
    },
    fsImpl,
    ipcMain,
    logger,
  });

  assert.deepEqual(result, { enabled: true, source: "fallback" });
  assert.deepEqual(registered, [
    "preload",
    "ipc",
    "before-request",
    "headers-received",
  ]);
});
