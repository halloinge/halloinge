# Hallo Inge auf dem Handy

[web.halloinge.com](https://web.halloinge.com/) ist der öffentliche Einstieg der
[Begleit-App](../../companion/packages/web/src/connect/main.tsx) für
[Hallo Inge Connect](../balena-home/connect/README.md).

1. Am Gerät den Fernzugriff mit dem einmaligen Aktivierungscode oder dem Aufkleber einschalten.
2. Auf dem Handy die Seite öffnen und den QR-Code **vom Bildschirm** scannen. Die normale Handykamera funktioniert ebenfalls.
3. „Einrichtung starten“ wählen, beide Zahlen vergleichen und bei Übereinstimmung am Gerät bestätigen.
4. Das erste Konto und Profil anlegen. Das Gerät übernimmt die Zuordnung automatisch.
5. Für einen späteren Besuch beim Gerätestart „Handy verbinden“ wählen oder die zuvor im Browser gemerkte Geräteadresse öffnen.

Die Webadresse funktioniert ohne vorheriges Konto. Alte QR-Codes für die Einrichtung
und direkte Anmeldeadressen unter `<24 Hex-Zeichen>.connect.halloinge.com` bleiben
gültig. „Nur lokal“ und eigene Relays verwenden ihre eigenen Adressen.
Ein JSON-Kopplungscode aus einer separaten Device App gehört zu „Gerät hinzufügen“
in der zugehörigen Companion App. Er enthält keine Relay-Adresse.

## Verbindungsweg

Der öffentliche Einstieg verarbeitet Kamera und Links im Browser. Neue QR-Links
enthalten die Gerätekennung und gegebenenfalls die einmalige Einladung im
URL-Fragment. Der Browser entfernt das Fragment vor der Anzeige.
Die geprüfte Zieladresse wird ausschließlich aus der Gerätekennung und der
festen Connect-Domain gebildet. Bei Zustimmung speichert der Browser nur die
letzte Gerätekennung, die sich auf der Startseite wieder entfernen lässt.

Der Browser prüft die Erreichbarkeit über `/.well-known/omat-connect` ohne
Zugangsdaten. Anschließend öffnet er den Einrichtungsdialog oder die vollständige
Begleit-App über das Relay auf der HTTPS-Adresse des Geräts. Dort bleiben
Registrierung, Sitzungen, API und WebSockets unter derselben Origin.
Die öffentliche Seite hat keine Datenbank, keinen API-Proxy und keine Anmeldung.
Das Gerät muss für den Fernzugriff online sein.

## Betrieb und Aktualisierung

Cloudflare führt `web` als CNAME auf `halloinge.com` mit „DNS only“.
Der eigene Compose-Dienst in `/srv/halloinge-companion-web` nutzt das bestehende
Traefik-Netz `dokploy-network` und den Zertifikatsresolver `letsencrypt`.
Es gibt keine veröffentlichten Containerports. Website und Relay laufen unabhängig.

Zum Aktualisieren zuerst den Image-Tag in [compose.yml](compose.yml) erhöhen.
Mit Node.js 24 und installierten Workspace-Abhängigkeiten im Projektstamm ausführen.
`HOST` ist das SSH-Ziel des Hallo-Inge-Servers.

```bash
set -euo pipefail
bash tools/companion-web/build.sh
cd tools/companion-web
docker compose config -q
image=$(docker compose config --images)
COPYFILE_DISABLE=1 tar -czf - Dockerfile Caddyfile dist |
  ssh "${HOST:?SSH-Ziel setzen}" "docker build --network=none -t $image -"
ssh "$HOST" 'set -e
  cd /srv/halloinge-companion-web
  cat > compose.next.yml
  docker compose -f compose.next.yml config -q
  cp compose.yml compose.previous.yml
  mv compose.next.yml compose.yml
  docker compose up -d --wait' < compose.yml
curl -fsSL https://web.halloinge.com/ | grep '<title>'
```

Zum Zurücksetzen die vorherige Compose-Datei mit dem alten Image-Tag
wiederherstellen und im selben Verzeichnis `docker compose up -d --wait` starten.

## Tests

```bash
(cd companion && yarn workspace @avatarmediki/companion-web vitest run --config tests/unit/vitest.config.ts tests/unit/connectTarget.test.ts)
OMAT_TEST_WEB=1 OMAT_TEST_UNIVERSAL=1 OMAT_TEST_TRAEFIK=1 bash tools/balena-home/connect/test.sh
```

Der zweite Test verwendet die offiziellen Namen als private Docker-Netzwerkaliase.
Alle Laufzeitnetze im Test sind intern. Pebble stellt die Testzertifikate aus.
Die Prüfung verwendet eine temporäre Datenbank und synthetische Kontodaten.
