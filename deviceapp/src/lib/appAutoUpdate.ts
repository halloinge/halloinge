export const UPDATE_POLL_MS = 60_000;
export const UPDATE_IDLE_MS = 120_000;
export const UPDATE_COOLDOWN_MS = 600_000;

type UpdateOptions = {
  buildId: string;
  now: () => number;
  isSafe: () => boolean;
  fetchVersion: () => Promise<unknown>;
  verifyPage: (buildId: string) => Promise<boolean>;
  reserveReload: () => boolean;
  reload: () => void;
};

/** Polling failures never navigate away from the still-working application. */
export function createAppAutoUpdate(options: UpdateOptions) {
  let quietSince = options.now();
  let candidate: string | null = null;
  let candidateSince = 0;
  let checking = false;
  let stopped = false;

  const activity = () => { quietSince = options.now(); };
  const sample = () => { if (!options.isSafe()) activity(); };
  const ready = () => {
    sample();
    return !stopped && options.isSafe() && options.now() - quietSince >= UPDATE_IDLE_MS;
  };

  async function check() {
    if (stopped || checking) return;
    checking = true;
    sample();
    try {
      const value = await options.fetchVersion();
      if (stopped) return;
      const version = value && typeof value === "object" && "buildId" in value ? value.buildId : null;
      if (typeof version !== "string" || !/^[a-zA-Z0-9_-]{8,128}$/.test(version)) {
        candidate = null;
        return;
      }
      if (version === options.buildId) {
        candidate = null;
        return;
      }
      if (candidate !== version) {
        candidate = version;
        candidateSince = options.now();
        return;
      }
      // Require the same deployment on checks at least a minute apart.
      if (options.now() - candidateSince < UPDATE_POLL_MS || !ready()) return;
      if (!await options.verifyPage(version) || !ready()) return;
      if (!options.reserveReload()) return;
      stopped = true;
      options.reload();
    } catch {
      candidate = null;
    } finally {
      checking = false;
    }
  }

  return { activity, sample, check, stop: () => { stopped = true; } };
}
