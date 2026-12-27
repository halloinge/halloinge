import { usagePrefix } from "./assistantDays";

export const owner = "owner";
const key = (patient: string) => usagePrefix + "access:" + patient;
type Grant = { id: string; digest: string };
type Access = { salt: string; grants: Grant[]; failures: number; until: number };
export const viewer = (id: string) => "contact:" + id;
export const validPin = (value: string) => /^\d{6}$/.test(value);

async function derive(salt: string, pin: string) {
  if (!validPin(pin)) throw new Error("Sechs Ziffern eingeben.");
  const encoder = new TextEncoder();
  const material = await crypto.subtle.importKey("raw", encoder.encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({
    name: "PBKDF2", salt: encoder.encode(salt), iterations: 600000, hash: "SHA-256",
  }, material, 256);
  return Array.from(new Uint8Array(bits), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function usageAccess(patient: string, storage: Pick<Storage, "getItem" | "setItem" | "removeItem">, now = Date.now) {
  const accessKey = key(patient);
  const countsKey = usagePrefix + patient;
  const read = (): Access | null => {
    const raw = storage.getItem(accessKey);
    if (!raw) return null;
    const value = JSON.parse(raw);
    if (!value?.salt || !Array.isArray(value.grants) || value.grants[0]?.id !== owner) throw new Error();
    return value;
  };
  const write = (value: Access) => storage.setItem(accessKey, JSON.stringify(value));
  const unchanged = (value: Access) => JSON.stringify(read()) === JSON.stringify(value);
  return {
    active: () => storage.getItem(countsKey) !== null,
    grants: () => read()?.grants.map(grant => grant.id) ?? [],
    async enable(pin: string) {
      const salt = crypto.randomUUID();
      const digest = await derive(salt, pin);
      // An existing unprotected history must be explicitly deleted before setup.
      if (storage.getItem(countsKey) !== null || storage.getItem(accessKey) !== null) return false;
      write({ salt, grants: [{ id: owner, digest }], failures: 0, until: 0 });
      try { storage.setItem(countsKey, "{}"); }
      catch (error) { storage.removeItem(accessKey); throw error; }
      return true;
    },
    async verify(id: string, pin: string) {
      const access = read();
      if (!access || !validPin(pin) || access.until > now()) return false;
      const digest = await derive(access.salt, pin);
      if (!unchanged(access)) return false;
      const ok = access.grants.some(grant => grant.id === id && grant.digest === digest);
      access.failures = ok ? 0 : access.failures + 1;
      access.until = access.failures < 5 ? 0 : now() + 60000 * Math.min(15, 2 ** (access.failures - 5));
      write(access);
      return ok;
    },
    async grant(id: string, pin: string) {
      const access = read();
      if (!access || !id.startsWith("contact:")) return false;
      const digest = await derive(access.salt, pin);
      if (!unchanged(access) || access.grants.some(g => g.digest === digest || g.id === id)) return false;
      write({ ...access, grants: [...access.grants, { id, digest }] });
      return true;
    },
    keep(ids: string[]) {
      const access = read();
      if (!access) return;
      const grants = access.grants.filter(g => g.id === owner || ids.includes(g.id));
      if (grants.length !== access.grants.length) write({ ...access, grants });
    },
    erase() {
      storage.removeItem(countsKey);
      storage.removeItem(accessKey);
    },
  };
}
