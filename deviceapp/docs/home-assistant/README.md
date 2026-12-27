# Omat aus Home Assistant steuern

Die lokale API steuert das konkrete Omat-Gerät mit laufender Electron-Geräte-App
(Raspberry Pi/Balena oder Desktop). Der Inhalt der App darf dabei weiterhin vom
gehosteten Omat-Server kommen. Eine reine Browser-/Android-Installation hat diese
lokale Schnittstelle noch nicht. Kein API-Endpunkt am gemeinsamen Hosting-Server
wählt stellvertretend irgendeinen geöffneten Browser aus.

Home Assistant entscheidet über Auslöser, Bedingungen und Aktionen. Omat führt
freigegebene Befehle mit denselben Laufzeitprüfungen und Funktionen wie der
Sprachassistent aus. Ein Sprachmodell oder OpenAI-Zugang ist dafür nicht nötig.
Aktuell unterstützt: Radiosender starten, Radio stoppen, App-Lautstärke und
freigegebene Ansichten öffnen, Helligkeit ändern, Spotify steuern und in der
aktiven App zurück/weiter gehen. Kamera-, Anruf- und Medikationsbefehle sowie
beliebige URLs sind nicht als direkte Automationsbefehle freigegeben.

## 1. Lokale API einmal aktivieren

Im Electron-Benutzerdatenverzeichnis eine Datei `omat-control.json` anlegen.
Bei der Balena-Konfiguration dieses Repositorys: `/data/electron/omat-control.json`
im Service `next-pwa`. Desktop: Electron-Verzeichnis `app.getPath("userData")`
(standardmäßig App-Unterverzeichnis in `%APPDATA%`, `~/Library/Application Support`
oder `~/.config`; `ELECTRON_USER_DATA_DIR` kann es überschreiben).

Token lokal mit `openssl rand -hex 32` erzeugen. Beispiel, Platzhalter ersetzen:

```json
{
  "enabled": true,
  "host": "0.0.0.0",
  "port": 3210,
  "token": "<token>"
}
```

Datei nur für den Omat-Benutzer lesbar halten (unter Linux `chmod 600`), danach
Electron neu starten. Ohne Datei oder ohne `enabled: true` läuft kein Listener.
Ohne `host` bindet die API nur an `127.0.0.1`. Für Home Assistant auf einem anderen
Rechner die lokale IP oder `0.0.0.0` verwenden und TCP 3210 nur aus dessen Netz
zulassen. Balena nutzt bereits das Hostnetz; es braucht keine zusätzliche
Portfreigabe in Compose. Keine Internet-Portweiterleitung: HTTP ist für das
vertraute lokale Netz gedacht; netzübergreifend einen geschützten VPN-Pfad nutzen.
Der separate API-Token bleibt in dieser Datei und in HA `secrets.yaml`, nie im
Browser-Runtime-Config oder Repository. Zum Sperren Datei deaktivieren oder Token
ersetzen und Omat neu starten.

## 2. Sender und Befehle abfragen

Alle Endpunkte verlangen `Authorization: Bearer <token>`.

- `GET /api/v1/capabilities`: Version, aktuell freigegebene Befehlsschemata und
  synchronisierte Sender mit `id` und `name`.
- `GET /api/v1/state`: Aktuelle Ansicht und aktiver Bildschirm, Radio, Spotify
  mit Titel/Interpret, ausgewählter YouTube-Titel, App-Lautstärke, Helligkeit,
  Kamera-/Sprachassistent-Aktivität und Anrufphase ohne Kontaktnamen.
  Keine Patienten-, Kontakt- oder Medikationsdaten.
- `GET /api/v1/events`: authentifizierter Server-Sent-Events-Stream mit denselben
  Statusdaten. Bei Verbindungsaufbau aktueller Snapshot, bei Änderungen sofort
  `event: state`, zusätzlich alle zehn Sekunden ein Snapshot. Kein Replay alter
  Ereignisse; ein Reconnect liefert den aktuellen Zustand. Maximal acht Leser;
  langsame Leser werden getrennt. Keine zweite WebSocket-Verbindung.
- `POST /api/v1/commands`: `Content-Type: application/json`, Body wie unten.

