import type {
  DataPackage,
  GitHubRelease,
} from "../src/components/SettingsApps/components/Marketplace/package";

const base = { type: "checklist", freeText: true, quickAdd: ["Milch", "Brot", "Äpfel"] } as const;
export const listApp: DataPackage = {
  manifest: {
    id: "community.einkaufsliste",
    name: "Einkaufsliste",
    version: "1.0.0",
    sdkVersion: 1,
    permissions: {
      device: ["items.list", "items.add"],
      companion: ["items.list", "items.add", "items.setDone"],
    },
    network: [],
  },
  device: { ...base, quickAdd: [...base.quickAdd], canSetDone: false },
  companion: { ...base, quickAdd: [...base.quickAdd], canSetDone: true },
};
const cards = [
  { title: "Am Meer", body: "Was gehört für dich zu einem schönen Urlaub?" },
  { title: "Im Garten", body: "Welche Blumen oder Kräuter magst du besonders?" },
];
export const cardApp: DataPackage = {
  manifest: {
    id: "official.erzaehlkarten",
    name: "Erzählkarten",
    version: "1.0.0",
    sdkVersion: 1,
    permissions: { device: [], companion: [] },
    network: [],
  },
  device: { type: "cards", cards },
  companion: { type: "cards", cards },
};

const frame = {
  type: "iframe",
  html: '<button data-action="ask">Zählen</button><p id="status">Bereit</p><a>Ignoriert</a><img>',
  css: "button {background: navy; color: white;}",
  script:
    'omat.onAction(async action => {try { const result = await omat.invoke({action}); omat.text("status", String(result.count)); } catch { omat.text("status", "Gesperrt"); }});',
} as const;

export const signedRelease: GitHubRelease = {
  package: {
    manifest: {
      id: "community.counter",
      name: "Rundenzähler",
      version: "1.0.0",
      sdkVersion: 2,
      permissions: { device: [], companion: ["backend.invoke"] },
      network: [],
      backend: { image: "ghcr.io/beispiel/zaehler@sha256:" + "a".repeat(64) },
    },
    device: frame,
    companion: frame,
  },
  github: {
    repository: "beispiel/zaehler",
    tag: "v1.0.0",
    digest: "ab".repeat(32),
    fingerprint: "cf12".repeat(16),
  },
  backendAvailable: true,
};
