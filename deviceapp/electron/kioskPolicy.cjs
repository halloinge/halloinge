const WINDOWED_FLAG = "--windowed";

function shouldStartFullscreen({ env = process.env, argv = process.argv } = {}) {
  if (argv.includes(WINDOWED_FLAG)) return false;
  const configured = (
    env.AVATARMEDIKI_FULLSCREEN ?? env.AVATARMEDIKI_KIOSK
  )
    ?.trim()
    .toLowerCase();
  if (configured === "false" || configured === "0") return false;
  return true;
}

function createFlexibleWindowOptions(startFullscreen) {
  return {
    closable: true,
    fullscreen: Boolean(startFullscreen),
    fullscreenable: true,
    kiosk: false,
    maximizable: true,
    minimizable: true,
    resizable: true,
  };
}

function normalizedKey(input) {
  return typeof input?.key === "string" ? input.key.toLowerCase() : "";
}

function isStartupWindowModeInput(input) {
  if (input?.type !== "keyDown") return false;
  if (input.alt || input.control || input.meta) return false;
  return input.code === "KeyX" || normalizedKey(input) === "x";
}

function isMacQuitInput(input) {
  if (input?.type !== "keyDown") return false;
  return (
    input.meta === true &&
    !input.alt &&
    !input.control &&
    !input.shift &&
    normalizedKey(input) === "q"
  );
}

// The kiosk still suppresses system shortcuts. Only these navigation
// actions may be relayed to the device app when Electron owns the key.
function deviceNavigationKey(input, source) {
  if (input?.type !== "keyDown" || input.alt || input.control || input.meta || input.shift || input.isComposing) return;
  const key = normalizedKey(input);
  if (["escape", "menu", "contextmenu", "browserback"].includes(key)) return "Escape";
  if (source !== "news") return;
  if (key === "arrowleft") return "ArrowLeft";
  if (key === "arrowright") return "ArrowRight";
  if (key === "enter" || key === "select") return "Enter";
}

function isBlockedKioskInput(input) {
  if (input?.type !== "keyDown") return false;
  const key = normalizedKey(input);

  if (
    [
      "browserback",
      "browserforward",
      "browserrefresh",
      "contextmenu",
      "escape",
      "f5",
      "f11",
      "f12",
    ].includes(key)
  ) {
    return true;
  }
  if (input.alt && ["arrowleft", "arrowright", "f4", " "].includes(key)) {
    return true;
  }
  if (input.shift && key === "f10") return true;
  if (
    input.meta &&
    ["h", "l", "m", "p", "q", "r", "s", "u", "w"].includes(key)
  ) {
    return true;
  }
  if (input.meta && input.alt && ["c", "i", "j", "u"].includes(key)) {
    return true;
  }
  if (input.control && ["l", "p", "r", "s", "u", "w"].includes(key)) {
    return true;
  }
  if (input.control && input.shift && ["c", "i", "j"].includes(key)) {
    return true;
  }
  return false;
}

function isRecoveryCameraAllowed({ permission, details = {}, sender, contents, recoveryUrl }) {
  return permission === "media" && (!sender || sender === contents) &&
    contents.getURL() === recoveryUrl && details.isMainFrame !== false &&
    (!details.requestingUrl || details.requestingUrl === recoveryUrl) &&
    details.mediaType !== "audio" && (details.mediaTypes || []).every(type => type === "video");
}

module.exports = {
  isRecoveryCameraAllowed,
  WINDOWED_FLAG,
  createFlexibleWindowOptions,
  deviceNavigationKey,
  isBlockedKioskInput,
  isMacQuitInput,
  isStartupWindowModeInput,
  shouldStartFullscreen,
};
