const INITIAL_UPDATE_DELAY_MS = 60_000;
const UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1_000;
const UPDATE_INSTALL_DELAY_MS = 5 * 60 * 1_000;
const UPDATE_INSTALL_RETRY_MS = 60_000;
const UPDATE_MAX_INSTALL_DELAY_MS = 24 * 60 * 60 * 1_000;
const UPDATE_MINIMUM_IDLE_SECONDS = 5 * 60;

function isDisabled(value) {
  return ["0", "false", "off"].includes(value?.trim().toLowerCase());
}

function shouldEnableAutomaticUpdates({
  isPackaged,
  platform = process.platform,
  env = process.env,
}) {
  if (!isPackaged || isDisabled(env.AVATARMEDIKI_AUTO_UPDATE)) return false;
  if (platform === "darwin" || platform === "win32") return true;
  return platform === "linux" && Boolean(env.APPIMAGE?.trim());
}

function unrefTimer(timer) {
  timer?.unref?.();
  return timer;
}

function createAutomaticUpdateController({
  updater,
  isPackaged,
  platform = process.platform,
  env = process.env,
  logger = console,
  initialDelayMs = INITIAL_UPDATE_DELAY_MS,
  checkIntervalMs = UPDATE_CHECK_INTERVAL_MS,
  installDelayMs = UPDATE_INSTALL_DELAY_MS,
  installRetryMs = UPDATE_INSTALL_RETRY_MS,
  maxInstallDelayMs = UPDATE_MAX_INSTALL_DELAY_MS,
  minimumIdleSeconds = UPDATE_MINIMUM_IDLE_SECONDS,
  canInstall = () => true,
  getSystemIdleTime = () => Number.POSITIVE_INFINITY,
  now = Date.now,
  setTimeoutFn = setTimeout,
  clearTimeoutFn = clearTimeout,
  setIntervalFn = globalThis.setInterval,
  clearIntervalFn = globalThis.clearInterval,
}) {
  let started = false;
  let checkInProgress = false;
  let updateDownloaded = false;
  let updateDownloadedAt = null;
  let initialTimer = null;
  let intervalTimer = null;
  let installTimer = null;

  const logError = (message, error) => {
    logger.error(message, error instanceof Error ? error : String(error));
  };

  const runCheck = async () => {
    if (!started || checkInProgress || updateDownloaded) return;
    checkInProgress = true;
    try {
      await updater.checkForUpdates();
    } catch (error) {
      logError("Automatic update check failed.", error);
    } finally {
      checkInProgress = false;
    }
  };

  const handleCheckingForUpdate = () => {
    logger.info("Checking for a Hallo Inge desktop update.");
  };
  const handleUpdateAvailable = (info) => {
    logger.info(`Hallo Inge desktop update ${info?.version || "available"}.`);
  };
  const handleUpdateNotAvailable = () => {
    logger.info("Hallo Inge desktop is up to date.");
  };
  const handleUpdateError = (error) => {
    logError("Automatic desktop update failed.", error);
  };
  const scheduleInstallAttempt = (delayMs) => {
    installTimer = unrefTimer(
      setTimeoutFn(attemptInstall, delayMs),
    );
  };

  const attemptInstall = () => {
    installTimer = null;
    if (!started || !updateDownloaded || updateDownloadedAt === null) return;

    const safeToInstall = (() => {
      try {
        return canInstall();
      } catch (error) {
        logError("Could not determine whether it is safe to install the update.", error);
        return false;
      }
    })();
    const idleSeconds = (() => {
      try {
        return getSystemIdleTime();
      } catch (error) {
        logError("Could not determine desktop idle time.", error);
        return 0;
      }
    })();
    const maximumDelayReached = now() - updateDownloadedAt >= maxInstallDelayMs;

    if (
      safeToInstall &&
      (idleSeconds >= minimumIdleSeconds || maximumDelayReached)
    ) {
      logger.info("Installing the downloaded Hallo Inge desktop update.");
      try {
        updater.quitAndInstall(true, true);
      } catch (error) {
        logError("Could not start the automatic desktop update installer.", error);
        scheduleInstallAttempt(installRetryMs);
      }
      return;
    }

    logger.info("Deferring the desktop update until the device is idle.");
    scheduleInstallAttempt(installRetryMs);
  };

  const handleUpdateDownloaded = (info) => {
    if (updateDownloaded) return;
    updateDownloaded = true;
    updateDownloadedAt = now();
    logger.info(
      `Hallo Inge desktop update ${info?.version || "downloaded"}; waiting for an idle period before automatic installation.`,
    );
    installTimer = unrefTimer(
      setTimeoutFn(() => {
        installTimer = null;
        attemptInstall();
      }, installDelayMs),
    );
  };

  const listeners = [
    ["checking-for-update", handleCheckingForUpdate],
    ["update-available", handleUpdateAvailable],
    ["update-not-available", handleUpdateNotAvailable],
    ["update-downloaded", handleUpdateDownloaded],
    ["error", handleUpdateError],
  ];

  function start() {
    if (started) return true;
    if (!shouldEnableAutomaticUpdates({ isPackaged, platform, env })) {
      logger.info(
        "Automatic desktop updates are disabled for this launch or package format.",
      );
      return false;
    }

    started = true;
    updater.logger = logger;
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = true;
    updater.allowDowngrade = false;
    updater.allowPrerelease = false;
    updater.disableWebInstaller = true;
    for (const [event, listener] of listeners) updater.on(event, listener);

    initialTimer = unrefTimer(setTimeoutFn(runCheck, initialDelayMs));
    intervalTimer = unrefTimer(setIntervalFn(runCheck, checkIntervalMs));
    return true;
  }

  function stop() {
    if (!started) return;
    started = false;
    if (initialTimer) clearTimeoutFn(initialTimer);
    if (intervalTimer) clearIntervalFn(intervalTimer);
    if (installTimer) clearTimeoutFn(installTimer);
    initialTimer = null;
    intervalTimer = null;
    installTimer = null;
    updateDownloadedAt = null;
    for (const [event, listener] of listeners) {
      updater.removeListener(event, listener);
    }
  }

  return { runCheck, start, stop };
}

module.exports = {
  INITIAL_UPDATE_DELAY_MS,
  UPDATE_CHECK_INTERVAL_MS,
  UPDATE_INSTALL_DELAY_MS,
  UPDATE_INSTALL_RETRY_MS,
  UPDATE_MAX_INSTALL_DELAY_MS,
  UPDATE_MINIMUM_IDLE_SECONDS,
  createAutomaticUpdateController,
  shouldEnableAutomaticUpdates,
};
