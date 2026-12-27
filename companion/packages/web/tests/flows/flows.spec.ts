import { listApp, cardApp, signedRelease } from "../marketplaceFixtures";
import type { Installation } from "../../src/ducks/marketplace";
import { fixtureSession } from "./identity";
import { expect, test } from "@playwright/test";

const org = "1".repeat(24);
const first = "2".repeat(24);
const second = "3".repeat(24);
const patient = (id: string, firstName: string) => ({
  id,
  role: "patient",
  category: "patient",
  organization: org,
  timezone: "Europe/Berlin",
  meta: { firstName, lastName: "Beispiel" },
});

test.beforeEach(async ({ page, baseURL }) => {
  const people = [patient(first, "Anna"), patient(second, "Ben")];
  const saved = new Map<string, unknown>();
  await page.route("**/*", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== baseURL) return route.abort();
    if (!url.pathname.startsWith("/v1/")) return route.continue();
    const path = url.pathname.slice(4);
    const json = (body: unknown, status = 200) => route.fulfill({ json: body, status });
    if (path === "session") return json(fixtureSession);
    if (path === "accounts/current") return json({ app_metadata: { language: "de" } });
    if (path === "users/current")
      return json({ id: "4".repeat(24), role: "user", organization: org, meta: {} });
    if (path === "users") return json({ results: people });
    if (path === "organizations/" + org) return json({ id: org, name: "Beispiel" });
    if (path.endsWith("/anabox")) return json({ connected: true, patientName: "Anna Beispiel" });
    if (path.endsWith("/anabox/medication-plan"))
      return json({
        entries: [{ id: "1", name: "Testeintrag", timeCategory: "morning", amount: 1, unit: "St." }],
      });
    if (path.endsWith("/programme")) return json({ manage: false, patients: [], moderators: [], events: [] });
    if (path.endsWith("/calendar-receipts")) return json({ lastReceivedAt: null, receipts: [] });
    if (path.endsWith("/calendar/public-feed")) return json({ connected: false });
    if ([first, second].some((id) => path === "apps/" + id)) {
      if (req.method() === "POST") {
        const data = req.postDataJSON();
        if (data.organization !== org || path !== "apps/" + first) return json({}, 403);
        saved.set(path, data);
      }
      return json(saved.get(path) || { organization: org, calendar: { entries: [] } });
    }
    return json({ results: [] });
  });
});

test("changes appointments, switches patients, and confirms removal", async ({ page }) => {
  await page.goto(`/${org}/apps/calendar?patient=${first}`);
  const add = page.getByRole("button", { name: "Termin hinzufügen" });
  const title = page.getByLabel("Titel", { exact: true }).first();
  const save = page.getByRole("button", { name: /^(Kalender speichern|Speichern)$/ }).first();
  const persist = async () => {
    const response = page.waitForResponse(
      (res) => res.url().endsWith("/apps/" + first) && res.request().method() === "POST"
    );
    await save.click();
    expect((await response).status()).toBe(200);
    await page.reload();
    await expect(add).toBeVisible();
  };
  await expect(add).toBeVisible({ timeout: 30_000 });
  await add.click();
  await title.fill("Besuch");
  await persist();
  await expect(title).toHaveValue("Besuch");
  await title.fill("Spaziergang");
  await persist();
  await expect(title).toHaveValue("Spaziergang");
  await page
    .locator(".react-select__control")
    .filter({ has: page.locator("#apps-patient") })
    .click();
  await page.getByRole("option", { name: /Ben Beispiel/ }).click();
  await expect(page).toHaveURL(new RegExp("patient=" + second));
  await expect(page.getByText("Noch keine Termine")).toBeVisible();
  await add.click();
  await title.fill("Nicht berechtigt");
  await save.click();
  await expect(page.getByText("Der Kalender konnte nicht gespeichert werden.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Noch keine Termine")).toBeVisible();
  await page.goto(`/${org}/apps/calendar?patient=${first}`);
  const remove = page.getByRole("button", { name: "Termin Spaziergang entfernen" });
  await remove.click();
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await expect(title).toHaveValue("Spaziergang");
  await remove.click();
  await page.getByRole("dialog").getByRole("button", { name: "Entfernen" }).click();
  await persist();
  await expect(page.getByText("Noch keine Termine")).toBeVisible();
});

