const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const test = require("node:test");
const {
  createAutomaticUpdateController,
  shouldEnableAutomaticUpdates,
} = require("./automaticUpdates.cjs");

class FakeUpdater extends EventEmitter {
  checks = 0;
  installs = [];

  async checkForUpdates() {
    this.checks += 1;
  }

  quitAndInstall(...arguments_) {
    this.installs.push(arguments_);
  }
}

function createTimers() {
  const timeouts = [];
  const intervals = [];
  const timer = (callback, milliseconds) => {
    const value = { callback, milliseconds, unref() {} };
    timeouts.push(value);
    return value;
  };
  const interval = (callback, milliseconds) => {
    const value = { callback, milliseconds, unref() {} };
    intervals.push(value);
    return value;
  };
  return { interval, intervals, timer, timeouts };
}

const logger = {
  error() {},
  info() {},
};

test("enables unattended updates only for supported installed packages", () => {
  assert.equal(
    shouldEnableAutomaticUpdates({
      isPackaged: true,
      platform: "darwin",
      env: {},
    }),
    true,
  );
  assert.equal(
    shouldEnableAutomaticUpdates({
      isPackaged: true,
      platform: "win32",
      env: {},
    }),
    true,
  );
  assert.equal(
    shouldEnableAutomaticUpdates({
      isPackaged: true,
      platform: "linux",
      env: { APPIMAGE: "/opt/AvatarMediKi.AppImage" },
    }),
    true,
  );
  assert.equal(
    shouldEnableAutomaticUpdates({
      isPackaged: true,
      platform: "linux",
      env: {},
    }),
    false,
  );
  assert.equal(
    shouldEnableAutomaticUpdates({
      isPackaged: false,
      platform: "darwin",
      env: {},
    }),
    false,
  );
  assert.equal(
    shouldEnableAutomaticUpdates({
      isPackaged: true,
      platform: "darwin",
      env: { AVATARMEDIKI_AUTO_UPDATE: "false" },
    }),
    false,
  );
});

test("checks periodically and installs a downloaded update while idle", async () => {
  const updater = new FakeUpdater();
  const timers = createTimers();
  const controller = createAutomaticUpdateController({
    updater,
    isPackaged: true,
    platform: "win32",
    env: {},
    logger,
    initialDelayMs: 10,
    checkIntervalMs: 20,
    installDelayMs: 30,
    getSystemIdleTime: () => 300,
    setTimeoutFn: timers.timer,
    clearTimeoutFn() {},
    setIntervalFn: timers.interval,
    clearIntervalFn() {},
  });

  assert.equal(controller.start(), true);
  assert.equal(updater.autoDownload, true);
  assert.equal(updater.autoInstallOnAppQuit, true);
  assert.equal(updater.allowDowngrade, false);
  assert.equal(updater.allowPrerelease, false);
  assert.equal(updater.disableWebInstaller, true);
  assert.equal(timers.timeouts[0]?.milliseconds, 10);
  assert.equal(timers.intervals[0]?.milliseconds, 20);

  await timers.timeouts[0]?.callback();
  assert.equal(updater.checks, 1);

  updater.emit("update-downloaded", { version: "1.2.3" });
  assert.equal(timers.timeouts[1]?.milliseconds, 30);
  timers.timeouts[1]?.callback();
  assert.deepEqual(updater.installs, [[true, true]]);
});

test("defers installation during activity and retries without user input", () => {
  const updater = new FakeUpdater();
  const timers = createTimers();
  let safeToInstall = false;
  let idleSeconds = 0;
  const controller = createAutomaticUpdateController({
    updater,
    isPackaged: true,
    platform: "darwin",
    env: {},
    logger,
    installDelayMs: 30,
    installRetryMs: 40,
    canInstall: () => safeToInstall,
    getSystemIdleTime: () => idleSeconds,
    setTimeoutFn: timers.timer,
    clearTimeoutFn() {},
    setIntervalFn: timers.interval,
    clearIntervalFn() {},
  });

  controller.start();
  updater.emit("update-downloaded", { version: "1.2.3" });
  timers.timeouts[1]?.callback();
  assert.equal(timers.timeouts[2]?.milliseconds, 40);
  assert.deepEqual(updater.installs, []);

  safeToInstall = true;
  idleSeconds = 300;
  timers.timeouts[2]?.callback();
  assert.deepEqual(updater.installs, [[true, true]]);
});

test("installs after the maximum delay once protected activity has ended", () => {
  const updater = new FakeUpdater();
  const timers = createTimers();
  let currentTime = 1_000;
  const controller = createAutomaticUpdateController({
    updater,
    isPackaged: true,
    platform: "win32",
    env: {},
    logger,
    installDelayMs: 30,
    installRetryMs: 40,
    maxInstallDelayMs: 100,
    canInstall: () => true,
    getSystemIdleTime: () => 0,
    now: () => currentTime,
    setTimeoutFn: timers.timer,
    clearTimeoutFn() {},
    setIntervalFn: timers.interval,
    clearIntervalFn() {},
  });

  controller.start();
  updater.emit("update-downloaded", { version: "1.2.3" });
  timers.timeouts[1]?.callback();
  assert.deepEqual(updater.installs, []);

  currentTime += 100;
  timers.timeouts[2]?.callback();
  assert.deepEqual(updater.installs, [[true, true]]);
});

test("does not schedule checks for development or Linux deb packages", () => {
  const updater = new FakeUpdater();
  const timers = createTimers();
  const controller = createAutomaticUpdateController({
    updater,
    isPackaged: true,
    platform: "linux",
    env: {},
    logger,
    setTimeoutFn: timers.timer,
    clearTimeoutFn() {},
    setIntervalFn: timers.interval,
    clearIntervalFn() {},
  });

  assert.equal(controller.start(), false);
  assert.equal(timers.timeouts.length, 0);
  assert.equal(timers.intervals.length, 0);
});
