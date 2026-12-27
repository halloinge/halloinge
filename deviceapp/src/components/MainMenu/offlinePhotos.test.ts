import assert from "node:assert/strict";
import test from "node:test";
import { saveDeviceCredential } from "@/lib/devicePairing";
import { offlinePatient, rememberProfile } from "@/lib/offlineProfile";
import { loadSavedPhotos, pruneSavedPhotos, savedPhotoIds, toggleSavedPhoto } from "./offlinePhotos";
import { revokeCompanionPhotoUrls } from "./companionPhotos";

function installProfile() {
  const values: Record<string, string> = {};
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: Object.assign(values, {
    getItem: (key: string) => values[key] ?? null,
    setItem: (key: string, value: string) => { values[key] = value; },
    removeItem: (key: string) => { delete values[key]; },
  }) });
  const photos = new Map<string, Response>();
  Object.defineProperty(globalThis, "caches", { configurable: true, value: {
    open: async () => ({
      put: async (key: string, value: Response) => photos.set(key, value),
      match: async (key: string) => photos.get(key)?.clone(),
      keys: async () => [...photos.keys()].map(path => ({ url: "https://device.invalid" + path })),
      delete: async (key: string) => photos.delete(key),
    }),
    delete: async () => photos.clear(),
  } });
  saveDeviceCredential({ deviceApiKey: "test-key", deviceId: "test-device", pairedAt: "first" });
  rememberProfile("anna");
  return photos;
}

test("only explicitly saved photos are available offline, scoped to the current assignment", async () => {
  const photos = installProfile();
  const id = "65a63cfdc48687aa35b8a981";
  const blob = new Blob(["synthetic"], { type: "image/png" });
  const photo = { id, title: "", alt: "", contentType: blob.type, src: URL.createObjectURL(blob) };
  try {
    assert.equal(await toggleSavedPhoto("anna", photo), true);
    assert.deepEqual(await savedPhotoIds("anna"), [id]);
    assert.deepEqual(await savedPhotoIds("ben"), []);
    await assert.rejects(toggleSavedPhoto("ben", photo));
    const offline = await loadSavedPhotos("anna");
    assert.equal(offline[0].id, id);
    assert.equal(await (await fetch(offline[0].src)).text(), "synthetic");
    revokeCompanionPhotoUrls(offline);
    await pruneSavedPhotos("anna", new Set());
    assert.equal(photos.size, 0);
    await toggleSavedPhoto("anna", photo);
    rememberProfile("ben");
    assert.equal(photos.size, 0);
    assert.deepEqual(await loadSavedPhotos("anna"), []);
  } finally { URL.revokeObjectURL(photo.src); }
});

test("reconfirmation after a day preserves pending reminders, but reassignment removes them", t => {
  installProfile();
  const key = "avatarmediki.calendar.reminder-acknowledgements.v1:anna";
  localStorage.setItem(key, "pending");
  const tomorrow = Date.now() + 86400001;
  t.mock.method(Date, "now", () => tomorrow);
  assert.equal(offlinePatient(), null);
  rememberProfile("anna");
  assert.equal(offlinePatient(), "anna");
  assert.equal(localStorage.getItem(key), "pending");
  rememberProfile("ben");
  assert.equal(localStorage.getItem(key), null);
});
