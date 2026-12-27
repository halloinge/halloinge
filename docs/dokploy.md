# AvatarMediKi in Dokploy installieren

Die [Compose-Datei für die Komplettinstallation](../docker-compose.dokploy.full.yml) betreibt die Companion-App, die Companion-API mit Better Auth, MongoDB und den CPU-Dienst für YOLO und MediaPipe. Standardmäßig läuft dort auch die Device-App als Dienst `web`. Fotos liegen über GridFS in MongoDB.

| Betriebsart | In Dokploy ohne Runner | Auf dem Gerät |
| --- | --- | --- |
| Standard mit zwei HTTPS-Domains | Alle fünf Dienste | Browser oder Balena-Kiosk öffnet die gehostete Device-App |
| Lokale Device-App mit einer HTTPS-Domain | Vier Dienste, `web` auf null Instanzen | [Device-App und YOLO](../docker-compose.device-local.yml) laufen in Docker. Der Browser öffnet die lokale Adresse. |

Der [Balena-Standard](../docker-compose.yml) startet den Kiosk für die gehostete Device-App. Für eine Installation ohne Dokploy betreibt [Omat Zuhause](../tools/balena-home/README.md) auch die Device-App, die Companion-App, die Companion-API und MongoDB auf dem balenaOS-Gerät. Wer schon eine Companion-API betreibt, kann auch [nur die Device-App mit YOLO hinter einem Proxy](../docker-compose.dokploy.yml) installieren.

## Selfhosting mit Docker-Runner

Für Community-Apps mit eigenem Backend kannst du in beiden Betriebsarten einen Runner hinzufügen. Wähle genau eine der beiden Compose-Dateien. Beide richten die interne Verbindung zur Companion-API und das Volume `omat-approvals` für Image-Freigaben im App-Store ein.

