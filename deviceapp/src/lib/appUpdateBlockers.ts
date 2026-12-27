const blockers = new Set<() => boolean>();

/** Keep in-memory work alive until it is finished or durably saved. */
export function registerAppUpdateBlocker(isBusy: () => boolean): () => void {
  blockers.add(isBusy);
  return () => { blockers.delete(isBusy); };
}

export function hasAppUpdateBlocker(): boolean {
  for (const isBusy of blockers) {
    try {
      if (isBusy()) return true;
    } catch {
      return true;
    }
  }
  return false;
}
