import { getDeviceCredential, pairedDeviceHeaders } from "./devicePairing";
import { offlinePatient } from "./offlineProfile";

export type Resource = { kind: "heart"; id: string } | { kind: "meeting"; id: string; startAt: string };
type Change = Resource & { value: boolean; created: number; nonce: string };
type Result = "saved" | "queued" | "failed";
const storageKey = "inge.pending.v1";
export const pendingChanged = "inge-pending-changed";

function valid(change: Change, now: number) {
  if (!change || typeof change.value !== "boolean" || typeof change.nonce !== "string" ||
      !Number.isFinite(change.created) || change.created > now || now - change.created > 86400000) return false;
  return change.kind === "heart" ? /^[a-f0-9]{24}$/i.test(change.id) :
    change.kind === "meeting" && /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(change.id) &&
    Number.isFinite(Date.parse(change.startAt)) && Date.parse(change.startAt) > now - 7200000;
}
function same(a: Resource, b: Resource) {
  return a.kind === b.kind && a.id === b.id && (a.kind !== "meeting" || (b.kind === "meeting" && a.startAt === b.startAt));
}

// The outbox holds desired states, never toggles. Replaying a lost response
// reasserts the same heart or cancellation, and undo replaces a pending change.
export function createOutbox(storage: Pick<Storage, "getItem" | "setItem">, scope: () => string | null,
  send: (change: Change) => Promise<number>, notify: () => void, now = Date.now) {
  function read(binding: string) {
    const raw = storage.getItem(storageKey);
    if (!raw) return [];
    let saved;
    try { saved = JSON.parse(raw); } catch { return []; }
    if (saved?.binding !== binding || !Array.isArray(saved.changes)) return [];
    return (saved.changes as Change[]).filter(change => valid(change, now())).slice(-200);
  }
  function write(binding: string, changes: Change[]) {
    storage.setItem(storageKey, JSON.stringify({ binding, changes }));
    notify();
  }
  const listeners = new Set<(change: Change, saved: boolean) => void>();
  let running: Promise<void> = Promise.resolve();
  async function deliver(binding: string, change: Change): Promise<Result> {
    if (scope() !== binding || !read(binding).some(item => item.nonce === change.nonce)) return "failed";
    let status;
    try { status = await send(change); } catch { return "queued"; }
    if (scope() !== binding) return "failed";
    if (status === 408 || status === 429 || status >= 500) return "queued";
    const current = read(binding);
    if (!current.some(item => item.nonce === change.nonce)) return "failed";
    write(binding, current.filter(item => item.nonce !== change.nonce));
    listeners.forEach(listener => listener(change, status === 204));
    return status === 204 ? "saved" : "failed";
  }
  const enqueue = (binding: string, change: Change) => {
    const task = running.then(() => deliver(binding, change)).catch(() => "failed" as const);
    running = task.then(() => {});
    return task;
  };
  return {
    subscribe(listener: (change: Change, saved: boolean) => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    withMeetingChanges<T extends { id: string; startAt: string; meetingCancelled?: boolean }>(entries: readonly T[]): readonly T[] {
      try {
        const binding = scope();
        if (!binding) return entries;
        const changes = read(binding).filter(item => item.kind === "meeting");
        if (!changes.length) return entries;
        return entries.map(item => {
          const change = changes.find(c => c.id === item.id && c.startAt === item.startAt);
          return change ? { ...item, meetingCancelled: change.value } : item;
        });
      } catch { return entries; }
    },
    value(resource: Resource) {
      try {
        const binding = scope();
        return binding ? read(binding).find(item => same(item, resource))?.value : undefined;
      } catch { return undefined; }
    },
    async submit(resource: Resource, value: boolean): Promise<Result> {
      try {
        const binding = scope();
        const change = { ...resource, value, created: now(), nonce: crypto.randomUUID() };
        if (!binding || !valid(change, now())) return "failed";
        const pending = read(binding).filter(item => !same(item, resource));
        if (pending.length >= 200) return "failed";
        write(binding, [...pending, change]);
        return await enqueue(binding, change);
      } catch { return "failed"; }
    },
    async flush() {
      const binding = scope();
      if (!binding) return false;
      let changed = false;
      for (const change of read(binding)) {
        const result = await enqueue(binding, change);
        if (result === "queued") break;
        if (result === "saved" && change.kind === "meeting") changed = true;
      }
      return changed;
    },
  };
}

let active: { patient: string; outbox: ReturnType<typeof createOutbox> } | undefined;
export function outboxFor(patient: string) {
  if (active?.patient === patient) return active.outbox;
  const scope = () => {
    const device = getDeviceCredential();
    if (!device || offlinePatient() !== patient) return null;
    return JSON.stringify([device.deviceId, device.pairedAt, patient]);
  };
  const outbox = createOutbox({
    getItem: key => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
  }, scope, async change => {
    if (navigator.onLine === false) return 503;
    const path = change.kind === "heart" ? "mailbox/media/" + change.id + "/reply" : "calendar-receipts";
    const body = change.kind === "heart" ? { patientId: patient, heart: change.value } :
      { patientId: patient, receipts: [], meetingReply: { id: change.id, startAt: change.startAt, cancelled: change.value } };
    const response = await fetch("/api/device-pairing/" + path, { method: "POST",
      headers: pairedDeviceHeaders({ "content-type": "application/json" }), body: JSON.stringify(body),
      signal: AbortSignal.timeout(12000) });
    return response.status;
  }, () => window.dispatchEvent(new Event(pendingChanged)));
  active = { patient, outbox };
  return outbox;
}
