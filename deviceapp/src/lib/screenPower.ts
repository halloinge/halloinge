export type ScreenPowerState = { off: boolean; busy: boolean; error: string | null };
type PowerBridge = Pick<NonNullable<AvatarMedikiShell["power"]>, "get" | "setScreenOff">;

/** Serializes sleep/wake so a late off acknowledgement cannot undo a tap. */
export function createScreenPowerController(power: PowerBridge | undefined, changed: (state: ScreenPowerState) => void) {
  let desired = false;
  let version = 0;
  let nativeUsed = false;
  let disposed = false;
  let queue = Promise.resolve();
  let state: ScreenPowerState = { off: false, busy: false, error: null };
  const publish = (next: ScreenPowerState) => { state = next; if (!disposed) changed(state); };

  function setOff(off: boolean): Promise<void> {
    desired = off;
    const request = ++version;
    publish({ off: off || state.off, busy: true, error: null });
    queue = queue.then(async () => {
      if (request !== version) return;
      try {
        const native = power?.setScreenOff ? await power.get() : null;
        if (request !== version) return;
        // Older kiosks and browsers use the black touch surface. Never use
        // system suspend: capture, audio and network connections must keep running.
        if (power?.setScreenOff && (native?.touchWakeAvailable && (native.screenOffAvailable || native.screenOff) || nativeUsed)) {
          nativeUsed = true;
          await power.setScreenOff(off);
        }
        if (request === version) publish({ off, busy: false, error: null });
      } catch {
        if (request !== version) return;
        if (off && nativeUsed) {
          try { await power?.setScreenOff?.(false); } catch { /* Native recovery remains available. */ }
        }
        desired = false;
        publish({ off: false, busy: false, error: "Der Bildschirm konnte nicht umgeschaltet werden. Bitte erneut versuchen." });
      }
    });
    return queue;
  }

  async function sync() {
    if (disposed || state.busy || !power?.setScreenOff) return;
    const request = version;
    try {
      const native = await power.get();
      if (disposed || request !== version || !native.touchWakeAvailable) return;
      if (native.screenOff) {
        nativeUsed = true;
        desired = true;
        publish({ off: true, busy: false, error: null });
      } else if (nativeUsed && desired) {
        desired = false;
        publish({ off: false, busy: false, error: null });
      }
    } catch { /* A restarting helper recovers its own saved backlight. */ }
  }

  return {
    setOff, sync,
    getState: () => state,
    // Reload/unmount must not leave a backlight-off command in flight.
    dispose: () => { disposed = true; return setOff(false); },
  };
}
