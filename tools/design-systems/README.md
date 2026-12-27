# Öffentliche Designsysteme

| Katalog | Adresse | Einstieg |
| --- | --- | --- |
| Device App | [designsystem.halloinge.com](https://designsystem.halloinge.com/) | [standalone.tsx](../../deviceapp/src/design-system/standalone.tsx) |
| Companion App | [designsystemcompanion.halloinge.com](https://designsystemcompanion.halloinge.com/) | [standalone.tsx](../../companion/packages/web/src/design-system/standalone.tsx) |

Die öffentlichen Seiten verwenden dieselben [Beispiele](../../docs/designsysteme.md)
wie die lokalen Kataloge. Links auf Beispiele verwenden einen Hash, etwa
[`/#Tastatur`](https://designsystem.halloinge.com/#Tastatur). Die Beispiele
einschließlich ihres angezeigten React-Codes sind öffentlich.

## Betrieb

In Dokploy läuft unter **Hallo Inge → production → Designsysteme** ein eigener
Compose-Dienst. Beide Domains zeigen auf `catalogs` an Port `8080`. Traefik
leitet HTTP auf HTTPS um und verwaltet die Zertifikate über Let's Encrypt.
Cloudflare führt beide Namen als CNAME auf `halloinge.com` mit „DNS only“.

Caddy wählt das statische Verzeichnis anhand des Hostnamens aus. Die Seite
lädt weder die App-Startseite noch die Laufzeitkonfiguration. Der Build
übernimmt aus den öffentlichen Ordnern nur die beiden App-Symbole, die
Tabler-Lizenz und die drei Beispielfotos. Neue statische Dateien bei Bedarf
gezielt in `build.sh` und `Dockerfile` ergänzen.

## Aktualisieren

Mit installierten Abhängigkeiten beider Apps und Node.js 24 im
Repository-Stamm starten. Einen neuen Image-Tag wählen und in
[`compose.dokploy.yml`](compose.dokploy.yml) eintragen. Im folgenden Beispiel
steht `$HOST` für das SSH-Ziel des Hallo-Inge-Servers.

```bash
set -eo pipefail
bash tools/design-systems/build.sh
cd tools/design-systems
image=$(docker compose -f compose.dokploy.yml config --images)
COPYFILE_DISABLE=1 tar -czf - Dockerfile Caddyfile dist/device dist/companion |
  ssh "${HOST:?SSH-Ziel setzen}" "docker build -t $image -"
```

In Dokploy die aktualisierte Compose-Datei als Raw Compose speichern und
**Designsysteme** deployen. Für ein Rollback den vorherigen Image-Tag
wiederherstellen und erneut deployen. Die Website und beide Apps werden
unabhängig davon veröffentlicht.

```bash
for host in designsystem.halloinge.com designsystemcompanion.halloinge.com; do
  curl -fsSL "https://$host/" | grep '<title>'
  curl -sS -o /dev/null -w '%{http_code}\n' "https://$host/api/device/settings"
done
```

Den jeweiligen App-Namen im Titel und HTTP 404 für den API-Pfad prüfen.
Im Browser im Device-Katalog durch das Album blättern und im Companion-Katalog
„Neuer Termin“ ausprobieren.