test("shows the current patient’s read-only medication plan", async ({ page }) => {
  await page.goto(`/${org}/apps/medication-plan?patient=${first}`);
  await expect(page.getByText("Testeintrag")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Testeintrag")).toBeVisible();
});

test("loads the camera on demand and releases it on closing the pairing dialog", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        enumerateDevices: async () => [],
        getUserMedia: async () => {
          const stream = document.createElement("canvas").captureStream(1);
          Object.assign(window, { cameraTrack: stream.getVideoTracks()[0] });
          return stream;
        },
      },
    });
  });
  await page.goto(`/${org}/devices/new`);
  const scan = page.getByTestId("scan-pairing-code-button");
  await expect(scan).toBeVisible();
  const camera = () => page.evaluate(() => (window as Window & { cameraTrack?: MediaStreamTrack }).cameraTrack?.readyState);
  expect(await camera()).toBeUndefined();
  await scan.click();
  await expect.poll(camera).toBe("live");
  await page.keyboard.press("Escape");
  await expect.poll(camera).toBe("ended");
  await expect(scan).toBeFocused();
});

test("pairs using a manual code without exposing its secret in logs or URLs", async ({ page }) => {
  const pairingId = "a".repeat(32);
  const pairingSecret = "b".repeat(64);
  const leaks: string[] = [];
  page.on("console", (event) => {
    if (event.text().includes(pairingSecret)) leaks.push("console");
  });
  page.on("request", (req) => {
    if (req.url().includes(pairingSecret)) leaks.push("url");
  });
  let claims = 0;
  await page.route("**/v1/devices/pair/" + pairingId + "/claim", async (route) => {
    const body = route.request().postDataJSON();
    if (body.organization !== org || body.pairingSecret !== pairingSecret)
      return route.fulfill({ status: 403 });
    claims++;
    await route.fulfill({ json: { device: { id: "5".repeat(24), patient: null } } });
  });
  await page.goto(`/${org}/devices/new`);
  await page.getByRole("button", { name: "Code eingeben" }).click();
  await page.getByLabel("Verbindungscode").fill(JSON.stringify({ pairingId, pairingSecret }));
  await page.getByRole("button", { name: "Hinzufügen", exact: true }).click();
  await expect(page.getByText("Gerät verbunden", { exact: false })).toBeVisible();
  expect(claims).toBe(1);
  expect(leaks).toEqual([]);
});

test("invites a relative in the current group using a simulated delivery", async ({ page }) => {
  const invited = {
    id: "6".repeat(24),
    role: "user",
    category: "relative",
    organization: org,
    email: "relative@example.invalid",
    status: "invited",
    inviteCode: "example-invite",
    meta: {},
  };
  await page.route("**/v1/users", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    expect(route.request().postDataJSON()).toMatchObject({
      email: invited.email,
      category: "relative",
      role: "user",
      organization: org,
    });
    await route.fulfill({ status: 201, json: invited });
  });
  await page.route("**/v1/users/" + invited.id, (route) => route.fulfill({ json: invited }));
  await page.goto(`/${org}/users/new`);
  await page.getByText("Benutzer einladen", { exact: true }).last().click();
  await page.locator('input[name="email"]').fill(invited.email);
  await page.getByRole("button", { name: "Einladen", exact: true }).first().click();
  await expect(page).toHaveURL(new RegExp("/users/" + invited.id));
  await page.reload();
  await expect(page.locator("input[readonly]").first()).toHaveValue(
    new RegExp("/invite/" + invited.inviteCode + "$")
  );
});