| Umgebung | Compose-Datei | Einrichtung und Rechte |
| --- | --- | --- |
| Linux mit systemd und cgroup v2 | [docker-compose.rootless.yml](../docker-compose.rootless.yml) | Der [Rootless-Worker](../tools/omat-runner/README.md#rootless-worker-auf-linux) läuft unter einem separaten Linux-Konto ohne privilegierten Container. Wer den Runner kontrolliert, kann die Rechte des Worker-Kontos nutzen. App-Container und Host teilen sich den Kernel. |
| Eigene VM | [docker-compose.selfhost.yml](../docker-compose.selfhost.yml) | Compose startet den Worker `omat-worker` automatisch mit. Er läuft [privilegiert](https://docs.docker.com/reference/cli/docker/container/run/#privileged). Wer ihn kontrolliert, kann die Kontrolle über seinen Host erlangen. |

Für einen separat konfigurierten Docker-Daemon gibt es weiterhin das [Runner-Overlay](../tools/omat-runner/README.md#separaten-worker-anbinden).

### Neuinstallation

Richte die DNS-Namen ein und ersetze die Beispieldomains. Für einen neuen Server mit gehosteter Device-App im Repository-Stamm ausführen. Die folgenden Befehle schützen die Datei vor Zugriff durch andere Benutzer und verhindern das Überschreiben einer vorhandenen Datei.

```bash
(
  umask 077
  set -o noclobber
  bash tools/dokploy-env.sh companion.example.org device.example.org --with-runner > .env.selfhost
)
```

Für eine lokale Device-App verwende in diesem Block `bash tools/dokploy-env.sh companion.example.org --local-device --with-runner > .env.selfhost`. Das Skript erzeugt neben den üblichen Schlüsseln zwei unabhängige Zufallswerte. `OMAT_RUNNER_TOKEN` autorisiert Aufträge, `OMAT_RUNNER_ADMIN_TOKEN` die Verwaltung von Image-Freigaben. Halte die Datei geheim und sichere sie außerhalb des Repositorys.

Für die **Rootless-Variante** übernimm zusätzlich die beiden Zeilen `OMAT_ROOTLESS_UID` und `OMAT_ROOTLESS_GID` aus der [Worker-Einrichtung](../tools/omat-runner/README.md#worker-einrichten) in `.env.selfhost`. Der Worker muss auf demselben Linux-Host laufen, auf dem die Haupt-Engine den Runner startet.

- **In Dokploy** verwende die gewählte Compose-Datei als einzigen Compose-Pfad und kopiere den Inhalt von `.env.selfhost` in **Environment**. Fahre mit [Schritt 2](#2-compose-projekt-anlegen) fort.
- **Mit Docker Compose** starte die Dienste mit dem normalen Compose-Konto. Der folgende Befehl verwendet den Rootless-Worker. Für den privilegierten Worker auf einer eigenen VM ersetze den Dateinamen durch `docker-compose.selfhost.yml`. Richte HTTPS und das Routing zum Dienst `companion` und gegebenenfalls zu `web` über einen Reverse Proxy im Compose-Netz ein. Die Domain-Zuordnung steht in [Schritt 2](#2-compose-projekt-anlegen).

```bash
docker compose --env-file .env.selfhost -f docker-compose.rootless.yml up -d --build --wait
```

Bei einer leeren Instanz erhält das erste lokale Konto, das du mit `BETTER_AUTH_SETUP_TOKEN` registrierst, automatisch die Rolle `runner-admin`. Mit der Gruppenverwaltung kannst du dann unter **Apps → App-Store → Aus GitHub installieren** den geprüften Image-Digest freigeben. Die globale Rolle `admin` wird dabei nicht vergeben. Um auf die automatische Vergabe zu verzichten, setze vor der ersten Registrierung `OMAT_RUNNER_BOOTSTRAP_ADMIN=false`. [Schritt 4](#4-erstes-konto-anlegen-und-gerät-verbinden) beschreibt Registrierung und Kopplung.

### Bestehende Installation erweitern

1. Sichere die Daten und verwende denselben [Compose-Projektnamen](https://docs.docker.com/compose/how-tos/project-name/), dieselben Volumes und die bisherigen Zugangsdaten. Die Umstellung erfolgt nur, wenn du den Compose-Pfad änderst.
2. Erzeuge fehlende Runner-Tokens mit `bash tools/dokploy-env.sh --runner-only`. Übernimm nur die fehlenden Werte in die vorhandene Umgebung. Lass die übrigen Schlüssel unverändert.
3. Für Rootless richte den [Linux-Benutzerdienst](../tools/omat-runner/README.md#rootless-worker-auf-linux) ein und ergänze die beiden ausgegebenen Variablen. Läuft bereits der privilegierte Worker, [stoppe und entferne ihn gezielt](../tools/omat-runner/README.md#compose-starten), bevor du umstellst. Die Freigaben bleiben im selben Compose-Projekt erhalten.
4. Wähle im bestehenden Projekt die passende Compose-Datei aus der Tabelle und deploye erneut. Bereits angelegte Konten behalten ihre Rechte. Wenn die nötige Rolle fehlt, [weise sie dem geprüften Konto zu](../tools/omat-runner/README.md#betreiberkonto-verwalten).
5. Hast du den Worker gewechselt, deaktiviere die bisher aktiven Apps mit Backend und aktiviere sie erneut. Dabei lädt der neue Worker die freigegebenen Images.

Hast du schon einen separaten Runner, kannst du dessen bisherige Konfiguration weiterverwenden. Bei einem Wechsel auf den integrierten Runner werden die dynamischen Freigaben eines externen Workers nicht automatisch in `omat-approvals` übertragen. Prüfe die verwendeten Images erneut und erteile die nötigen Freigaben im App-Store.

## 1. Domains und Zugangsdaten vorbereiten

Für den Standard-Stack ohne Runner richte die benötigten DNS-Namen auf den Dokploy-Server ein. Ersetze die Beispieldomains und verwende bei der Neuinstallation genau einen der folgenden Befehle im Repository-Hauptverzeichnis. Für die Standardinstallation mit gehosteter Device-App verwende

```bash
bash tools/dokploy-env.sh companion.example.org device.example.org
```

Für die lokale Device-App verwende stattdessen

```bash
bash tools/dokploy-env.sh companion.example.org --local-device
```

Diese Variante setzt `HOSTED_DEVICE_REPLICAS=0` und `LOCAL_DEVICE_ORIGIN=http://127.0.0.1:3000`. Dokploy kann das Image von `web` weiterhin bauen. Es läuft dabei keine serverseitige Instanz der Device-App. Der zentrale YOLO-Dienst bleibt für die Companion-API verfügbar.

Gib nur die Hostnamen in Kleinbuchstaben an. Kopiere die gesamte Ausgabe vertraulich in das Feld **Environment** des Compose-Projekts in Dokploy. Verwahre die Werte zusätzlich in einem Passwortmanager. Lege sie weder im Git-Repository noch in den Build-Argumenten ab.

Das Skript erzeugt getrennte Zufallswerte für die beiden MongoDB-Passwörter, Better Auth, den Einrichtungscode und die Verschlüsselung von Kalender-, ANABOX- und Spotify-Daten. Bei Updates bleiben diese Werte erhalten. **Erzeuge sie nur bei einer Neuinstallation.**

## 2. Compose-Projekt anlegen

1. Erstelle in Dokploy einen Dienst vom Typ **Docker Compose** mit diesem Git-Repository und dem gewünschten Branch als Quelle. Die Builds brauchen den Quellcode aus dem Repository.
2. Wähle das Repository-Hauptverzeichnis und genau einen Compose-Pfad. Für den Standard-Stack gilt `./docker-compose.dokploy.full.yml`, für den [Stack mit Runner](#selfhosting-mit-docker-runner) je nach Worker `./docker-compose.rootless.yml` oder `./docker-compose.selfhost.yml`. Verwende Docker Compose mit Unterstützung für [Inline-Konfigurationen](https://docs.docker.com/reference/compose-file/configs/) (ab 2.23.1).
3. Speichere die erzeugten Variablen unter **Environment**. Zusätzliche Funktionen kannst du später freischalten.
4. Lege unter **Domains** die benötigten Zuordnungen mit Pfad `/`, HTTPS und Zertifikat an. Verwende die internen Containerports. Bei lokaler Device-App entfällt die zweite Zeile.

| Beispiel für den Hostnamen | Dienst | Port | Aufgabe |
| --- | --- | ---: | --- |
| `companion.example.org` | `companion` | 80 | Web-App, API, Anmeldung und WebSockets unter `/v1/` |
| `device.example.org` | `web` | 3000 | Device-App einschließlich `/realtime` und `/calls` |

5. Starte **Deploy**. Der erste Build lädt unter anderem Chromium, FFmpeg, PyTorch und die Modelle. Plane dafür Zeit und freien Speicherplatz ein. Die Container warten beim Start auf die benötigten Healthchecks.

[Dokploy richtet das Routing über Traefik ein](https://docs.dokploy.com/docs/core/docker-compose/domains). Nginx im Dienst `companion` leitet `/v1/` einschließlich WebSockets an `companion-api` weiter. Belasse `mongo`, `companion-api` und `yolo` ohne öffentliche Domain und ohne Hostports. Die API rechnet mit zwei Proxys, die Device-App mit einem. Bei geänderter Proxy-Kette sind die vertrauenswürdigen Hops anzupassen. Unterdrücke sensible URL-Parameter in Zugriffslogs. Verwende zunächst eine API-Instanz, da Anrufräume im Arbeitsspeicher liegen.

## 3. Nur bei lokaler Device-App

Auf dem Zielgerät mit Docker Compose im selben Release-Checkout ausführen. Ersetze den Hostnamen durch die öffentliche Companion-Domain. Für den Gerätebetrieb reichen der Hostname und bei Bedarf gerätespezifische Einstellungen. Die Dokploy-Zugangsdaten bleiben auf dem Server.

```bash
COMPANION_HOST=companion.example.org docker compose -f docker-compose.device-local.yml up -d --build --wait
curl -fsS http://127.0.0.1:3000/healthz
```

Öffne im Browser auf demselben Gerät `http://127.0.0.1:3000/`. Bei einem Kiosk entspricht das der `KIOSK_URL`. Der Port ist nur an die Loopback-Adresse gebunden. Verwende exakt diese Adresse, da der Browser die konfigurierte Herkunft an die Companion-API übermittelt. Bei belegtem Port setze z. B. `LOCAL_DEVICE_PORT=31873` beim lokalen Compose-Aufruf und in Dokploy `LOCAL_DEVICE_ORIGIN=http://127.0.0.1:31873`. Passe auch die Kiosk-URL an.

Das Gerät führt Express, die Oberfläche und die lokale Bilderkennung aus. Anmeldung, Kopplung, Synchronisation und Anrufvermittlung benötigen eine Verbindung zur Companion-API. Die Docker-Variante steuert kein Host-WLAN. Prüfe Speicherbedarf, Kamera, Ton und Startverhalten am Zielgerät.

Bei einer bestehenden Installation bleiben Projektname, Datenbankvolumes und Schlüssel erhalten. Für den Wechsel auf lokal nur die zwei oben genannten Variablen hinzufügen und die Domain für `web` entfernen. Für die Rückkehr beide Variablen entfernen und `DEVICE_HOST` sowie die HTTPS-Domain für `web` wieder einrichten. Eine neue Browseradresse benötigt eine eigene Kopplung.

## 4. Erstes Konto anlegen und Gerät verbinden

1. Öffne `https://companion.example.org/v1/session/config`. Eine leere Installation mit eingerichtetem Token und ohne OIDC meldet `{"provider":null,"setup":true}`. Nach der Ersteinrichtung entfällt das Feld `setup`. Bei gehosteter Device-App prüfe auch `https://device.example.org/healthz`.
2. Öffne die Companion-App. Der Assistent **AvatarMediKi einrichten** erscheint bei einer leeren Installation automatisch. Verwende den Wert von `BETTER_AUTH_SETUP_TOKEN` als Einrichtungscode und ein eigenes Passwort mit mindestens zwölf Zeichen.
3. Entferne nach der ersten erfolgreichen Registrierung nur `BETTER_AUTH_SETUP_TOKEN` aus **Environment** bzw. deiner lokalen Umgebungsdatei und deploye erneut. Die weiteren lokalen Konten legst du über Einladungen an. Aktiviere unter **Konto** die Zwei-Faktor-Anmeldung und sichere die Wiederherstellungscodes.
4. Lege eine Gruppe und die betreute Person an. Öffne die Device-App auf dem Zielgerät. Wähle in der Companion-App unter Geräte **QR-Code scannen** oder **Code eingeben**. Jeder Browser wird einzeln gekoppelt.

Eine bestehende Installation mit vorhandenen Konten benötigt eine [geprüfte Zuordnung der Identitäten](companion-auth.md#bestehende-konten-umstellen). Der Einrichtungscode ist nur für eine leere Installation vorgesehen.

## Optionale Dienste

| Funktion | Einstellung in Dokploy |
| --- | --- |
| KI-Dialog und OpenAI-Analysen | `OPENAI_API_KEY` serverseitig setzen. Die Modellnamen können in der Compose-Umgebung angepasst werden. |
| OIDC, z. B. Keycloak | `OIDC_ISSUER`, `OIDC_CLIENT_ID` und `OIDC_CLIENT_SECRET` gemeinsam setzen. [Callback registrieren](companion-auth.md#optionales-oidc-beispielsweise-keycloak). |
| OpenHealth-Vorschau | `OPENHEALTH_FHIR_BASE_URL` bleibt leer. Nur auf isolierten Testsystemen mit [synthetischen Daten](companion-auth.md#openhealth-mit-synthetischen-testdaten) aktivieren. |
| Wetter und Heimautomatisierung | `OPENWEATHERMAP_API_KEY` und `WEATHER_LOCATION` bzw. `HOME_ASSISTANT_URL`, `HOME_ASSISTANT_TOKEN`, `HOME_ASSISTANT_ENTITIES`. Der Server braucht eine Netzwerkroute zum Heimnetz. |
| Videoanrufe | `WEBRTC_ICE_SERVERS` wird über die Sitzung und die Laufzeitkonfiguration der Device-App an die Browser übergeben. Keine privaten Servergeheimnisse eintragen. |

Die Installation betreibt keine externen Anbieter, Mailserver oder Hardwaredienste. Funktionen mit externen APIs benötigen eigene Zugangsdaten. Auf einem Raspberry Pi kann der vorhandene Kiosk die HTTPS-Adresse der Device-App öffnen. Die WLAN-Steuerung bleibt im gehosteten Container deaktiviert.

## Betrieb und Fehlersuche

- **Updates** verwenden denselben Projektnamen und dieselben Volumes. Sichere `mongo-data` und `mongo-config` konsistent, etwa bei gestoppter Datenbank, und teste die Wiederherstellung. Sichere die Schlüssel separat. Das Löschen der Volumes entfernt die Daten.
- **Runner-Freigaben** liegen im Volume `omat-approvals`. Sichere es bei gestopptem Runner und prüfe vor einer Wiederherstellung, welche Freigaben inzwischen widerrufen wurden. Nur der privilegierte Worker verwendet `omat-worker-data` für den Image-Cache und `omat-worker-socket` für den Unix-Socket. Halte Runner und Worker ohne öffentliche Domain und ohne Hostports.
- **Bei Startproblemen** prüfe zuerst den Worker, dann `omat-runner`. Für Rootless prüfe als Worker-Konto `systemctl --user status docker` und [erstelle den Runner nach einem Daemon-Neustart neu](../tools/omat-runner/README.md#nach-einem-neustart-des-rootless-daemons). Für den privilegierten Worker prüfe in Dokploy den Dienst `omat-worker`. Der Runner prüft den Zugriff auf den Socket, die [Ressourcenlimits des Workers](../tools/omat-runner/README.md#separaten-worker-anbinden) und den Zugang zur Freigabeliste. Dafür muss noch kein App-Image freigegeben sein.
- **MongoDB startet nicht**. Die Ersteinrichtung erzeugt den Benutzer `companion` mit Schreib- und Leserechten nur für seine Datenbank. Bei vorhandenem Volume bleiben die Passwörter in MongoDB bestehen. Ändere sie bei einer Rotation auch in der Datenbank. Verwende für `MONGO_APP_PASSWORD` URL-sichere Hexadezimalwerte wie im Skript.
- **Anmeldung oder Kopplung schlägt fehl**. Prüfe DNS, TLS, den öffentlichen Hostnamen und die beiden Domain-Zuordnungen. Bei Git-Installationen nach Änderung von `COMPANION_HOST` oder `WEBRTC_ICE_SERVERS` das Web-Image neu bauen. Beim vorgefertigten Image genügt ein neues Deployment mit den geänderten Umgebungswerten.
- **Device-App wartet**. Prüfe die Logs und den Healthcheck von `yolo`. Beim ersten Build müssen die Paketquellen und die Modell-Downloads erreichbar sein. Die Companion-App kann unabhängig davon starten.
