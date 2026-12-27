# Omat Lokal, Omat Connect und Omat Zuhause auf balenaOS

Für eine gemeinsame Installationsdatei mit wählbarem Fernzugriff gibt es [Hallo Inge Universal](connect/README.md#universelles-image-mit-einmalcode).

Die folgenden Abschnitte richten sich an Personen, die ein Image oder ein Balena-Projekt bauen.

## Lokaler Gerätetest

Mit Node.js 24, MongoDB 8 (`mongod` im Suchpfad) und den installierten
Abhängigkeiten beider Apps im Projektverzeichnis starten.

```sh
cd deviceapp
npm run dev:device
```

1. Öffne [die Ersteinrichtung](http://127.0.0.1:3210/home-start) und wähle **Am Gerät**.
   Ein Vorname oder Spitzname reicht. Der Nachname ist freiwillig.
2. Wähle **Einrichtung abschließen → Inge öffnen**. Du brauchst weder WLAN noch Konto oder PIN.
   Unter **Einstellungen → Geräte-PIN** kannst du später eine sechsstellige PIN festlegen.
   Zum Entfernen gib die aktuelle PIN ein. Ohne PIN können alle am Gerät die Einstellungen öffnen.
3. Um später ein Handy zu verbinden, öffne **Einstellungen → Fernzugriff → Fernzugriff einrichten**.
   Wähle **Hallo Inge** oder **Eigenes Relay** mit einer Domain wie `relay.beispiel.de`.
   Für jede neue Auswahl gilt der Testcode `TEST-TEST-TEST-TEST`.
4. Öffne die [Begleit-App](http://127.0.0.1:3211/) über den Link neben dem QR-Code im zweiten Tab.
   Vergleiche die Zahlen und bestätige am Gerät. Erst jetzt legst du ein Testkonto an.
   Die Begleit-App übernimmt das vorhandene Profil. Eine vorhandene Geräte-PIN bleibt gültig.
5. Unter **Fernzugriff ändern** kannst du die Simulation ausschalten und danach ohne neuen Code wieder einschalten.
   Für eine Ersteinrichtung vom Handy aus wähle **Am Handy → Test-WLAN → Verbinden → Fernzugriff einrichten**.
   In diesem Fall legst du Konto und Profil auf dem Handy an. Das Konto schützt auch die Einstellungen.

Der Gerätebildschirm unter `/home-start` ist Teil der Device App. Er verwendet ihre
Formulare und ihre Tastaturauswahl. Am Computer ist die Bildschirmtastatur über
**Tastatur anzeigen** erreichbar. Bei Touch öffnet sie sich automatisch, sofern
die Web-Tastatur aktiv ist. Die separate Seite `/einrichten` ist nur für das Handy.

Der Prozess verwendet den Geräteassistenten, beide Apps und eine eigene Companion-API mit
einer temporären MongoDB. Alle fünf Dienste lauschen ausschließlich auf `127.0.0.1` an den Ports 3210 bis 3214.
WLAN und Relay sind simuliert. Auch bei einer eigenen Adresse stellt die Vorschau keine Verbindung
mit dem angegebenen Relay her. Ein physisches Handy kann die lokalen Adressen nicht öffnen.
Die Standardentwicklung an 3203 und 9200 bleibt getrennt. Nur Testdaten verwenden.
Strg+C beendet die Testdienste und entfernt ihre temporäre Datenbank.
Starte den Befehl für einen neuen Durchlauf erneut. Verwende denselben Browser-Tab für das Gerät.

Die Zugangstests laufen im Projektstamm mit `node --test tools/balena-home/local/maintenance.test.mjs`.

## Lokales Gerät mit echtem Relay

Mit Docker Desktop und den installierten Abhängigkeiten beider Apps lässt sich die
Universal-Version zusätzlich als eigenes Gerät mit eigener Datenbank starten.
Verwende ein neues Ausgabeverzeichnis außerhalb der Arbeitskopie.

```sh
stack=$(mktemp -d)/stack
node tools/balena-home/prepare.mjs --universal --desktop --output "$stack"
cd "$stack"
docker compose -p inge-desktop up --build -d --wait
```

Öffne [den Geräteassistenten auf diesem Computer](http://127.0.0.1:3220/home-start).
Der Browser verwendet die Netzwerkverbindung des Computers. Das Projekt enthält
keinen Electron-Kiosk und hat keinen Zugriff auf die WLAN-Steuerung des Hosts.
Für die Registrierung brauchst du einen [echten Einmalcode](connect/README.md#universelles-image-mit-einmalcode).
Nach der Freischaltung öffne auf dem Handy [web.halloinge.com](https://web.halloinge.com/)
und scanne den Code vom Gerätebildschirm. Vergleiche die Zahlen und bestätige am Computer.
Vor der ersten Bestätigung ist die Kontoerstellung von außen gesperrt.

Nur der Gerätezugang auf `127.0.0.1:3220` ist am Host veröffentlicht.
Der Tunnel endet am eigenen HTTPS-Eingang der Begleit-App. Das Testgerät und die
Simulation auf Port 3210 besitzen voneinander unabhängige Konten und Profile.
Verwende nur Testdaten. Der öffentliche Zugang bleibt aktiv, solange der Tunnel läuft.
Unter **Einstellungen → Fernzugriff → Fernzugriff ändern → Fernzugriff ausschalten**
kannst du ihn trennen. Im Ausgabeverzeichnis stoppt `docker compose -p inge-desktop stop`
alle Dienste. `docker compose -p inge-desktop start` startet sie mit der zuletzt gewählten
Verbindung. Docker-Volumes für Schlüssel und Datenbank aufbewahren. Für eine endgültige
Stilllegung zusätzlich die [Gerätekennung am Relay sperren](connect/README.md#universelles-image-mit-einmalcode).

## Omat Connect für die Kopplung ohne Zertifikatsinstallation

Die [Anleitung für Omat Connect](connect/README.md) beschreibt den isolierten
Test, das Relay und die Vorbereitung eines individuellen Dell-Images.
Nach dem WLAN-Schritt erscheint automatisch ein QR-Code, sobald HTTPS
erreichbar ist. Das Handy benötigt nur einen Browser und Internetzugang.
Die Freigabe am Dell bleibt erforderlich. Die bestehende USB-Ausgabe
„Omat Lokal“ enthält kein Relay. Die folgenden Hinweise zur manuellen
Zertifikatsinstallation gelten nur für die lokale Variante.

## Omat Lokal mit Assistent

`node tools/balena-home/prepare.mjs --local --output /tmp/omat-lokal`
erzeugt ein eigenständiges Balena-Projekt. Die Voraussetzungen für den Generator
sind unten aufgeführt. Das Projekt verwendet im Heimnetz `omat-lokal.local`.
Bei einer eigenen Balena-Installation muss der Gerätename dazu passen.
Alternativ legt `--host` beim Erzeugen eine andere erreichbare Adresse fest.
Pro Heimnetz darf nur ein Gerät denselben Namen haben.

Die USB-Ausgabe ist ein eigenständig startendes balenaOS ohne Flottenzugang.
Der Kiosk verwendet die WLAN-Steuerung aus Electron. Am Dell kann man ein
lokales Profil ohne Konto anlegen. Ein Konto ist erst für das Handy erforderlich. Der QR-Code ist drei Minuten gültig und enthält
eine einmalig nutzbare Einladung im URL-Fragment. Nach dem Scan bleiben zwei
Minuten für den Zahlenvergleich. Die Freigabe am Gerät ist 15 Minuten gültig.
Der Registrierungsschlüssel bleibt in der lokalen API. Zwei getrennte
Unix-Sockets trennen Handy und Kiosk. Nur der Kiosk kann bestätigen und
den Geräteschlüssel abholen. Nach erfolgreicher Übernahme löscht die API die
temporäre Kopie. Bei lokaler Einrichtung legt die API nur die private Gruppe,
das Profil und die Gerätezuordnung an. Wenn du später eine PIN einrichtest,
prüft das Gerät sie mit Salt und scrypt.
Die spätere Handyfreigabe verknüpft das erste Konto über eine einmalige interne
Einladung mit der vorhandenen Gruppe. Bis dahin bleibt die normale Begleit-App
am Gateway gesperrt.

Für Webzugriff ist das Vertrauen in die geräteeigene Zertifizierungsstelle
einmal pro Handy erforderlich. Unter „Mein Handy zeigt eine Warnung“ stehen
die lokale Downloadadresse und der SHA-256-Fingerabdruck. Vergleiche den
gesamten Fingerabdruck auf einem unabhängigen Weg direkt am Dell. Bei
Abweichungen oder wenn kein Vergleich möglich ist, die Installation des
Zertifikats abbrechen. Die öffentliche Datei ist die einzige HTTP-Ressource
im Heimnetz. Anmeldung und Konto bleiben auf HTTPS. Der lokale
Einrichtungsweg am Bildschirm benötigt keinen Zertifikatsimport.

### Dell-Image bauen

Der Befehl `bash tools/balena-home/image/build.sh /tmp/omat-dell-ausgabe`
benötigt ein neues Zielverzeichnis, Docker unter Linux oder Docker Desktop
mit amd64-Unterstützung, Bash und die lokale ungestartete Dell-Werksdatei
`output/latitude-onboarding/omat-latitude-7320-installer.img`. Diese private
Quelldatei gehört nicht ins Repository. Der Build prüft ihren SHA-256-Wert,
liest aus dem inneren System den Dell-Kiosk, Supervisor und die passenden
Treiber und erstellt die Boot- und Datenpartition neu. Flasher,
Flottenschlüssel und Netzwerkprofile werden nicht übernommen.
Der Dell-Kiosk stammt aus der Werksdatei. Beim Start wendet der Supervisor
über den Containerbefehl die dreisekündige Bluetooth-Zeitbegrenzung aus
`deviceapp/electron/start-electron.sh` auf dessen ältere Startdatei an.
Kiosk und API erhalten fünf Minuten Anlaufzeit für die Zustandsprüfung.
Sobald sie bereit sind, läuft die Einrichtung sofort weiter.

Der temporäre Docker-Helfer verwendet privilegierte Loop-Geräte für
reguläre Dateien und hat weder Netzwerk noch Zugriff auf den Docker-Socket
des Hosts. Eigene Tags für die lokalen Builds beginnen mit `omat7320-`.
Für einen Vollbuild wird entsprechend Platz im Docker-Datenträger und im
temporären Verzeichnis benötigt. Plane jeweils mindestens 20 GB Reserve ein.

Die optionale Variable `OMAT_CACHED_API` wählt ein lokal vorhandenes,
vertrauenswürdiges amd64-API-Image mit denselben Paketmanifesten als
Abhängigkeitsbasis. Der Build gleicht beide Workspace-Manifeste ab, ersetzt
die Quellen, kompiliert die Helpers neu und fügt den Assistenten hinzu.

Die Befehle `bash tools/balena-home/test.sh direct` und
`bash tools/balena-home/test.sh phone` testen die lokale Einrichtung in
Chromium mit simuliertem WLAN. Für den Handytest müssen auch die
Abhängigkeiten der Companion-App installiert sein. Der Test liest den
angezeigten QR-Code mit ZXing und öffnet die erkannte Adresse. Die
unabhängigen Browserfenster prüfen die Freigabe am Dell,
den Schutz vor erneuter Verwendung einer Einladung, die Kontoerstellung,
die Kopplung sowie den Start nach einem Neustart. Für die WLAN- und
Hardwareabnahme bleibt ein echtes Gerät erforderlich.

## Klassische Variante mit Balena-Flotte

Ein Gerät betreibt Kiosk, Device-App, Companion-App, Companion-API und MongoDB.
Angehörige öffnen die Companion-App auf dem Handy. Der Standard im
[Hauptprojekt](../../docker-compose.yml) bleibt der gehostete Kiosk.

## Vorbereiten

Für einen ersten Test eignen sich ein Dell Latitude 7320 mit 64-Bit-balenaOS
oder ein Raspberry Pi 5 mit 64-Bit-balenaOS und SSD. Plane ausreichend freien
Platz für Images, Updates und Nutzerdaten ein. MongoDB 8 benötigt auf x86-64
unter anderem AVX und auf ARM64 mindestens ARMv8.2-A. Prüfe vorab die
[CPU-Anforderungen von MongoDB](https://www.mongodb.com/docs/v8.0/administration/production-notes/).
Der Raspberry Pi 4 ist für diesen Stack ungeeignet.

1. Richte das Netzwerk am Gerät ein. Reserviere zum Beispiel im Router die
   Adresse `192.168.1.50`. Ein DNS-Name wie `omat.home.arpa` funktioniert
   ebenfalls, wenn das Handy ihn bereits auf das Gerät auflösen kann.
   Der Generator registriert keinen Namen und ändert keinen Router.
2. Verwende Node.js 24 und die installierten Abhängigkeiten von `deviceapp`
   inklusive Entwicklungswerkzeugen. Bei einer frischen Arbeitskopie einmal
   `(cd deviceapp && npm ci --legacy-peer-deps)` ausführen.
3. Ersetze die Beispieladresse. Wähle für jede Vorbereitung ein neues
   Ausgabeverzeichnis außerhalb des Repositorys.

```sh
node tools/balena-home/prepare.mjs --host 192.168.1.50 --output /tmp/omat-zuhause
docker compose -f /tmp/omat-zuhause/docker-compose.yml config -q
```

Der Befehl erzeugt ein eigenständiges [Balena-Multicontainer-Projekt](https://docs.balena.io/reference/supervisor/docker-compose/).
Lokale Umgebungsdateien, Schlüssel und installierte Abhängigkeiten werden
ausgelassen. Für lokale Pose-Erkennung beim Erzeugen `--yolo` ergänzen.
Der zusätzliche Dienst lädt Modelle während des Builds und benötigt mehr
Speicher und Rechenleistung. Externe Funktionen wie OpenAI und Wetterdienste
benötigen weiterhin Netz und gegebenenfalls eigene Zugangsdaten.

## Auf einem Testgerät starten

Verwende eine separate Testflotte mit einem Gerät. Die Adresse ist pro Release
festgelegt. Bestehende Balena-Variablen wie `KIOSK_URL`, `MEMO_API_URL` oder
`BETTER_AUTH_URL` können lokale Einstellungen überschreiben. Prüfe sie vor dem
Push. Der folgende Schritt veröffentlicht den vorbereiteten Stand für die
ausgewählte Flotte.

```sh
balena push MEINE-TESTFLOTTE --source /tmp/omat-zuhause
```

1. Warte, bis `gateway` gestartet ist. Öffne dessen Dienst-Terminal in Balena
   und lies dort das **öffentliche** Zertifikat mit
   `cat /data/caddy/pki/authorities/local/root.crt` aus. Übertrage es über
   einen vertrauenswürdigen Weg auf das Handy und richte dort das Vertrauen
   für diese lokale Zertifizierungsstelle ein. Das ist pro Handy und
   Installation einmal nötig. Die private Schlüsseldatei bleibt auf dem Gerät.
   Bei Zertifikatswarnungen Adresse und Zertifikat prüfen.
   [Caddy erklärt das lokale HTTPS-Verfahren](https://caddyserver.com/docs/automatic-https#local-https).
2. Öffne den ersten QR-Code am Kiosk mit dem Handy im selben Netz. Er enthält
   nur die HTTPS-Adresse. Tippe am Gerät auf **Einrichtungscode anzeigen**.
   Gib auf dem Handy die 32 Zeichen ohne Leerzeichen ein und erstelle das
   erste Konto. Nach zwei Minuten blendet der Kiosk den Code aus. Er kann
   bis zur Registrierung erneut angezeigt werden und wechselt bei einem
   Neustart der API.
3. Nach der Registrierung wechselt der Kiosk zur Device-App. Lege in der
   Companion-App ein Profil an und scanne beim Verbinden den **zweiten
   QR-Code** vom Gerät. Weise dem Gerät das Profil zu.
4. Prüfe am Testgerät einen Kaltstart mit und ohne Internet, Touch, WLAN,
   Kamera, Ton, Erinnerungen und Anrufe. Ein Ausfall des Geräts betrifft
   auch den Zugriff der Angehörigen auf dessen Daten.

## Optionaler Fernzugriff über Tailscale

Dieser Modus ersetzt den LAN-Zugang durch [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve).
Das Handy braucht Zugang zum selben privaten Netz. Aktiviere MagicDNS und
HTTPS im Tailnet und wähle den tatsächlich verfügbaren vollständigen
Gerätenamen. Der Name ist Teil der HTTPS-Adresse und darf keine
personenbezogenen Angaben enthalten.

```sh
node tools/balena-home/prepare.mjs --host omat.beispiel.ts.net --tailscale --output /tmp/omat-privat
```

Veröffentliche dieses Verzeichnis in der Testflotte. Hinterlege einen
einmaligen, nicht flüchtigen Anmeldeschlüssel als `TS_AUTHKEY` **nur** für
den Dienst `tailscale`. Entferne die Variable nach dem Beitritt.
Prüfe mit `tailscale serve status` im Dienst-Terminal, dass der zugewiesene
Name exakt dem vorbereiteten Namen entspricht. Beschränke den Zugriff in den
Tailnet-Regeln auf berechtigte Angehörige. Die HTTPS-Zertifikate verwaltet
hier Tailscale, der lokale Zertifikatsimport entfällt. Es gibt keine
Routerfreigabe und keinen Funnel. Der Fernzugriff benötigt Internet.

## Externe Dienste

Melde dich in der Companion App mit dem Konto der Ersteinrichtung an und öffne
**Einstellungen → Externe Dienste**. Auf dem Handy heißt der Menüpunkt **Mehr**.
Dort kannst du OpenAI, OpenWeatherMap, YouTube, ElevenLabs, Spotify und Twilio für die gesamte Installation
einrichten, testen, ersetzen und entfernen. Ein lokales Profil ohne Konto muss
dafür zuerst mit einem Handy gekoppelt werden. Einladungen und Gruppenrechte
geben keinen Zugriff auf die Schlüsselverwaltung. Bei alten Installationen ohne
gespeicherte Eigentümer-ID bleibt die Verwaltung gesperrt.

**Verbindung testen** schickt eine kurze Anfrage ohne Profildaten an den jeweiligen
Anbieter. Bei Twilio werden Konto und TwiML App getrennt abgefragt. Die Prüfung speichert keine Eingabe und prüft keine Modellrechte oder
Guthaben. **Speichern** übernimmt auch ungetestete Schlüssel. Die Änderung gilt
für neue Anfragen und Sprachsitzungen. Bereits laufende Sitzungen bleiben bestehen.
**Entfernen** löscht die lokale Kopie. Einen kompromittierten Schlüssel zusätzlich
beim Anbieter sperren.

| Dienst | Vorgabe für den Server | Verwendung |
| --- | --- | --- |
| OpenAI | `OPENAI_API_KEY` | Sprache, Bild- und Dokumentanalyse |
| OpenWeatherMap | `OPENWEATHERMAP_API_KEY` | Wetter und Vorhersage |
| YouTube | `YOUTUBE_API_KEY` | Video- und Playlistsuche mit der YouTube Data API v3 |
| ElevenLabs | `ELEVENLABS_API_KEY` | Sprachausgabe, Test über die Stimmenliste |
| Spotify | `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` | Playlistsuche und Anmeldung |
| Twilio | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET`, `TWILIO_TWIML_APP_SID` | Telefonie |

Im erzeugten Desktop-Projekt kannst du diese Variablen in einer eigenen `.env`
neben der Compose-Datei vorgeben. Auf Balena setzt du sie für `companion-api`.
Für OpenAI und Wetter werden auch bestehende Vorgaben des Device-Servers
`web` berücksichtigt. Jeder Server verwendet zuerst seinen eigenen nichtleeren
Wert, dann den des anderen Servers. Die übrigen Zugangsdaten bleiben in der API.
Jede Vorgabe sperrt das zugehörige Feld. Bei Spotify und Twilio gibst du die
übrigen Felder zusammen ein. Eine Vorgabe allein überschreibt keine gespeicherten
Werte. Ersetzen speichert nur die neu eingegebenen Felder. Entfernen löscht
alle lokal hinterlegten Werte des Dienstes.
Nach Änderungen der Umgebung die betroffenen Container neu erstellen.
`npm run dev:device` lädt absichtlich keine lokalen Zugangsdaten.

**Spotify** prüft beim Verbindungstest die Client ID und das Client Secret für
die Suche. Registriere die angezeigte Redirect URI exakt im Spotify Dashboard
und verbinde das Spotify-Konto pro Profil. Die API leitet die Adresse von der
Companion App ab. `SPOTIFY_REDIRECT_URI` hat Vorrang. Ein eigener Schlüssel für
die gespeicherten Anmeldungen liegt im Volume `identity`. Einen bestehenden
`SPOTIFY_CONNECTION_ENCRYPTION_KEY` unbedingt beibehalten.

**Twilio** braucht öffentlich erreichbare HTTPS-Webhooks. Lokales WLAN und
privater Fernzugriff allein genügen dafür nicht. Die App zeigt standardmäßig
die Companion-Adresse an. Über `TWILIO_WEBHOOK_BASE_URL` kannst du eine
öffentliche Basisadresse vorgeben. Für die TwiML App `/v1/telephony/twilio/outgoing`
und für die Rufnummer `/v1/telephony/twilio/incoming` als POST eintragen.
Auch `/v1/telephony/twilio/status` muss erreichbar sein. Weise die Rufnummer
im Profil zu. Der Test löst keinen Anruf aus und prüft keine Webhooks.

Die API legt bei der ersten Ausführung oder beim Update einen separaten
Schlüssel im Volume `identity` an. Die verschlüsselten Werte liegen in MongoDB.
Nur `web` und `companion-api` teilen das private Volume `provider-sockets`
für Unix-Sockets. Es enthält keine Schlüsseldateien. Stelle beide Server und
die Companion App gemeinsam aus einem neu erzeugten Projekt bereit und behalte
die bisherigen Daten- und Identitätsvolumes bei.

## Betrieb und Sicherung

- `next-pwa` behält seine Balena-Berechtigungen, D-Bus und das Volume
  `settings`. Der Kiosk öffnet `http://127.0.0.1:3000/home-start`.
  Über denselben Port laufen die Device-App, `/api`, `/v1`, `/calls` und
  `/realtime`. Der Host-Zugang für Angehörige führt nur zur Companion-App
  und deren `/v1/`-API. Im LAN ist dafür TCP 443 vorgesehen. Im Tailscale-Modus
  verwendet Serve intern `127.0.0.1:3080`. MongoDB hat keinen Host-Port.
- Einrichtungsprobleme zuerst in `mongo`, `companion-api`, `web`,
  `companion` und `gateway` prüfen. Im Terminal von `gateway` liefern
  `wget -qO- http://127.0.0.1:3000/healthz` und
  `wget -qO- http://127.0.0.1:3000/v1/session/config` den Betriebszustand.
  Das Feld `setup` erscheint nur vor der ersten Registrierung.
- Updates aus einem neu erzeugten Verzeichnis mit demselben Host und
  denselben Volume-Namen einspielen. Der Modus startet eine eigene
  Installation. Bestehende Cloud-Konten und Daten werden nicht übernommen.
- Sichere `mongo-data`, `mongo-config`, `db-login`, `identity`, `settings`
  und `tls` sowie gegebenenfalls `tailscale` zusammen, verschlüsselt und
  bei gestoppten Diensten. Prüfe die Wiederherstellung getrennt, ohne eine
  kopierte Tailscale-Identität parallel zu betreiben. `sockets`, `provider-sockets` und `enrol`
  sind temporär. Kein automatisches externes Backup. Beim Flottenwechsel
  oder Löschen von Volumes können Daten und Schlüssel verloren gehen.

## Test ohne Gerät

```sh
bash tools/balena-home/test.sh
```

Der Test erstellt ein eigenes Docker-Compose-Projekt mit einem reservierten
Testnamen, ohne Host-Ports und ohne privilegierten Electron-Kiosk. Er prüft
den Startbildschirm in Chromium, HTTPS mit der erzeugten CA, Registrierung,
Profil, Gerätekopplung, WebSockets und einen Neustart. Anschließend entfernt er
seine Testcontainer und Volumes. Physische Hardware, YOLO und ein echtes
Tailnet sind separate Tests.