```json
{"name":"start_radio","arguments":{"station_id":"ID_AUS_CAPABILITIES"}}
```

```json
{"name":"stop_radio","arguments":{}}
```

```json
{"name":"set_global_volume","arguments":{"mode":"set","percent":40}}
```

Weitere Lautstärkemodi: `increase`, `decrease`, `mute`, `unmute`, jeweils mit
`"percent": null`. Die Lautstärke gilt auf unterstützten Linux-Kiosks für das System, sonst für die App. Navigation:

```json
{"name":"navigate_to_view","arguments":{"view":"photos"}}
```

Die tatsächliche Ansicht muss im aktuellen Gerätemenü freigegeben sein.
Wartungsmodus-Regeln für Einstellungen bleiben erhalten. Die Aktionen verändern
sichtbar dieselbe Oberfläche wie Sprachbefehle; Radio öffnet den Radio-Player.
Neue Befehle sollten dieselben typisierten Tool-Verträge und Handler verwenden.

HTTP 200 bedeutet bestätigte Ausführung (`ok: true`), 422 eine von der App
abgelehnte Aktion, 400 ungültigen Befehl, 401 falsche Authentifizierung, 409 eine
laufende Anfrage, 503 eine nicht bereite App und 504 fehlende Bestätigung nach
acht Sekunden. Es gibt keine Offline-Warteschlange und keine automatischen
Wiederholungen. Bei 504 ist der Ausgang unklar; die Aktion könnte noch fertig
werden. Nicht blind wiederholen (insbesondere `increase`/`decrease`). Die lokale
Verbindung wird nach einem Timeout erst durch Neuladen der Geräte-App wieder
bereit. Ein erfolgreicher Radio-Start garantiert keine dauerhaft störungsfreie
Stream-Verbindung; den aktuellen Zustand liefert `/state`.

## 3. Home Assistant konfigurieren

[configuration.yaml](./configuration.yaml) enthält eine vollständige Vorlage:
allgemeine Aktion `rest_command.omat_command`, Radio-Sensor, zwei Skripte,
Radio-Schalter und eine Automation „Bewegung zwischen 9 und 20 Uhr → Radio an“.
IP-Adresse, Sender-ID und Bewegungsmelder ersetzen, bestehenden YAML-Blöcken
hinzufügen und in `secrets.yaml` eintragen:

```yaml
omat_authorization: "Bearer HIER_DERSELBE_TOKEN_WIE_AM_OMAT"
```

In HA Konfiguration prüfen und neu starten. Bei bereits vorhandenen gleichnamigen
Entitäten die tatsächlich vergebenen Entity-IDs in der Vorlage übernehmen.
Der Schalter liest den wirklichen Radiozustand alle fünf Sekunden; Änderungen durch
Sprachbefehle werden damit ebenfalls sichtbar. Nach Schalteraktionen wird sofort
neu abgefragt. Ist Omat offline, wird der Schalter nicht verfügbar.

Weitere Sensoren können im HA-Automationseditor dieselben Skripte oder
`rest_command.omat_command` verwenden. Beispiel: Tür geöffnet → Fotos öffnen;
keine Bewegung seit zehn Minuten → `stop_radio`. Auslöser und Zeitbedingungen
bleiben vollständig in Home Assistant konfigurierbar. Diese erste Anbindung
verwendet die eingebauten REST-/Template-Integrationen; sie ist keine automatisch
entdeckte eigene Omat-Integration. Die mitgelieferte HA-Vorlage nutzt Polling; der Ereignisstrom ist zusätzlich für
Clients verfügbar, die SSE unterstützen. Kurzlebige Zustände zwischen zwei
HA-Abfragen können beim Polling unbemerkt bleiben.

