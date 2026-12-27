# Omat-Runner für Community-Backends

Der Runner startet für jeden Aufruf eines freigegebenen App-Backends einen kurzlebigen Docker-Container. Als Eingabe dient ein JSON-Dokument auf der Standardeingabe. Die Companion API hält den Zustand pro Installation und entscheidet, welche Person und welches Gerät den Aufruf auslösen dürfen. Der Runner bekommt weder Geräte- noch Datenbankzugang. Er bietet keinen allgemeinen Zugang zu Docker über HTTP.

## Selbsthosting

Apps ohne Docker-Backend funktionieren auch ohne Runner. Eine App mit Docker-Backend braucht zwei Freigaben. Der Betreiber prüft das Image und erlaubt dessen exakten Digest. Anschließend kann die Gruppenverwaltung die App über die Companion App installieren und den Gerätezugriff festlegen.

### Rootless-Worker auf Linux

Mit [docker-compose.rootless.yml](../../docker-compose.rootless.yml) kannst du Omat ohne eigene VM und ohne privilegierten Worker betreiben. Die systemweite Docker Engine startet den Compose-Stack. Ein zweiter Docker-Daemon läuft als systemd-Benutzerdienst auf demselben Linux-Host und führt ausschließlich App-Backends aus. Nur `omat-runner` erhält dessen Unix-Socket `/run/user/<UID>/docker.sock`. Der Socket der Haupt-Engine bleibt außerhalb des Stacks. Auch das [Docker-in-Docker-Image mit Rootless Docker](https://docs.docker.com/engine/security/rootless/tips/#rootless-docker-in-docker) würde weiterhin `--privileged` erfordern.

**Wer den Runner übernimmt, kann über den [Docker-Socket](https://docs.docker.com/engine/security/#docker-daemon-attack-surface) den Worker steuern und mit den Rechten des Worker-Kontos auf Dateien zugreifen.** Halte dieses Konto frei von Zugangsdaten und anderen Diensten. App-Container und Host teilen sich den Kernel. Für eine stärkere Trennung bei fremdem Code empfiehlt sich weiterhin eine eigene VM.

#### Linux-Host vorbereiten

Diese Variante setzt eine klassische, systemweite Docker Engine ohne `userns-remap` voraus. Der Runner muss über die numerische Gruppen-ID des Sockets auf den Worker zugreifen können. Die Linux-Administration bereitet den Host einmalig vor.

1. Richte ein eigenes Login-Konto wie `omat-worker` mit eigener Gruppe und eigenem Home-Verzeichnis ein. Das Konto darf weder `sudo`-Rechte noch Zugriff auf `/var/run/docker.sock` haben. Schließe die Gruppen `root`, `docker`, `sudo` und `wheel` aus. Prüfe, dass `/etc/subuid` und `/etc/subgid` dem Konto jeweils einen eigenen, überschneidungsfreien Bereich mit mindestens 65.536 IDs zuweisen.
2. Installiere die [Voraussetzungen für Docker Rootless](https://docs.docker.com/engine/security/rootless/#prerequisites). Bei Debian oder Ubuntu mit Docker CE sind das insbesondere `uidmap` und `docker-ce-rootless-extras`. Die Haupt-Engine läuft weiter.
3. Der Runner erfordert systemd, cgroup v2, CPU-, Speicher-, Swap- und Prozesslimits sowie das Docker-Standardprofil für seccomp. Fehlt etwa der CPU-Controller, ergänze die [Delegierung](https://docs.docker.com/engine/security/rootless/tips/#limiting-resources) nur für das Worker-Konto mit `sudo systemctl edit "user@$(id -u omat-worker).service"`. Trage im Editor den folgenden Abschnitt ein.

```ini
[Service]
Delegate=cpu memory pids
```

Aktiviere mit `sudo loginctl enable-linger omat-worker` den Start beim Booten und den Weiterbetrieb nach der Abmeldung. Läuft der Benutzer-Manager bereits, wird eine geänderte Delegierung nach dessen Neustart wirksam. Plane dafür ein Wartungsfenster ein.

#### Worker einrichten

Melde dich direkt als `omat-worker` an, etwa per SSH. Ein Wechsel per `sudo su` kann die [Erkennung der systemd-Sitzung](https://docs.docker.com/engine/security/rootless/troubleshoot/#unable-to-install-with-systemd-when-systemd-is-present-on-the-system) verhindern. Du kannst dem Konto allein das [Einrichtungsskript](rootless-setup.sh) bereitstellen. Die Datei `.env.selfhost` bleibt beim Compose-Konto.

```bash
bash tools/omat-runner/rootless-setup.sh
```

Das Skript prüft die Voraussetzungen, richtet bei Bedarf den Dienst über `dockerd-rootless-setuptool.sh` ein und prüft den Daemon sowie den Socket (Modus `0660` oder `1660` mit Sticky-Bit). Kopiere bei Erfolg nur die beiden Zeilen `OMAT_ROOTLESS_UID=…` und `OMAT_ROOTLESS_GID=…`. Die numerischen IDs des Worker-Kontos und der Socket-Gruppe sind keine Geheimnisse. Der Worker braucht ausgehenden Zugriff auf GHCR, um freigegebene Images zu laden.

Die Gruppen-ID stammt direkt vom Socket und kann von der primären Gruppe des Kontos abweichen. Vor dem Start eines App-Containers prüft der Runner die Socket-Rechte, den Rootless-Modus, die Identität des Daemons und die verfügbaren Ressourcenlimits. Bei einem Fehler blockiert er den Auftrag. Es gibt keinen automatischen Wechsel auf die Haupt-Engine.

#### Compose starten

Wechsle zurück zum **normalen Compose-Konto** mit Zugriff auf die Haupt-Engine. Erzeuge für eine [Neuinstallation](../../docs/dokploy.md#neuinstallation) die Datei `.env.selfhost` mit `--with-runner`. Bei einer [bestehenden Installation](../../docs/dokploy.md#bestehende-installation-erweitern) behältst du die bisherigen Schlüssel. Ergänze die beiden Zeilen aus dem Skript in dieser Datei.

**Die folgenden zwei Befehle gelten nur für den Wechsel vom privilegierten Worker.** Sichere die Daten und bei gestopptem Runner das Volume `omat-approvals`. Verwende bei allen Aufrufen denselben Compose-Projektnamen wie bisher, damit die Freigaben erhalten bleiben. Entferne gezielt den alten Worker-Container, da er sonst als verwaister privilegierter Dienst weiterlaufen kann. Die Volumes bleiben erhalten.

```bash
docker compose --env-file .env.selfhost -f docker-compose.selfhost.yml stop omat-runner omat-worker
# Jetzt das Freigabe-Volume sichern.
docker compose --env-file .env.selfhost -f docker-compose.selfhost.yml rm omat-worker
```

Starte im Repository-Stamm den Rootless-Stack.

```bash
docker compose --env-file .env.selfhost -f docker-compose.rootless.yml up -d --build --wait
```

Auf einer leeren Instanz erhält das erste lokale Konto mit Einrichtungscode standardmäßig `runner-admin`. Danach kannst du [Images im App-Store freigeben](#docker-freigaben-im-app-store). Beim Wechsel hat der neue Worker einen eigenen, leeren Image-Cache. Deaktiviere die bisher aktiven Apps mit Docker-Backend in der Companion App und aktiviere sie erneut, damit der Worker die freigegebenen Images lädt.

#### Nach einem Neustart des Rootless-Daemons

Der Runner bindet nur die einzelne Socket-Datei ein. Wenn der Daemon sie beim Neustart ersetzt, erstelle den Runner nach dem Start des Daemons mit dem Compose-Konto neu.

```bash
docker compose --env-file .env.selfhost -f docker-compose.rootless.yml up -d --no-deps --force-recreate --wait omat-runner
```

### Runner und Worker gemeinsam starten

Für eine eigene VM kannst du [docker-compose.selfhost.yml](../../docker-compose.selfhost.yml) als einzige Compose-Datei wählen. Die [Anleitung für Neuinstallation und Umstieg](../../docs/dokploy.md#selfhosting-mit-docker-runner) zeigt die Befehle für Docker Compose und die Einstellungen für Dokploy. Compose erstellt automatisch die benötigten Volumes und das interne Netz zwischen Companion API und Runner. Die beiden separaten Tokens für Aufträge und Freigaben liefert `tools/dokploy-env.sh` mit `--with-runner` bei einer Neuinstallation oder mit `--runner-only` für eine bestehende Installation.

Der Dienst `omat-worker` betreibt Docker-in-Docker und läuft [privilegiert](https://docs.docker.com/reference/cli/docker/container/run/#privileged). Wer den Worker kontrolliert, kann die Kontrolle über seinen Host erlangen. Nutze dafür eine dedizierte VM. Der Runner greift über das gemeinsame Volume `omat-worker-socket` auf den eigenen Unix-Socket des Workers zu. Der Docker-Socket des Hosts bleibt außerhalb der Container. Weder Runner noch Worker veröffentlichen Ports. Der Worker benötigt ausgehenden Zugriff auf GHCR, um freigegebene Images in `omat-worker-data` zu laden.

Die Freigaben im App-Store liegen im Volume `omat-approvals`. Die Verwaltung ist sofort eingerichtet. Auf einer leeren Instanz bekommt das erste lokale Konto mit Einrichtungscode standardmäßig die Rolle `runner-admin`. Mit `OMAT_RUNNER_BOOTSTRAP_ADMIN=false` vor der Registrierung kannst du diese Vergabe ausschalten. Für vorhandene Konten und spätere Änderungen siehe [Betreiberkonto verwalten](#betreiberkonto-verwalten).

### Separaten Worker anbinden

Wenn du einen gesonderten Docker-Daemon betreibst, verwende den Standard-Stack mit den folgenden Overlays.

1. Einen separaten Docker-Daemon für die Ausführung der App-Container einrichten, vorzugsweise [Docker Rootless](https://docs.docker.com/engine/security/rootless/) mit eigenem Betriebssystemkonto oder eine dedizierte VM. Den Socket des Omat-Produktionsdaemons aus diesem Dienst heraushalten. Die Kontrolle über einen [Docker-Socket](https://docs.docker.com/engine/security/#docker-daemon-attack-surface) umfasst alle Operationen des Daemons, auch bei schreibgeschütztem Bind-Mount. Der Runner gehört zur vertrauenswürdigen Infrastruktur.
2. Unter Linux mit `docker info` die verfügbaren Begrenzungen prüfen. Der Runner verlangt cgroup v2, einen aktiven cgroup-Treiber, CPU-Quota, Speicher-, Swap- und Prozesslimits und das eingebaute seccomp-Profil. Rootless Docker benötigt passende [Controller-Delegierung über systemd](https://docs.docker.com/engine/security/rootless/tips/#limiting-resources). Der Daemon benötigt für neue Images Zugang zur öffentlichen GitHub Container Registry. Für den Offline-Betrieb das geprüfte Image vorab mit der vollständigen Digest-Referenz in diesem Daemon bereitstellen.
3. Die Werte aus [.env.example](.env.example) in der Deployment-Konfiguration hinterlegen. Den Runner-Token mit `openssl rand -hex 32` erzeugen und nur dem Runner und der Companion API zugänglich machen. `OMAT_DOCKER_SOCKET` auf den absoluten Unix-Socket des gesonderten Workers setzen. `OMAT_RUNNER_UID` und `OMAT_RUNNER_GID` geben die numerischen IDs des Socket-Eigentümers für den Runner-Prozess an.
4. Zwischen Freigaben im App-Store und einer festen Liste wählen. Beide Verfahren lassen sich kombinieren. Der Runner akzeptiert ausschließlich `ghcr.io/organisation/anwendung@sha256:<64 kleine Hex-Zeichen>`. Prüfen, ob der veröffentlichte Digest zur geprüften Version gehört und die Plattform des Workers unterstützt. Für einen Raspberry Pi empfiehlt sich ein Image mit Linux/ARM64-Unterstützung.

Die folgenden Compose-Befehle laufen im Repository-Stamm. Das Overlay [compose.yml](compose.yml) ergänzt ein internes Netzwerk zwischen Companion API und Runner, setzt den internen Endpunkt `http://omat-runner:8787` und veröffentlicht keinen Port.

### Separaten Worker für UI-Freigaben einrichten

Die folgenden Schritte sind einmal pro separat betriebenem Runner nötig. Bei `docker-compose.rootless.yml` und `docker-compose.selfhost.yml` kannst du direkt zu [Docker-Freigaben im App-Store](#docker-freigaben-im-app-store) springen.

1. Mit einem weiteren Aufruf von `openssl rand -hex 32` einen unabhängigen Wert für `OMAT_RUNNER_ADMIN_TOKEN` erzeugen. Das [Zusatzoverlay](compose.approvals.yml) stellt ihn ausschließlich der Companion API und dem Runner bereit. Beide Tokens müssen verschieden sein und bleiben auf dem Server.
2. Für `OMAT_RUNNER_APPROVALS_DIR` einen absoluten Pfad zu einem eigenen persistenten Verzeichnis auf dem Host setzen. Es muss vor dem Start existieren, der UID des Runner-Prozesses gehören und Modus `0700` haben. Beispielsweise als entsprechender Systembenutzer `mkdir -m 700 "$HOME/omat-approvals"` ausführen und den vollständigen Pfad einsetzen. Die Companion API erhält keinen direkten Zugriff auf das Verzeichnis.
3. Die Serververwaltung braucht eine aktive Companion-Sitzung, die lokale App-Verwaltung und die serverweite Rolle `runner-admin` oder `admin` in `companionIdentities.roles`. Eine Gruppenverwaltung allein kann keine Images genehmigen. Für die reine UI-Verwaltung darf `OMAT_RUNNER_IMAGES` leer bleiben.

```bash
docker compose -f docker-compose.dokploy.full.yml -f tools/omat-runner/compose.yml -f tools/omat-runner/compose.approvals.yml config --quiet
docker compose -f docker-compose.dokploy.full.yml -f tools/omat-runner/compose.yml -f tools/omat-runner/compose.approvals.yml up -d --build
```

### Betreiberkonto verwalten

Für Freigaben braucht das Konto eine aktive Companion-Sitzung, die lokale App-Verwaltung und die serverweite Rolle `runner-admin` oder `admin`. Für ein bestehendes Konto ohne globale Adminrechte kann der Betreiber die Zusatzrolle einmal über das [Verwaltungsskript](../../companion/packages/api/scripts/runner-admin.mjs) vergeben. Dazu die Kennung `_id` des geprüften Kontos aus der Sammlung `authUsers` verwenden. Die 24-stellige ID bezeichnet das Anmeldekonto. Die Personen- und Gerätekennungen sind dafür ungeeignet. Im laufenden Container `companion-api` mit dessen bestehendem Datenbankzugang ausführen und anschließend den App-Store neu laden.

```bash
node /app/packages/api/scripts/runner-admin.mjs grant "${AUTH_USER_ID:?AUTH_USER_ID auf die geprüfte Konto-ID setzen}"
```

Zum Entziehen der Zusatzrolle `grant` durch `revoke` ersetzen. Die globale Rolle `admin` behält ihre Rechte. Bereits erteilte Image-Freigaben bleiben bestehen.

### Docker-Freigaben im App-Store

In der Companion App unter **Apps → App-Store → Aus GitHub installieren** das Release prüfen. Herkunft, Signaturschlüssel, Quellcode und exakten Image-Digest vor der Freigabe prüfen. **Image serverweit freigeben** erlaubt allen Gruppen auf diesem Server die Verwendung des Digests. Erst die anschließende Installation lädt das Image und legt die Gerätefreigaben für die gewählte Person fest. Ein neuer Digest benötigt eine neue Freigabe.

Unter **App-Store → Docker-Freigaben** lassen sich die genehmigten Images einsehen und UI-Freigaben serverweit widerrufen. Änderungen gelten ohne Neustart. Der Runner blockiert neue Aufträge für den widerrufenen Digest, bricht laufende Aufträge ab und verwirft deren Ergebnisse. Die gespeicherten App-Daten bleiben erhalten. Die Deinstallation einer App ändert die serverweite Liste nicht.

Der Runner speichert bis zu 256 dynamische Freigaben in `approvals.sqlite` (Modus `0600`) mit der integrierten SQLite-Unterstützung von Node.js 24. Für Sicherungen den Runner anhalten und das Verzeichnis sichern. Nach einer Wiederherstellung vor dem Neustart prüfen, ob inzwischen widerrufene Freigaben enthalten sind. Eine leere Datenbank startet ohne dynamische Freigaben. Bei ungültigen Rechten oder einer beschädigten Datenbank scheitert der Start.

### Feste Freigaben über die Serverkonfiguration

Ohne UI-Freigaben mindestens eine geprüfte Image-Referenz in `OMAT_RUNNER_IMAGES` eintragen. Mehrere Referenzen mit Komma trennen. Im kombinierten Betrieb haben feste Einträge Vorrang. Beim Start mit aktivierter UI-Verwaltung entfernt der Runner doppelte Freigaben aus der dynamischen Liste. Fest konfigurierte Images lassen sich nur über die Serverkonfiguration entfernen.

```bash
docker compose -f docker-compose.dokploy.full.yml -f tools/omat-runner/compose.yml config --quiet
docker compose -f docker-compose.dokploy.full.yml -f tools/omat-runner/compose.yml up -d --build
```

Ändert sich die feste Liste, den Runner mit der geänderten Konfiguration neu erstellen. Im kombinierten Betrieb das Zusatzoverlay bei jedem Compose-Aufruf mit angeben. Für ein Update zunächst beide Digests erlauben und den alten erst nach der Umstellung aller Installationen entfernen. Bereits geladene Images bleiben im Docker-Cache und belegen dort Platz. Einen eigenen Speicherbereich mit Quota für den Worker vorsehen.

### Direkter Start ohne Compose

Auf einem separaten Runner-System mit Node.js 24 und Docker CLI die Variablen `OMAT_DOCKER_SOCKET` und `OMAT_RUNNER_TOKEN` setzen. Für feste Freigaben `OMAT_RUNNER_IMAGES` setzen, für die UI-Verwaltung `OMAT_RUNNER_ADMIN_TOKEN` und `OMAT_RUNNER_APPROVALS_DIR` wie oben einrichten. Mit `node tools/omat-runner/server.mjs` starten. Der Dienst lauscht standardmäßig auf `127.0.0.1:8787`. Die Companion API auf demselben Host nutzt `OMAT_RUNNER_URL=http://127.0.0.1:8787` und dieselben aktivierten Tokens. Bei getrennten Hosts einen privaten TLS-Endpunkt vor den Runner schalten und den Netzwerkzugriff auf die Companion API beschränken. Die optionalen Einstellungen `OMAT_RUNNER_HOST` und `OMAT_RUNNER_PORT` steuern die Bind-Adresse. `0.0.0.0` nur im dedizierten internen Netz verwenden.

## Protokoll und Laufzeit

Alle Endpunkte erwarten HTTP POST, `Content-Type: application/json` sowie `Authorization: Bearer <Token>`. Der Dienst akzeptiert ausschließlich die beschriebenen Felder. Für die drei Auftragsendpunkte gilt `OMAT_RUNNER_TOKEN`.

| Pfad | Eingabe | Verhalten |
| --- | --- | --- |
| `/v1/check` | `{ "image": "…" }` | Prüft nur die Freigabe und meldet `{ "ready": true }`. |
| `/v1/prepare` | `{ "image": "…" }` | Prüft den Worker und das Image, lädt bei Bedarf den Digest und meldet `{ "ready": true }`. |
| `/v1/run` | `{ "image": "…", "input": { "surface": "device", "payload": {}, "state": null } }` | Startet einen Container aus dem geprüften lokalen Image und liefert dessen Ergebnis. |

Die folgenden Endpunkte sind optional und akzeptieren ausschließlich `OMAT_RUNNER_ADMIN_TOKEN`. Änderungen sind idempotent. Bei festen Einträgen oder ausgeschöpfter Kapazität für eine neue Freigabe antwortet der Runner mit HTTP 409.

| Pfad | Eingabe | Verhalten |
| --- | --- | --- |
| `/v1/approvals/list` | `{}` | Liefert dynamische und feste Freigaben als `{ "images": [], "staticImages": [] }`. |
| `/v1/approvals/approve` | `{ "image": "…" }` | Speichert die Freigabe ohne Download und meldet `{ "ready": true }`. |
| `/v1/approvals/revoke` | `{ "image": "…" }` | Entfernt die Freigabe und meldet `{ "ready": true }`. |

Nur der Inhalt von `input` erreicht die Anwendung. `surface` ist `device` oder `companion`. Die Anwendung liest bis zum Ende der Standardeingabe und schreibt genau ein JSON-Objekt mit `result` und optional `state` auf die Standardausgabe. Ohne `state` bleibt der bestehende Zustand erhalten. Das [Zähler-Beispiel](../../apps/examples/community-counter/backend/counter.mjs) zeigt beide Fälle.

- Höchstens zwei parallele Aufträge. Pro Start gelten fünf Sekunden, für die Image-Vorbereitung 85 Sekunden.
- Pro Container gelten 128 MiB Speicher, eine halbe CPU und maximal 32 Prozesse. Der Prozess läuft mit UID/GID 65532, schreibgeschütztem Dateisystem, ohne zusätzliche Fähigkeiten, mit `no-new-privileges`, ohne externe Netzwerkverbindung und ohne eingebundene Host-Verzeichnisse. Images mit eigenen Volume-Deklarationen werden abgewiesen.
- `input` hat höchstens 48 KiB. Für `result` und `state` gelten jeweils 16 KiB, für stdout insgesamt 33 KiB und für stderr 8 KiB. Docker-Logging und Healthchecks des App-Images bleiben ausgeschaltet. Unzulässige Ausgaben und Prozessfehler führen zu generischen Fehlermeldungen.
- Docker entfernt die Jobs nach dem Ende. Der Runner räumt nach Zeitüberschreitungen direkt auf und prüft beim Start sowie alle 30 Sekunden, ob eigene abgelaufene Jobs übrig geblieben sind.
- Container teilen sich den Kernel ihres Workers. Vor Freigabe eines Images dessen Quellcode, Herkunft und Ressourcenverbrauch prüfen. Besonders schutzbedürftige Umgebungen sollten den Worker in einer separaten VM betreiben.

## Tests

`npm test --prefix tools/omat-runner` prüft die Sicherheitsregeln und die HTTP-Schnittstelle mit einem Ersatz für Docker. Der folgende zusätzliche Test baut das lokale Beispiel mit vorhandenem Node-Basisimage und nutzt einen echten Rootless-Daemon. Führe ihn in einer separaten Testumgebung als vorbereitetes Worker-Konto aus. Die Testhilfe ersetzt die GHCR-Referenz ausschließlich beim lokalen Nachschlagen des Images. Sie ist im Produktionsimage nicht enthalten. Mit dem Test werden weder Anwendungsdaten veröffentlicht noch fremde Community-Images gestartet.

```bash
(
  set -eu
  OMAT_ROOTLESS_UID=$(id -u)
  OMAT_DOCKER_SOCKET="/run/user/$OMAT_ROOTLESS_UID/docker.sock"
  OMAT_ROOTLESS_GID=$(stat -c %g "$OMAT_DOCKER_SOCKET")
  OMAT_TEST_COUNTER_IMAGE=$(docker --host "unix://$OMAT_DOCKER_SOCKET" build --network=none --quiet apps/examples/community-counter/backend)
  export OMAT_ROOTLESS_UID OMAT_ROOTLESS_GID OMAT_DOCKER_SOCKET OMAT_TEST_COUNTER_IMAGE
  npm test --prefix tools/omat-runner
)
```
