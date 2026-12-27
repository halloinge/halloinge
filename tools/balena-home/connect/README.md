# Omat Connect auf balenaOS

## Mit dem Gerät beginnen

Wähle beim Universal-Image **Am Gerät**. Gib einen Vornamen oder Spitznamen ein
und wähle **Einrichtung abschließen**. Der Fernzugriff bleibt ausgeschaltet.
Du brauchst weder PIN noch Konto, WLAN, Handy oder Aktivierungscode.

Öffne später im Hauptmenü rechts oben **Einstellungen**.
Der Wartungsmodus bleibt fünf Minuten aktiv. Unter **Geräte-PIN** kannst du
die Einstellungen mit sechs Ziffern schützen. Zum Entfernen ist die aktuelle PIN nötig.
Ohne PIN kann jede Person am Gerät die Einstellungen öffnen und den Fernzugriff ändern.
Verbinde das Gerät bei Bedarf unter
**WLAN** mit dem Internet und wähle **Fernzugriff → Fernzugriff einrichten**.
Aktiviere den Zugang mit dem Aufkleber oder Einmalcode. Scanne den QR-Code mit
dem Handy und bestätige die gleiche Zahl auf dem Gerät. Lege dann auf dem Handy
dein Konto für die Begleit-App an. Das lokale Profil und eine vorhandene PIN bleiben erhalten.
**Fernzugriff ändern → Fernzugriff ausschalten** trennt den Tunnel.

