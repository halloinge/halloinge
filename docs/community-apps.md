# Interaktive Omat-Apps über GitHub installieren

Die Companion API liest öffentliche [GitHub-Releases](https://docs.github.com/en/rest/releases/releases) mit einem signierten Asset namens `omat-release.json`. Ein vorhandenes GitHub-Repository braucht ein solches Release. Omat klont kein Repository und führt beim Installieren keine Build-Skripte aus.

## Installation in der Companion App

1. **Apps → App-Store** öffnen und die richtige Person wählen. Die Gruppenverwaltung sieht **Aus GitHub installieren**.
2. `owner/repo` oder die vollständige HTTPS-Adresse eingeben. Ein optionaler Tag wie `v1.2.3` wählt eine bestimmte Version. Ohne Tag verwendet Omat das jüngste stabile GitHub-Release.
3. **Release prüfen** wählen. Beim ersten Installieren den angezeigten SHA-256-Fingerabdruck des Ed25519-Schlüssels über einen unabhängigen Kanal mit dem Herausgeber abgleichen. Eine gültige Signatur allein belegt keine Identität und keine inhaltliche Qualität.
4. Rechte für beide Ansichten prüfen. Bei Apps mit Backend den genauen Image-Digest prüfen. Wer die [Docker-Freigaben verwaltet](../tools/omat-runner/README.md#docker-freigaben-im-app-store), kann nach dem Schlüsselabgleich direkt im Dialog **Image serverweit freigeben** wählen. Ansonsten die Serververwaltung um Freigabe bitten. Apps ohne Backend benötigen keinen Runner.
5. Gekoppelte Geräte auswählen und bestätigen. Die API lädt das ausgewählte Release erneut und vergleicht Repository, Tag, App-ID, Prüfsumme und Schlüssel. Ein geändertes Paket muss erneut geprüft werden.
6. Unter **Meine Apps → App öffnen** starten oder die neue Kachel im Hauptmenü des Geräts öffnen. Die Vorschau im Store führt keinen Release-Code aus. Keine Passwörter oder vertraulichen Angaben in Community-Oberflächen eingeben.

Unter **Verwalten → Nach Update suchen** prüft Omat die neue Version. Der bisherige Schlüssel und das Repository sind für diese Installation festgelegt. Die App-ID und der Typ bleiben gleich. Eine neue Version wird ausdrücklich freigegeben. Ein anderer Docker-Digest benötigt eine eigene Freigabe. Deaktivieren erhält den Zustand. Entfernen löscht ihn zusammen mit den Gerätefreigaben und der Schlüsselbindung. Bei einem Schlüsselwechsel vor dem Entfernen die Datenfolgen berücksichtigen.

### Docker-Freigaben verwalten

Beim [Selfhosting mit integriertem Docker-Runner](dokploy.md#selfhosting-mit-docker-runner) verbindet Compose den Runner mit einem [Rootless-Worker auf Linux](../tools/omat-runner/README.md#rootless-worker-auf-linux) oder startet auf einer eigenen VM einen privilegierten Worker. Auf einer leeren Instanz erhält das erste lokale Konto mit Einrichtungscode standardmäßig `runner-admin`. Wenn du außerdem die Apps der gewählten Person verwaltest, kannst du den Image-Digest nach dem Schlüsselabgleich direkt im Installationsdialog freigeben. Bei bestehenden Installationen kann der Betreiber die [Zusatzrolle gezielt vergeben](../tools/omat-runner/README.md#betreiberkonto-verwalten).

Eine Image-Freigabe gilt für alle Gruppen am selben Runner. Sie bleibt auch nach Abbruch der Installation oder Deinstallation einer App bestehen. Unter **Apps → App-Store → Docker-Freigaben → Freigegebene Images** kann die Serververwaltung die Liste prüfen und eine über die UI erteilte Freigabe widerrufen. Der Widerruf wirkt sofort auf alle Apps mit dieser Image-Referenz. Gespeicherte Daten bleiben erhalten. Zur erneuten Freigabe bei einer installierten App **Image prüfen** wählen. Fest vorgegebene Freigaben lassen sich nur in der Runner-Konfiguration ändern.

## Beispiel veröffentlichen

Das [Beispiel Wassergläser](../apps/examples/community-counter/package.mjs) hat zwei Ansichten und ein [eigenes Backend](../apps/examples/community-counter/backend/counter.mjs). Am Gerät kann man den Stand ablesen und erhöhen. Das Zurücksetzen prüft der Container zusätzlich auf die Oberfläche `companion`. Alle folgenden Befehle laufen vom Omat-Repository-Stamm mit Node.js 24. Die Veröffentlichung erfolgt in einem eigenen Repository. Die Namen in den Beispielen sind Platzhalter.

1. Das Docker-Image für die gewünschten Plattformen bauen und in einem öffentlichen GHCR-Paket veröffentlichen. Die Anmeldung und Schreibberechtigung für dieses Paket liegen beim Herausgeber. Für einen reinen Frontend-Entwurf entfällt dieser Schritt.

```bash
docker buildx build --platform linux/amd64,linux/arm64 \
  --tag ghcr.io/mein-konto/wasserglaeser:1.0.0 --push \
  apps/examples/community-counter/backend
docker buildx imagetools inspect ghcr.io/mein-konto/wasserglaeser:1.0.0
```

2. Den vollständigen SHA-256-Digest des veröffentlichten Manifests aus der Ausgabe übernehmen. Bei mehreren Plattformen den Index-Digest verwenden. Die lokale Docker-Image-ID ist hierfür ungeeignet.

```bash
mkdir -p output/wasserglaeser
node apps/examples/community-counter/build.mjs \
  'ghcr.io/mein-konto/wasserglaeser@sha256:HIER_DEN_DIGEST_EINSETZEN' \
  output/wasserglaeser/app.omat
```

3. Einmalig einen Signaturschlüssel außerhalb des Repositorys erzeugen und sicher sichern. Die Schlüsseldatei enthält einen unverschlüsselten privaten Schlüssel mit Dateimodus 0600. Sie gehört weder in Git noch ins Image oder in eine MCP-Anfrage. Für Folgeversionen denselben Schlüssel verwenden.

```bash
mkdir -p "$HOME/.config/omat/publisher"
node tools/omat-release.mjs keygen "$HOME/.config/omat/publisher/wasser.pem"
```

4. Die beiden Frontends, das Backend und die Rechte prüfen. Mit dem Ziel-Repository signieren. Der Befehl erzeugt das Release-Asset, gibt Fingerabdruck und Tag aus und überschreibt keine bestehende Datei.

```bash
node tools/omat-release.mjs sign mein-konto/wasserglaeser \
  output/wasserglaeser/app.omat "$HOME/.config/omat/publisher/wasser.pem" \
  output/wasserglaeser/v1.0.0
```

5. Auf GitHub ein öffentliches stabiles Release mit Tag `v1.0.0` erstellen. Die Datei `output/wasserglaeser/v1.0.0/omat-release.json` unter exakt diesem Namen als [Release-Asset](https://docs.github.com/en/rest/releases/assets) anhängen. Den Fingerabdruck über einen zweiten vertrauenswürdigen Kanal bereitstellen. Updates verwenden eine höhere Versionsnummer und einen neuen Tag. GitHub-Entwürfe und Vorabversionen werden abgelehnt.

Die Signatur umfasst das JSON-Array aus `omat-release/v1`, dem kleingeschriebenen Repository, dem Tag und dem SHA-256-Digest des normalisierten Pakets. Der [CLI-Befehl](../tools/omat-release.mjs) und die [API](../companion/packages/api/src/marketplace/github.ts) verwenden denselben Parser. Auch reine SDK-1-Community-Pakete lassen sich so veröffentlichen. Die Kennungen der integrierten Katalogpakete bleiben reserviert.

## SDK 2 für eigene Ansichten

Ein SDK-2-Entwurf lässt sich mit dem MCP-Werkzeug `omat_create_frame` oder als JSON erstellen. Die Ressource `omat://sdk/v2` bietet ein Minimalbeispiel. Die KI darf Entwürfe schreiben und statisch prüfen. Die Signierung bleibt getrennt. Das folgende eigenständige Beispiel zählt lokal im geöffneten Fenster und benötigt kein Docker-Backend.

```json
{
  "manifest": {
    "id": "community.zaehler",
    "name": "Zähler",
    "version": "1.0.0",
    "sdkVersion": 2,
    "permissions": { "device": [], "companion": [] },
    "network": []
  },
  "device": {
    "type": "iframe",
    "html": "<p id='n'>0</p><button data-action='add'>Eins mehr</button>",
    "css": "p {font-size:2em}",
    "script": "let n=0; omat.onAction(() => omat.text('n', ++n));"
  },
  "companion": {
    "type": "iframe",
    "html": "<p id='n'>0</p><button data-action='add'>Weiter</button>",
    "css": "",
    "script": "let n=0; omat.onAction(() => omat.text('n', ++n));"
  }
}
```

Die Datei zum Signieren als `.omat` speichern. Das gesamte Paket ist auf 256 KiB begrenzt. Je Ansicht sind bis zu 32.768 Zeichen HTML, 16.384 Zeichen CSS und 65.536 Zeichen JavaScript möglich. JavaScript läuft in einem Dedicated Worker und verwendet die folgenden Funktionen.

| Funktion | Zweck |
| --- | --- |
| `omat.surface` | `device` oder `companion` |
| `omat.onAction((action, values) => …)` | Auf eine Schaltfläche mit `data-action` reagieren. Eingabewerte stehen unter ihrem `name` zur Verfügung. |
| `omat.text(id, value)` | Inhalt eines Elements als Text setzen |
| `omat.value(name, value)` | Ein benanntes Eingabefeld ändern |
| `omat.render(html)` | Den Inhalt durch neu geprüfte Elemente ersetzen |
| `await omat.invoke(payload)` | Das freigegebene eigene Backend aufrufen und dessen `result` empfangen |

Für asynchrone Arbeit eine Funktion definieren und aufrufen. Das Skript wird in einer Funktion ausgeführt. Die Oberfläche unterstützt Absätze, Überschriften, Tabellen, Listen, Text- und Zahleneingaben, Schaltflächen und Fortschrittsanzeigen. Bei IDs, Namen und Aktionen mit einem Buchstaben beginnen und bis zu 62 weitere Buchstaben, Ziffern, Unterstriche oder Bindestriche verwenden. Die genaue Auswahl steht im [Frame-Renderer](../deviceapp/src/apps/marketplace/sandbox/bootstrap.js).

### Backend mit Zustand

In `manifest.backend.image` die exakte GHCR-Referenz eintragen. Nur für die erlaubten Oberflächen `backend.invoke` in das jeweilige Berechtigungsarray aufnehmen. Jeder Aufruf erhält einen neuen Container. Sein Prozess liest ein JSON-Objekt mit `surface`, `payload` und dem bisherigen `state` von stdin. Beim ersten Aufruf ist `state` gleich `null`. Der Prozess antwortet einmal auf stdout mit `{"result": …, "state": …}`. Ohne das optionale Feld `state` bleiben die bisherigen Daten erhalten.

Die Companion API ordnet den Zustand der Installation zu. Geräte und Companion teilen sich den Zustand dieser App für dieselbe Person. Weder Patienten-ID noch Sitzung, Geräteschlüssel oder andere App-Daten gehören zur Container-Eingabe. Die App selbst muss fachliche Unterschiede der beiden Oberflächen serverseitig kontrollieren. Für parallele Änderungen prüft Omat die bisherige Zustandsversion. Bei einem Konflikt den Zustand neu lesen. Schreibaufrufe nach einem Verbindungsabbruch können bereits erfolgreich gewesen sein.

- Ein Frame darf höchstens 30 Aufrufe in einer Minute absetzen, jeweils einen zur Zeit. Die Eingabe hat höchstens 12 KiB, Ergebnis und Zustand jeweils 16 KiB. JSON-Werte dürfen maximal 16 Ebenen tief sein. Objektschlüssel mit Punkten, führendem Dollarzeichen oder den Namen `__proto__`, `prototype`, `constructor` werden abgelehnt.
- Der [Runner](../tools/omat-runner/README.md) erlaubt kurzlebige Rechenaufträge mit einer Laufzeit von bis zu fünf Sekunden. Er bietet keine dauerhaft erreichbaren Webdienste, Hintergrundjobs oder ausgehenden Netzwerkzugriff.
- Die Oberfläche verwendet ein [sandboxed iframe](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe#sandbox) mit undurchsichtiger Herkunft. Nur der mitgelieferte Renderer arbeitet mit dem DOM. Er baut erlaubte Elemente neu auf. Die Host-Kommunikation läuft über einen eigenen Nachrichtenkanal. Kamera, Mikrofon und die Omat-Anmeldung werden nicht an Apps weitergegeben.
- Eine Signatur sagt nichts über die Vertrauenswürdigkeit von Texten, die Korrektheit des Codes oder dessen Ressourcenverbrauch aus. Die isolierte Ausführung reduziert Risiken. Den Docker-Worker getrennt von sensiblen Diensten betreiben und nur geprüfte Image-Digests zulassen.

## Tests

`node tools/sync-omat-frame.mjs --check` vergleicht die beiden Frame-Implementierungen. Nach Änderungen ausschließlich unter `deviceapp/src/apps/marketplace/sandbox/` mit `node tools/sync-omat-frame.mjs` die Kopie für den Companion-Docker-Kontext aktualisieren.

Der [Integrationstest](../companion/packages/api/tests/integration/communityFlow.ts) verwendet den tatsächlichen Signaturbefehl und simuliert GitHub. Für den Test mit lokalen Docker-Jobs das Zähler-Image gemäß [Runner-Anleitung](../tools/omat-runner/README.md) bauen. Beim [API-Test mit Geräte-Server](../companion/packages/api/README.md#verification) zusätzlich `OMAT_TEST_DOCKER_IMAGE` auf dessen lokale `sha256:…`-Image-ID und `OMAT_TEST_DOCKER_SOCKET` auf den Test-Socket setzen. Der Adapter ist ausschließlich in den Tests verfügbar.