Offizielle Referenzen: [RESTful Command](https://www.home-assistant.io/integrations/rest_command/),
[RESTful](https://www.home-assistant.io/integrations/rest/),
[Template Switch](https://www.home-assistant.io/integrations/template/).

## Abnahme am Gerät

1. Omat mit neuer Shell und neuer Geräte-App starten; Fähigkeiten abfragen.
2. Sender-ID übernehmen; HA-Schalter ein/aus testen und Wiedergabe hören.
3. Sender per Sprache wechseln; HA-Zustand nach spätestens fünf Sekunden prüfen.
4. Bewegungsmelder auslösen; Zeitbedingung und ausgeschalteten Schalter prüfen.
5. Ungültigen Sender, falschen Token, App-Neuladen und Geräteausfall testen.
6. Während Sprachsitzung und Anruf Radio starten/stoppen; vorhandene
   Medien-Sperren und Wiederherstellung am tatsächlichen Gerät überprüfen.

Automatisierte Transporttests: `node --test electron/deviceControl.test.cjs`
aus `deviceapp/`. Die Tests ersetzen keine Hardware-/Home-Assistant-Abnahme.


## Weitere gemeinsame Befehle

Alle folgenden Befehle sind auch Sprachwerkzeuge:

```json
{"name":"get_device_status","arguments":{}}
```

Liefert dieselbe datensparsame Projektion wie `/state`, im Feld `status`.
`/state` wird aus der laufenden App laufend aktualisiert und bleibt auch während
anderer Befehle lesbar. Bei Reload, Absturz oder fehlendem App-Heartbeat seit
30 Sekunden wird der Zustand als nicht verfügbar gemeldet, ohne alte Titel als
aktuell auszugeben. `revision` zählt Änderungen, `updatedAt` den letzten Empfang.
Die Helligkeit ist der zuletzt über Omat gelesene/gesetzte Wert.

```json
{"name":"set_screen_brightness","arguments":{"percent":70}}
{"name":"control_spotify","arguments":{"action":"pause"}}
```

Spotify-Aktionen: `pause`, `resume`, `next`, `previous`. Voraussetzung sind ein
bereiter Spotify-Player und ein ausgewählter Titel. Wiederholtes `pause`/`resume`
ist kein Umschalter. Es wird nicht automatisch irgendeine Playlist gestartet.
Radio und Spotify behalten die bestehenden Regeln zur gemeinsamen Audionutzung.
YouTube meldet bewusst `unknown`, wenn die Ansicht geöffnet ist: ein ausgewählter
Titel beweist nicht, dass der eingebettete Player gerade spielt.

```json
{"name":"control_current_app","arguments":{"action":"next"},"expectedAppId":"photos"}
{"name":"go_back","arguments":{},"expectedAppId":"photos"}
```

`expectedAppId` aus `activeApplication.id` im aktuellen Status übernehmen.
Bei inzwischen gewechseltem Bildschirm wird `stale_application` zurückgegeben.
Mögliche relative Aktionen: `next`, `previous`, `next_page`, `previous_page`;
der aktive Bildschirm muss sie unterstützen. Die API bestätigt diese Aktionen
nur mit Erfolg/Fehler, ohne den möglicherweise persönlichen Bildschirminhalt
zurückzugeben. Sprachbefehle verwenden weiterhin ihren bestehenden App-Kontext.

In der HA-Vorlage heißen die neuen Entitäten `sensor.omat_app`,
`sensor.omat_aktiver_bildschirm`, `sensor.omat_spotify`, `sensor.omat_youtube`,
`sensor.omat_lautstaerke`, `sensor.omat_helligkeit`, `sensor.omat_anrufstatus`,
`binary_sensor.omat_kamera_aktiv` und `binary_sensor.omat_sprachassistent_aktiv`.
Spotify-Titel/Interpret und YouTube-Titel sind Sensorattribute.
Die zweite Beispielautomation reagiert auf **Fotos auf Omat geöffnet** und setzt
die Helligkeit auf 70 Prozent. Diesen Beispielwert nach Bedarf ändern oder die
Automation weglassen. Weitere HA-Aktionen lassen sich im Automationseditor an
App-, Wiedergabe- und Aktivitätsänderungen hängen.

Zusätzliche Abnahme: Sprachbefehle „Helligkeit auf 70 Prozent“, „Spotify pausieren“,
„Spotify fortsetzen“, „Nächster Spotify-Titel“ und „Was wird gerade abgespielt?“;
HA-App-Sensor bei Navigation; Titelwechsel bei Spotify; zwei SSE-Leser,
Reconnect, App-Neuladen, veralteter Bildschirmbezug und Offline-Anzeige testen.