test("MFA and token creation keep account details and secrets out of console output", async ({ page }) => {
  const ticket = "otpauth://totp/test?secret=test-ticket";
  const raw = "f".repeat(64);
  const leaks: string[] = [];
  page.on("console", (event) => {
    if (
      [raw, "test-ticket", "fixture@example.invalid", "Local Fixture"].some((value) =>
        event.text().includes(value)
      )
    ) {
      leaks.push(event.type());
    }
  });
  await page.route("**/v1/auth/two-factor/enable", (route) =>
    route.fulfill({ json: { totpURI: ticket, backupCodes: ["test-backup"] } })
  );
  await page.route("**/v1/tokens", (route) =>
    route.fulfill({
      json:
        route.request().method() === "POST"
          ? { id: "7".repeat(24), raw, name: "Lokaler Test" }
          : { results: [] },
    })
  );
  await page.goto("/account");
  await page.getByRole("button", { name: "Zwei-Faktor-Authentifizierung", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('input[type="password"]').fill("example-secret");
  await dialog.getByRole("button", { name: /Weiter|Continue/ }).click();
  await expect(dialog.getByText("test-ticket")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Token generieren" }).first().click();
  await dialog.getByLabel("Beschreibung").fill("Lokaler Test");
  await dialog.getByRole("button", { name: "Erstellen" }).click();
  await expect(dialog.locator("input").first()).toHaveValue(raw);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(leaks).toEqual([]);
});

test("marketplace confirms device access, syncs entries, revokes and removes", async ({ page }) => {
  const deviceId = "a".repeat(24);
  const installationId = "b".repeat(24);
  const root = "/v1/marketplace/patients/" + first;
  const custom = {
    ...cardApp,
    manifest: { ...cardApp.manifest, id: "private.karten", name: "Reisealbum" },
    device: { type: "cards", cards: [{ title: "Am See", body: "Erzähl von einem Ausflug." }] },
  };
  let instance: Installation | undefined;
  let canManage = true;
  await page.route("**/v1/devices?*", route => route.fulfill({ json: {
    results: [{ id: deviceId, kind: "avatarmediki", name: "Wohnzimmer" }],
  } }));
  await page.route("**" + root + "**", async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const method = req.method();
    if (method === "GET" && path === root) {
      return route.fulfill({ json: { canManage, catalog: [listApp, cardApp], installations: instance ? [instance] : [] } });
    }
    const body = req.postDataJSON();
    if (path === root + "/" + listApp.manifest.id) {
      expect(canManage).toBe(true);
      if (method === "PUT") {
        expect(body).toEqual({ package: listApp, deviceIds: [deviceId] });
        instance = { ...body, installationId, enabled: true, source: "catalog", appId: listApp.manifest.id, items: [] };
      } else if (method === "PATCH") Object.assign(instance!, body);
      else if (method === "DELETE") instance = undefined;
    } else if (path === root + "/" + custom.manifest.id && method === "PUT") {
      expect(body.deviceIds).toEqual([]);
      instance = { ...body, installationId, enabled: true, source: "private", appId: custom.manifest.id, items: [] };
    } else if (path.endsWith("/actions")) {
      expect(body.installationId).toBe(installationId);
      if (body.action === "items.add") {
        expect(body.operationId).toBeTruthy();
        instance!.items.push({ id: "item", title: body.title, done: false, revision: 1 });
      } else {
        expect(body).toMatchObject({ action: "items.setDone", id: "item", expectedRevision: 1 });
        instance!.items[0] = { ...instance!.items[0], done: body.done, revision: 2 };
      }
    } else return route.abort();
    return route.fulfill({ json: {} });
  });

  await page.goto(`/${org}/apps/marketplace?patient=${first}`);
  const listing = page.getByRole("article").filter({ hasText: "Einkaufsliste" });
  const modal = page.getByRole("dialog");
  const button = (name: string) => listing.getByRole("button", { name, exact: true });
  const confirm = async (name: string) => {
    await modal.getByRole("button", { name, exact: true }).click();
    await expect(modal).toBeHidden();
  };
  await expect(button("Installieren")).toBeVisible();
  const builtins = page.getByText(/^Mitgelieferte Apps \(\d+\)$/);
  const builtinCount = Number((await builtins.innerText()).match(/\d+/)?.[0]);
  expect(builtinCount).toBeGreaterThanOrEqual(31);
  const panels = page.locator("details").filter({ has: builtins });
  await expect(page.getByRole("link", { name: "Hauptmenü bearbeiten" })).toHaveAttribute(
    "href", `/${org}/apps/main-menu?patient=${first}`
  );
  await expect(panels.locator("ul")).toBeHidden();
  await builtins.click();
  await expect(panels.getByRole("link")).toHaveCount(builtinCount);
  await expect(panels.getByRole("link", { name: "Szenarien" })).toHaveAttribute(
    "href", `/${org}/apps/scenarios?patient=${first}&appId=assistant`
  );
  await expect(panels.getByText(/Medikamentenerinnerungen/)).toBeVisible();
  await builtins.click();
  await button("Installieren").click();
  await expect(modal.getByText("Berechtigungen")).toBeVisible();
  await modal.getByLabel(/Wohnzimmer/).check();
  expect(instance).toBeUndefined();
  await confirm("Installieren");
  await button("Milch").click();
  await listing.getByRole("checkbox", { name: "Milch" }).click();
  await expect(listing.getByRole("checkbox", { name: "Milch" })).toBeChecked();
  await expect(listing.getByText("0 offen · 1 erledigt")).toBeVisible();
  await listing.getByText("Ausprobieren und Vorlage laden", { exact: true }).click();
  await expect(listing.getByText("0 von 3 erledigt")).toBeVisible();
  await listing.getByText("Ausprobieren und Vorlage laden", { exact: true }).click();
  await listing.getByText(/^Verwalten ·/).click();
  await button("Geräte & Rechte").click();
  await modal.getByLabel(/Wohnzimmer/).uncheck();
  await confirm("Zugriff speichern");
  await expect(listing.getByText(/Nur Companion App/)).toBeVisible();
  expect(instance!.deviceIds).toEqual([]);
  await button("Deaktivieren").click();
  await confirm("Deaktivieren");
  await expect(listing.getByText("Diese App ist deaktiviert.")).toBeVisible();
  await button("Aktivieren").click();
  await confirm("Aktivieren");
  await expect(listing.getByText("0 offen · 1 erledigt")).toBeVisible();
  await button("Entfernen").click();
  await confirm("Entfernen");
  await expect(button("Installieren")).toBeVisible();

  const upload = (version: string) => page.locator('input[aria-label="App-Paket"]').setInputFiles({
    name: "test.omat",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ ...custom, manifest: { ...custom.manifest, version } })),
  });
  await upload("1.0.0");
  await expect(modal.getByText(/Privat importiert/)).toBeVisible();
  await expect(modal.getByText(/irreführende Angaben/)).toBeVisible();
  await modal.getByText("Vorschau auf dem Gerät").click();
  await expect(modal.getByText("Am See", { exact: true })).toBeVisible();
  await modal.getByText("Vorschau in der Companion App").click();
  await expect(modal.getByText("Am Meer", { exact: true })).toBeVisible();
  await confirm("Installieren");
  await expect(page.getByText("Am Meer", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Nächste Karte" }).click();
  await expect(page.getByText("Im Garten", { exact: true })).toBeVisible();
  await upload("1.0.1");
  await expect(modal.getByText("Vorschau auf dem Gerät")).toBeVisible();
  await confirm("Aktualisieren");
  await expect(page.getByText("Privat importiert · 1.0.1")).toBeVisible();
  const search = page.locator(".ui-index input[inputmode=search]");
  if (!await search.isVisible()) await page.locator(".ui-detail-header").getByText("Apps").first().click();
  await search.fill("Reisealbum");
  await expect(page.locator(".ui-index").getByText("Reisealbum")).toBeVisible();
  canManage = false;
  await page.goto(`/${org}/apps/marketplace?patient=${first}`);
  await expect(page.getByText(/Nur die Gruppenverwaltung/)).toBeVisible();
  await expect(button("Installieren")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Datei auswählen" })).toHaveCount(0);
});

test("GitHub release requires explicit review, gates the iframe, and pins updates", async ({ page }, testInfo) => {
  const root = "/v1/marketplace/patients/" + first;
  const release = structuredClone(signedRelease);
  const { github, package: pkg } = release;
  const appId = pkg.manifest.id;
  const installationId = "b".repeat(24);
  let instance: Installation | undefined;
  let calls = 0;
  let previews = 0;
  let canManage = true;
  await page.route("**/v1/devices?*", route => route.fulfill({ json: { results: [] } }));
  await page.route("**" + root + "**", async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const method = req.method();
    if (method === "GET" && path === root) {
      return route.fulfill({ json: { canManage, catalog: [], installations: instance ? [instance] : [] } });
    }
    const body = req.postDataJSON();
    if (method === "POST" && path === root + "/github/preview") {
      previews++;
      expect(body).toEqual(instance ? { repository: github.repository } :
        { repository: "https://github.com/" + github.repository, tag: github.tag });
      return route.fulfill({ json: release });
    }
    if (method === "PUT" && path === root + "/" + appId) {
      expect(body).toEqual({ github, deviceIds: [] });
      instance = structuredClone({ installationId, enabled: true, source: "github", appId, items: [], github, digest: github.digest, package: pkg, deviceIds: [] });
      return route.fulfill({ json: {} });
    }
    if (method === "POST" && path === root + "/" + appId + "/invoke") {
      expect(body).toEqual({ installationId, digest: instance!.github!.digest, payload: { action: "ask" } });
      calls++;
      return route.fulfill({ json: { result: { count: calls } } });
    }
    return route.abort();
  });

  await page.goto(`/${org}/apps/marketplace?patient=${first}`);
  const repo = page.getByLabel("GitHub-Repository");
  const check = page.getByRole("button", { name: "Release prüfen" });
  const modal = page.getByRole("dialog");
  const install = modal.getByRole("button", { name: "Installieren", exact: true });
  const pin = modal.getByLabel(/Fingerabdruck abgeglichen/);
  const launch = page.getByRole("button", { name: "App öffnen", exact: true });
  const frame = page.locator('iframe[title="Rundenzähler"]');
  await repo.fill("https://github.com/" + github.repository);
  await page.screenshot({ path: testInfo.outputPath("github-store.png") });
  await repo.fill("https://example.org/name/repo");
  await check.click();
  await expect(page.getByText(/öffentliches GitHub-Repository im Format/)).toBeVisible();
  expect(previews).toBe(0);
  await repo.fill("https://github.com/" + github.repository);
  await page.getByLabel("Tag (optional)").fill(github.tag);
  release.backendAvailable = false;
  await check.click();
  await expect(modal.getByRole("alert")).toContainText("Docker-Image");
  await pin.check();
  await expect(install).toBeDisabled();
  await modal.getByRole("button", { name: "Abbrechen" }).click();
  release.backendAvailable = true;
  await check.click();
  await expect(modal.getByText(github.fingerprint)).toBeVisible();
  await expect(modal.getByText(/ghcr.io\/beispiel\/zaehler/)).toBeVisible();
  await expect(modal.getByText(/Gerät hat keinen Backend-Zugriff/)).toBeVisible();
  await expect(install).toBeDisabled();
  await expect(frame).toHaveCount(0);
  expect(instance).toBeUndefined();
  await page.screenshot({ path: testInfo.outputPath("github-review.png") });
  await pin.check();
  await install.click();
  await expect(launch).toBeVisible();
  await expect(frame).toHaveCount(0);
  expect(calls).toBe(0);
  await launch.click();
  await expect(frame).toHaveAttribute("sandbox", "allow-scripts");
  await expect(frame).toHaveAttribute("referrerpolicy", "no-referrer");
  await expect(frame).toHaveAttribute("allow", /camera 'none'/);
  const sandbox = page.frameLocator('iframe[title="Rundenzähler"]');
  await expect(sandbox.getByText("Bereit")).toBeVisible();
  await expect(sandbox.locator("a, img")).toHaveCount(0);
  await sandbox.getByRole("button", { name: "Zählen" }).click();
  await expect(sandbox.getByText("1", { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("github-frame.png") });
  expect(calls).toBe(1);
  await page.getByRole("button", { name: "App schließen" }).click();
  await expect(frame).toHaveCount(0);
  await launch.click();

  await page.getByText(/Verwalten ·/).click();
  const update = page.getByRole("button", { name: "Nach Update suchen" });
  const previous = github.fingerprint;
  github.fingerprint = "d".repeat(64);
  github.tag = "v1.1.0";
  github.digest = "e".repeat(64);
  pkg.manifest.version = "1.1.0";
  if (pkg.manifest.sdkVersion === 2) pkg.manifest.permissions = { device: ["backend.invoke"], companion: [] };
  await update.click();
  await expect(page.getByText(/Herkunft oder der Signaturschlüssel/)).toBeVisible();
  await expect(modal).toHaveCount(0);
  github.fingerprint = previous;
  await update.click();
  await expect(modal.getByText(/Gleiche Quelle/)).toBeVisible();
  await expect(pin).toHaveCount(0);
  await expect(modal.getByText("(geändert)", { exact: true })).toHaveCount(2);
  await modal.getByRole("button", { name: "Aktualisieren" }).click();
  await expect(page.getByText(/GitHub · 1.1.0/)).toBeVisible();
  await expect(frame).toHaveCount(0);
  await launch.click();
  await expect(frame).toBeVisible();
  await sandbox.getByRole("button", { name: "Zählen" }).click();
  await expect(sandbox.getByText("Gesperrt")).toBeVisible();
  expect(calls).toBe(1);
  instance!.enabled = false;
  await expect(page.getByText(/Diese App ist deaktiviert/)).toBeVisible();
  await expect(frame).toHaveCount(0);
  await expect(launch).toHaveCount(0);
  canManage = false;
  await page.reload();
  await expect(page.getByText(/Nur die Gruppenverwaltung/)).toBeVisible();
  await expect(repo).toHaveCount(0);
  await expect(update).toHaveCount(0);
});

test("invites selected profiles to a moderated meeting and withdraws it", async ({ page }) => {
  const moderator = "4".repeat(24);
  let meeting: Record<string, unknown> | null = null;
  await page.route("**/v1/apps/" + first + "/programme", async route => {
    const req = route.request();
    if (req.method() === "POST") {
      const body = req.postDataJSON();
      meeting = body.action === "cancel" ? null : { ...body, id: "77a07622-94db-4022-a223-b7abfb5ae2e2", hosting: true };
      return route.fulfill({ json: {} });
    }
    return route.fulfill({ json: {
      manage: true, moderators: [{ id: moderator, name: "Testleitung" }],
      patients: [{ id: first, name: "Anna Beispiel" }, { id: second, name: "Ben Beispiel" }],
      events: meeting ? [meeting] : [],
    } });
  });
  await page.goto(`/${org}/apps/calendar?patient=${first}`);
  await page.getByText("Treffen hinzufügen", { exact: true }).click();
  await page.locator("#programme-title").fill("Singen");
  const now = new Date();
  const summer = now.getUTCFullYear() + Number(now.getUTCMonth() > 6 || (now.getUTCMonth() === 6 && now.getUTCDate() >= 18));
  await page.locator("#programme-start").fill(summer + "-07-18T10:00");
  await page.locator("#programme-host").selectOption(moderator);
  await page.getByRole("checkbox", { name: "Anna Beispiel" }).check();
  await page.getByRole("checkbox", { name: "Ben Beispiel" }).check();
  await page.getByRole("button", { name: "Gruppe einladen" }).click();
  await expect(page.getByRole("button", { name: "Als Moderation teilnehmen" })).toBeVisible();
  expect(meeting).toMatchObject({ title: "Singen", startAt: summer + "-07-18T08:00:00.000Z", patients: [first, second], moderator });
  await page.getByRole("button", { name: "Absagen", exact: true }).click();
  await page.getByRole("button", { name: "Treffen absagen", exact: true }).click();
  await expect(page.getByText("Treffen abgesagt.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Als Moderation teilnehmen" })).toHaveCount(0);
  expect(meeting).toBeNull();
});
