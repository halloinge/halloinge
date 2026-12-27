/** Keep the persisted native setting aligned with the Companion preference. */
export function syncPowerButtonMode(
  mode: unknown,
  power: { get: () => Promise<NativePowerState>; setMode: (mode: "suspend" | "screen-off") => Promise<NativePowerState> } | undefined,
  intervalMs = 15_000,
) {
  if (!power || (mode !== "suspend" && mode !== "screen-off")) return () => {};
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function apply() {
    try {
      const state = await power!.get();
      if (!cancelled && state.available && state.mode !== mode &&
          (mode !== "screen-off" || state.screenOffAvailable)) {
        await power!.setMode(mode as "suspend" | "screen-off");
      }
    } catch {
      // The helper can restart during an update. Retry without losing the preference.
    } finally {
      if (!cancelled) timer = setTimeout(() => { void apply(); }, intervalMs);
    }
  }
  void apply();
  return () => { cancelled = true; clearTimeout(timer); };
}