Die lokale Anmeldung ist für neue Einrichtungen mit der aktuellen Universal-Version verfügbar.
Bei älteren Installationen fehlt die gespeicherte Kennung des ersten Kontos. Dort bleiben
der Wartungsmodus über die Begleit-App und **Fernzugriff ändern** beim Gerätestart verfügbar.
Der [lokale Gerätetest](../README.md#lokaler-gerätetest) funktioniert ohne Tablet und Relay.

## Mit dem Handy beginnen

Für Hallo Inge Connect gibt es einen [öffentlichen Einstieg zur Begleit-App](https://web.halloinge.com/).
Wähle **Am Handy**, verbinde das Tablet mit dem WLAN und schalte den Fernzugriff frei. Scanne den QR-Code auf dem Bildschirm mit der Handykamera
oder auf der Website. Wähle „Einrichtung starten“ und bestätige den Zahlenvergleich am Tablet.
Erst danach erstellst du das Konto und das Profil. Die Anmeldung und deine Daten bleiben auf dem Gerät.

Beim nächsten Start zeigt „Handy verbinden“ die Anmeldeadresse. Du kannst sie im Browser
merken lassen. Ältere QR-Codes öffnen das Gerät direkt und funktionieren auch im Scanner der Website.
Eigene Server und „Nur lokal“ verwenden weiter ihren eigenen Zugang.
Die [Betriebsanleitung](../../companion-web/README.md) beschreibt den Webdienst und den Integrationstest.

## Universelles Image mit Einmalcode

Das USB-Image für das Dell Latitude 7320 Detachable startet mit ausgeschaltetem Fernzugriff. Alle Installationen verwenden dasselbe Image. Die folgenden Befehle laufen vom Projektverzeichnis aus. Für ein generiertes Balena-Projekt genügt der erste Befehl. Für ein bootfähiges USB-Image gelten die [Voraussetzungen des Dell-Builds](../README.md).

```sh
node tools/balena-home/prepare.mjs --universal --output /tmp/inge-projekt
bash tools/balena-home/image/build.sh /tmp/inge-usb --universal
```

Setze vor dem ersten Aufruf von `invite.sh` die Umgebungsvariable `OMAT_CONNECT_SSH_TARGET` auf dein SSH-Ziel, etwa `admin@relay.example.org`.

**Freischaltung auf dem Hallo-Inge-Server.** Ein Betreiber mit SSH-Zugang führt pro Gerät `bash tools/balena-home/connect/invite.sh` aus. Das Skript meldet den Pfad zu einer privaten Datei auf dem Mac. Gib den Code nur der vorgesehenen Person. Reine Textcodes sind standardmäßig sieben Tage gültig. Für Versand und Lagerung verwende die unten beschriebene Option `--sticker`. Jede Einladung schaltet genau ein Gerät frei. Erst die erfolgreiche Registrierung verbraucht sie. Das Image enthält weder diesen Code noch einen gemeinsamen Geräteschlüssel.

**QR-Aufkleber.** Mit Python 3 und ReportLab erzeugt `bash tools/balena-home/connect/invite.sh --sticker` einen bis zur ersten Verwendung unbefristet gültigen Code und eine private A4-Druckvorlage mit einem 90 × 50 mm großen Aufkleber. Über `PYTHON` kannst du den Python-Interpreter wählen. Für einen vorhandenen Code genügt der folgende lokale Aufruf. Er erstellt eine gleichnamige PDF neben der Textdatei und lässt die Gültigkeitsdauer unverändert.

```sh
python3 tools/balena-home/connect/sticker.py /privater/Pfad/Einmalcode-XXXXXXXX.txt
```

Bewahre beide Dateien und den Ausdruck vertraulich auf. Die erste erfolgreiche Aktivierung verbraucht den Code. Das QR-Format ist `INGE:1:` gefolgt von den 16 Großbuchstaben und Ziffern ohne Bindestriche. Die Kamera liest nur dieses Format. Die Serverwahl bleibt am Tablet. Die Bilder werden lokal verarbeitet. Erst nach Bestätigung sendet das Tablet den Code an den gewählten Betreiber. Der Assistent lädt den ZXing-Decoder aus der Device App lokal.

**Bereits gedruckte Aufkleber und Verlust.** Mit der ursprünglichen privaten Textdatei kannst du die Frist eines noch gültigen Aufklebers aufheben oder einen verlorenen Aufkleber sperren. Wähle genau einen der folgenden Befehle. Beide übertragen nur den Prüfwert an das Hallo-Inge-Relay. Eine Sperre gilt sofort. Bereits verwendete, gesperrte oder abgelaufene Codes lassen sich nicht verlängern. Bei einem bereits aktivierten Gerät verwende die Gerätesperre.

```sh
# Vorhandenen Aufkleber ab jetzt bis zur ersten Verwendung gültig lassen
bash tools/balena-home/connect/invite.sh --keep-sticker /privater/Pfad/Einmalcode-XXXXXXXX.txt

# Verlorenen, unbenutzten Aufkleber unwiderruflich sperren
bash tools/balena-home/connect/invite.sh --cancel-sticker /privater/Pfad/Einmalcode-XXXXXXXX.txt
```

### Eigenes Relay

1. Richte die Basisdomain und die Wildcard wie unter [Vorbereitung für Betreiber](#vorbereitung-für-betreiber-auf-einem-eigenen-server) beschrieben ein. Lege ein leeres Verzeichnis für die bisherigen Prüfwertdateien an und starte den aktuellen Compose-Stack. Das Volume `enrollments` muss dauerhaft erhalten bleiben. Das Relay braucht HTTPS auf Port 443 und die Connect-Sitzungsschnittstelle.
2. Erzeuge auf dem eigenen Server im Compose-Verzeichnis mit `docker compose exec -T relay python enrollment.py invite --hours 168` einen vertraulichen Code für sieben Tage. Für eine andere Dauer wähle 1 bis 720 Stunden oder für einen unbefristeten Versandcode `--no-expiry`.
3. Öffne am Gerät **Einstellungen → Fernzugriff → Fernzugriff einrichten**. Bei einer aktiven Verbindung heißt der letzte Schritt **Fernzugriff ändern**. Wähle unter **Relay-Server** die Option **Eigenes Relay**. Gib die Basisdomain ein, etwa `relay.beispiel.de`. Ein vorangestelltes `https://` ist erlaubt. Verwende keinen Pfad, Port oder Gerätenamen.
4. Gib den Einmalcode dieses Servers ein oder scanne seinen Aufkleber und bestätige die angezeigte Domain. Das Gerät behält die bisherige Auswahl, falls die Registrierung scheitert. Bereits freigeschaltete Server stehen bei der nächsten Auswahl direkt zur Verfügung.
5. Scanne den QR-Code mit der Handykamera. Bei einem eigenen Relay führt er zur Begleit-App unter der gerätespezifischen Adresse deiner Domain. Für den Standardserver führt er über `web.halloinge.com`.

**Gerät sperren.** Den ersten Teil der Geräteadresse vor dem Punkt verwenden. Auf dem Relay im Compose-Verzeichnis `docker compose exec -T relay python enrollment.py revoke GERÄTEKENNUNG` aufrufen. Das Relay prüft aktive Geräte alle zehn Sekunden. Bei Schlüsselverlust den Dienst `relay` neu starten, um auch ausstehende Tickets aller Geräte zu verwerfen. Ein auf diese Weise gesperrter Schlüssel bleibt gesperrt. Die Sperre löscht keine Nutzerdaten. Vor einer Wiederherstellung aus Sicherungen den Stand gesperrter Schlüssel und verbrauchter Codes abgleichen.

**Speicherung.** Der Dienst `companion-api` erzeugt pro Server einen zufälligen Geräteschlüssel im Volume `connect-key`. Der `connect`-Dienst liest die Auswahl und beendet den Tunnel bei „Nur lokal“. Die Konfiguration ist nur über den lokalen Kiosk erreichbar. Das Relay speichert Prüfwerte, Ablaufzeiten, Gerätekennungen und Sperren in SQLite. Die Sitzungsanmeldung sendet den Geräteschlüssel per HTTPS an den gewählten Betreiber. Beim Wechsel zu einer anderen Domain wird ein eigener Schlüssel verwendet. Das Gerät behält die Schlüssel beim Abschalten. Sichere `connect-key` zusammen mit den anderen Gerätevolumes. Sichere auf dem Server das Volume `enrollments` bei gestopptem Relay. Beim Entfernen der Volumes gehen Zuordnungen verloren.

**Tests.** Die folgenden Befehle prüfen das Einlösen der Codes und die beiden Einrichtungswege im isolierten Netzwerk.

```sh
(cd tools/balena-home/connect && python3 -B -m unittest test_enrollment.py)
OMAT_TEST_UNIVERSAL=1 OMAT_TEST_TRAEFIK=1 bash tools/balena-home/connect/test.sh
OMAT_TEST_UNIVERSAL=1 OMAT_TEST_OFFLINE=1 bash tools/balena-home/connect/test.sh
```

## Einrichtung für Familien mit personalisiertem Image

1. Verbinde das Dell mit dem Heimnetz. Omat prüft die sichere Verbindung und zeigt den QR-Code automatisch an.
2. Scanne den Code mit der normalen Handykamera und öffne den Link im Browser. Das Handy kann auch Mobilfunk nutzen.
3. Vergleiche die sechs Ziffern auf beiden Bildschirmen. Bestätige am Dell nur, wenn beide Zahlen übereinstimmen.
4. Lege beim ersten Mal das Konto und das Profil an. Speichere die Adresse der Companion-App nach der Einrichtung als Lesezeichen.

Du brauchst keine App und kein Zertifikatsprofil auf dem Handy. Der Code gilt drei Minuten und kann einmal verwendet werden. Danach bleiben zwei Minuten zum Zahlenvergleich. Nach der Freigabe bleiben 15 Minuten, um das Profil anzulegen. Bei einer Browserwarnung abbrechen und die Person informieren, die das Gerät betreut.

Wenn das Internet ausfällt, kannst du über **Zurück → Am Gerät** ein lokales Profil anlegen. Die lokale Einrichtung und Bedienung am Dell funktionieren unabhängig vom Relay. Der Handyzugriff über Connect setzt eine Internetverbindung voraus. Bei der Connect-Ausgabe ist die Companion-Anmeldung nach der ersten Handyfreigabe über das Internet erreichbar. Für eine Installation ohne Fernzugriff verwende [Omat Lokal](../README.md).

## Lokaler Integrationstest

Alle Befehle in dieser Anleitung laufen im Stammverzeichnis des Projekts. Für den Test brauchst du Docker Compose, Bash, Node.js 24 und die installierten Abhängigkeiten der Device-App und der Companion-App.

```sh
bash tools/balena-home/connect/test.sh
```

Der Test baut die Dienste, startet ein internes Docker-Netz ohne veröffentlichte Ports und simuliert das WLAN. Zwei Namen unter `connect.omat.test` zeigen auf das Test-Relay. [Pebble](https://github.com/letsencrypt/pebble) prüft beide Domänen über den tatsächlichen TLS-ALPN-01-Weg. Nur der Testcontainer und das temporäre Chromium-Profil vertrauen der Test-CA. Die Zertifikatsprüfung im Browser bleibt eingeschaltet. Auf dem Host wird kein Zertifikat installiert. Beim ersten Build werden öffentliche Abhängigkeiten heruntergeladen.

Der Test prüft fehlende Erreichbarkeit, ungültige Geräteschlüssel, QR-Decodierung mit ZXing, Freigabe, Anmeldung, Gerätezuordnung, Neustarts, Entzug und Wiederherstellung der Freigabe. Er ersetzt keinen physischen Dell- oder Handytest. Die Testadressen funktionieren nur im Testnetz.

## Hallo Inge mit gemeinsamem Traefik

Für `connect.halloinge.com` und `*.connect.halloinge.com` gelten in Cloudflare zwei A-Einträge mit „DNS only“. Das [Compose-Overlay](compose.halloinge.yml) setzt einen vorhandenen Traefik mit Docker-Provider, Netzwerk `dokploy-network` und Einstiegspunkt `websecure` voraus. Es veröffentlicht keinen eigenen Host-Port. Der Server verwendet HTTP-01 für seine Website und lässt TLS-ALPN-01 für Connect durch.

Traefik reicht TLS für die Basisdomain und die 24-stelligen hexadezimalen Gerätenamen durch. Der zweite TCP-Router nimmt auf demselben Port Verbindungen ohne TLS-ClientHello an, da SniTun mit einem Sitzungsticket beginnt. Dieser Router darf sich den Port mit keinem weiteren Dienst teilen, der solche Verbindungen braucht. Die Steuer-API bindet Port 9000 nur im privaten Compose-Netz.

Den Aufbau vor einem Update mit `OMAT_TEST_TRAEFIK=1 bash tools/balena-home/connect/test.sh` lokal prüfen. Die Testumgebung verwendet Traefik 3.8.3 und die Testdomain `connect.omat.test`.

Auf dem Server liegen die Dateien in `/srv/omat-connect`. Die dortige `.env` enthält folgende Einstellungen.

```dotenv
COMPOSE_PROJECT_NAME=omat-connect
COMPOSE_FILE=compose.yml:compose.halloinge.yml
OMAT_CONNECT_DOMAIN=connect.halloinge.com
OMAT_CONNECT_REGISTRATIONS=/srv/omat-connect/registrations
```

In diesem Verzeichnis mit `docker compose config -q` prüfen und mit `docker compose up -d --build` starten. Ein Aufruf von `https://connect.halloinge.com/` liefert regulär HTTP 404. Ein POST ohne Zugangsdaten an `/v1/session/000000000000000000000000` muss HTTP 403 liefern. Auch die Hauptseite und das Dokploy-Dashboard über HTTPS prüfen. Mit `docker compose down` im selben Verzeichnis lassen sich nur die Connect-Dienste und ihre Routen zurücknehmen. Das Zertifikatsvolume und die Registrierungsdateien bleiben erhalten.

Nur für ältere, personalisierte Images in Schritt 2 `OMAT_CONNECT_DOMAIN=connect.halloinge.com` verwenden. Nur die Prüfwertdatei nach `/srv/omat-connect/registrations/` übertragen. Bei laufendem Relay direkt mit Schritt 4 fortfahren.

## Vorbereitung für Betreiber auf einem eigenen Server

### 1. Domain und Server reservieren

Die folgende Konfiguration ist für einen eigenen, öffentlich erreichbaren Server mit freiem TCP-Port 443 vorgesehen. Ersetze `connect.example.org` in allen Schritten durch eine kontrollierte Subdomain. Die Domain selbst und `*.connect.example.org` müssen per DNS auf die öffentliche IPv4-Adresse des Relays zeigen. Alternativ kann für jedes registrierte Gerät ein eigener A-Eintrag gesetzt werden. Veröffentliche nur funktionierende Adressfamilien.

Der Server muss die Verbindungen auf TCP 443 unverändert an den Dienst `relay` weitergeben. Ein vorgeschalteter HTTP-Proxy, ein CDN mit TLS-Terminierung oder ein bereits auf diesem Port lauschendes Traefik ist mit dieser Compose-Datei nicht kompatibel. Am Heimrouter ist keine Portfreigabe erforderlich. Das Dell benötigt ausgehenden Internetzugang, insbesondere DNS, eine korrekte Uhrzeit und TCP 443 für HTTPS und SniTun.

### 2. Ein Gerät freigeben

Auf dem vertrauenswürdigen Rechner für die Image-Erstellung einmal pro Gerät ausführen.

```sh
export OMAT_CONNECT_DOMAIN=connect.example.org
profiles="$HOME/.omat-connect"
host=$(node tools/balena-home/connect/provision.mjs "$OMAT_CONNECT_DOMAIN" "$profiles")
printf '%s\n' "$host"
```

Das Skript erzeugt einen zufälligen Gerätenamen und zwei getrennte Dateien außerhalb des Projekts.

| Datei | Verwendung |
| --- | --- |
| `$profiles/$host/token` | Privater Geräteschlüssel für genau ein Dell. Vertraulich aufbewahren. |
| `$profiles/registrations/<Gerätekennung>` | SHA-256-Prüfwert für das Relay. Die Gerätekennung ist der erste Teil des Hostnamens. |

Übertrage nur die Prüfwertdatei auf den Relay-Server, beispielsweise nach `/srv/omat/registrations/`. Der Benutzer 65534 im Container benötigt Leserechte auf das eingehängte Verzeichnis und die Prüfwerte. Die Dateien müssen direkt im Verzeichnis liegen. Der Relay-Server darf keine Schreibberechtigung auf diese Freigaben erhalten.

### 3. Relay bereitstellen

Auf dem Server mit einer Kopie des Projekts ausführen, sobald DNS, Port und Gerätezulassung vorbereitet sind.

```sh
export OMAT_CONNECT_DOMAIN=connect.example.org
export OMAT_CONNECT_REGISTRATIONS=/srv/omat/registrations
docker compose -p omat-connect -f tools/balena-home/connect/compose.yml config -q
docker compose -p omat-connect -f tools/balena-home/connect/compose.yml up -d --build
```

Der Dienst `issuer` terminiert nur die HTTPS-Anfragen an die Basisdomain zur Anmeldung von Geräten. Seine Zertifikatsdaten bleiben im Volume `issuer-certs`. An Port 9000 im privaten Compose-Netz stellt `relay` Sitzungen für registrierte Geräte aus. Veröffentliche diesen Port nicht. Die Anwendung verwaltet die SniTun-Sitzungsschlüssel im Arbeitsspeicher. Nach einem Neustart melden sich die Geräte automatisch neu an.

### 4. Dell vorbereiten

**Standalone-USB-Stick**. Die [Voraussetzungen des Dell-Image-Builds](../README.md) gelten weiterhin. Wähle ein neues, privates Ausgabeverzeichnis außerhalb des Repositorys. Vermeide parallele Image-Builds mit denselben Docker-Tags.

```sh
bash tools/balena-home/image/build.sh "$HOME/omat-usb-$host" "$profiles/$host"
```

Die Datei `Omat-Connect-Dell-7320.img.gz` enthält den individuellen Geräteschlüssel im Volume `7320_connect-key`. Der Schlüssel wird ausschließlich beim letzten Provisionierungsschritt eingebunden. Das Image gehört genau einem Gerät. **Nicht veröffentlichen oder für mehrere Geräte kopieren.** Das Laufwerk ist unverschlüsselt. Bewahre es und alle Kopien sicher auf. Der Schreibvorgang mit Etcher löscht das gewählte USB-Laufwerk.

**Balena-Projekt mit separater Gerätevariable**. Für diesen Weg ein neues Verzeichnis wählen.

```sh
node tools/balena-home/prepare.mjs --connect --host "$host" --output "/tmp/omat-$host"
docker compose -f "/tmp/omat-$host/docker-compose.yml" config -q
```

Der öffentliche Hostname wird für genau dieses Gerät in den Build eingetragen. Verwende für jedes Gerät ein eigenes Ziel mit eigenem Hostnamen. Setze den Inhalt der Tokendatei als geheime Laufzeitvariable `OMAT_CONNECT_TOKEN` ausschließlich am Dienst `connect` des zugehörigen Geräts. Den Wert weder in eine Compose-Datei noch in eine Flottenvariable oder ins Frontend übernehmen. Ohne Schlüssel bleibt der QR-Code gesperrt.

### 5. Freigabe und Betrieb prüfen

Nach dem ersten Verbindungsaufbau sollte `https://<Gerätename>/.well-known/omat-connect` bei gültigem HTTPS mit `omat-ready` antworten. Vor der ersten Einrichtung blockiert das Gateway die normale Companion-App. Lediglich der Einrichtungsdialog, seine Aktionen und die Bereitschaftsprüfung sind erreichbar. Nach Abschluss schützt die bestehende Companion-Anmeldung den Zugriff auf Kontodaten. Die Webanmeldung bleibt öffentlich erreichbar. Vor einem öffentlichen Einsatz Anmeldebegrenzungen, Backups, Aktualisierungen und das Verhalten bei Geräteverlust prüfen.

Um ein Gerät mit personalisiertem Image zu sperren, verschiebe seine Prüfwertdatei auf dem Server **aus** dem eingebundenen Verzeichnis. Das Relay überprüft aktive Zuordnungen alle zehn Sekunden und trennt gesperrte Geräte. Bei Schlüsselverlust zusätzlich den Relay-Dienst neu starten, damit alle ausgegebenen Sitzungstickets ungültig werden. Für ein Ersatzgerät einen neuen Schlüssel erzeugen. Das Sperren des Relay-Zugangs löscht keine Daten auf dem Dell.

## Verbindungsweg

[SniTun](https://github.com/NabuCasa/snitun) ordnet eingehende TLS-Verbindungen anhand des Hostnamens zu. Der Dienst `connect` auf dem Gerät baut die ausgehende Verbindung auf und leitet nur an `127.0.0.1:8443` weiter. Der Kiosk auf `127.0.0.1:3000`, die Datenbank und die Steuerschnittstelle für Freigaben bleiben getrennt.

Das Geräte-Gateway fordert sein eigenes Zertifikat über [TLS-ALPN-01](https://letsencrypt.org/docs/challenge-types/#tls-alpn-01) an. [Caddy](https://caddyserver.com/docs/caddyfile/options#on-demand-tls) darf dafür nur den zugeteilten Namen benutzen. Eine externe HTTPS-Prüfung über das Relay löst die Erstausstellung aus und prüft das Ergebnis. Der Assistent akzeptiert Bereitschaftsmeldungen desselben Geräts höchstens 30 Sekunden lang. Die privaten TLS-Schlüssel für den Handyzugriff liegen im Caddy-Volume des Dell. Für die DNS-Zone werden auf dem Gerät keine Zugangsdaten benötigt.

Der öffentliche Relay-Server sieht unter anderem Hostnamen, IP-Adressen und Verkehrsvolumen. Beim vorgesehenen Betrieb leitet er die verschlüsselten Nutzdaten an das Gerät durch. Die Betreiber von DNS und Relay bleiben vertrauensrelevant, da sie die Namensauflösung und den Weg zur Zertifikatsausstellung kontrollieren. Verwende zufällige Gerätenamen ohne Personendaten. Die QR-Einladung steht im URL-Fragment, wird im Browser aus der Adressleiste entfernt und für die Kopplung einmalig per HTTPS übertragen.
