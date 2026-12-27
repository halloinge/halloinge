# Omat-Apps installieren und entwickeln

[Interaktive Community-Apps aus GitHub installieren oder veröffentlichen](community-apps.md) · [Docker-Runner für eigene Backends einrichten](../tools/omat-runner/README.md) · [App-Icons und Prompts](app-icons.md)

## Auf einer bestehenden Instanz

1. Die Companion API, die Companion App und die Device App aus demselben Stand ausliefern. Die Companion API legt beim Start einen eindeutigen Index für Organisation, Person und App in `marketplaceInstallations` an. Bestehende Menüeinstellungen brauchen keine Datenmigration.
2. In der Companion App als Gruppenadministrator anmelden, **Apps → App-Store** öffnen und oben die richtige Person wählen.
3. **Einkaufsliste** aus dem Community-Katalog oder **Erzählkarten** aus dem offiziellen Katalog wählen. Alternativ unter **Privates App-Paket** die [Beispieldatei Wochenmarkt](../apps/examples/private.wochenmarkt-1.0.0.omat) auswählen.
4. Herkunft, Rechte und bei importierten Paketen die Inhalte für beide Oberflächen prüfen. Gekoppelte Geräte einzeln markieren und die Installation bestätigen. Ohne Geräteauswahl bleibt die App auf die Companion App beschränkt.
5. Die installierte App erscheint unter **Meine Apps** und im Hauptmenü der ausgewählten Geräte hinter den bisherigen Kacheln. Bei acht sichtbaren Kacheln liegt sie auf der zweiten Seite. In der Einkaufsliste auf dem Gerät **Eintrag hinzufügen → Milch** wählen. In der Companion App den Eintrag abhaken.
6. Unter **Verwalten** lassen sich die Freigaben ändern. **Deaktivieren** erhält die Daten. **Entfernen** löscht die Installation mit allen Einträgen für diese Person. Bei einer Aktualisierung bleiben Einträge und Aktivierungszustand erhalten. Version erhöhen und ID, Typ und Herkunft beibehalten.

Der App-Store nutzt die vorhandene Companion API und deren MongoDB. Eine reine Geräteinstallation braucht dafür eine gekoppelte Companion-Instanz. Die Device App leitet Anfragen unter `/api/device-pairing/marketplace` über ihren bestehenden Express-Port an die konfigurierte API-Basis mit `/v1` weiter. Die normale Kopplung muss funktionieren. Für ein neues Datenpaket sind kein Image-Neubau, kein Container-Neustart und kein Docker-Socket erforderlich. Auch selbstgehostete Instanzen können Katalog und Dateiimport ohne direkte Verbindung zu GitHub verwenden.

## Rechte und Grenzen

| Pakettyp | Device App | Companion App |
| --- | --- | --- |
| Checkliste | Liste lesen, Eintrag hinzufügen | Liste lesen, hinzufügen und abhaken |
| Karten | Textkarten durchblättern | Textkarten durchblättern |
| Interaktive App | Isolierte Geräteansicht mit optionalem Backend-Recht | Isolierte Companion-Ansicht mit eigener Backend-Freigabe |

Die API überprüft Sitzung, Organisationszugehörigkeit, Person, Installation und erlaubte Aktion. Nur Gruppen- oder Systemadministratoren verwalten Apps. Patientenkonten und Konten mit der Rolle `onlyself` sehen ausschließlich ihre eigenen Apps. Für das Gerät gelten der aktuelle Geräteschlüssel, die aktuelle Zuordnung und eine ausdrückliche Freigabe. Ein Direktlink erteilt keine Rechte. Schreibversuche nach einem Entzug weist die API ab. Die sichtbare Ansicht aktualisiert sich während der Nutzung regulär nach 5 Sekunden in der Companion App und nach 15 Sekunden im Gerätemenü oder in einer geöffneten App. Netzfehler können die Aktualisierung verzögern.

Eine `.omat`-Datei ist ein UTF-8-JSON-Objekt mit `manifest`, `device` und `companion`. SDK 1 erlaubt höchstens 64 KiB, sechs Vorschläge pro Liste, 500 Listeneinträge und 24 Karten pro Ansicht. Listen und Karten verwenden vorgegebene React-Komponenten. SDK-1-Pakete können weder Skripte und HTML noch eigene Netzwerkziele, Gerätebefehle oder Backend-Prozesse registrieren. Die Vorschau hilft bei der inhaltlichen Prüfung. Ungeeignete Texte können auch in einem formal gültigen Paket vorkommen.

Die beiden Katalogpakete werden mit der API ausgeliefert. Die API vergleicht den SHA-256-Wert des normalisierten Pakets mit dem hinterlegten Release. Fremde Pakete dürfen keine offizielle ID oder abweichende Inhalte unter einer Katalog-ID verwenden. Beim Dateiimport werden frei gewählte `private.*`- und `community.*`-IDs als private Importe gekennzeichnet. Die Prüfsumme ist kein Herausgebernachweis. Für interaktive Apps ist ein signiertes GitHub-Release erforderlich. Updates werden manuell bestätigt.

Die 37 integrierten Geräte-Apps bleiben vertrauenswürdige Bestandteile des Builds. Ihre bestehenden APIs, Berechtigungsprüfungen und Hintergrundfunktionen bleiben erhalten. Ausblenden im Menü beendet keine Hintergrunddienste. Diese Module können nicht als private Pakete nachgeladen werden. Die zugehörigen Einstellungen sind im App-Store unter **Mitgelieferte Apps** verlinkt.

## Die sechs Alltags-Apps einrichten

Die neuen Kacheln sind zunächst ausgeblendet. In der Companion App unter **Apps → Hauptmenü** die richtige Person auswählen und die gewünschten Kacheln hinzufügen. Nach dem Speichern am Gerät ins Hauptmenü zurückkehren und die App öffnen. Die Device App, die Companion App und die Companion API müssen gemeinsam aktualisiert werden.

| Kachel | Einrichtung und Bedienung |
| --- | --- |
| Fernsehprogramm | Unter **Fernsehprogramm** mindestens einen Lieblingssender aus dem ARD-Programm wählen. Das Gerät zeigt laufende Sendungen und den Rest des Tages. **Ab 18 Uhr** filtert das Abendprogramm. **Erinnern** merkt den veröffentlichten Startzeitpunkt vor. Ein weiterer Tipp hebt die Erinnerung auf. |
| Küchenhilfe | Drei bebilderte Rezepte sind enthalten. Unter **Küchenhilfe** lassen sich eigene Rezepte mit Zutaten im ersten Schritt und optionaler Zeit pro Schritt ergänzen. **Vorlesen** nutzt die Sprachausgabe der Dokumentenansicht. Ein Timer startet erst nach dem Antippen. Es läuft immer nur eine Küchenuhr. |
| Was ziehe ich an? | Unter **Wetter** den Ort festlegen. Das Gerät verwendet den vorhandenen Wetterdienst mit `OPENWEATHERMAP_API_KEY`. Die Empfehlung berücksichtigt gefühlte Temperatur, Wind und Niederschlag sowie nach Möglichkeit die nächsten zwei Vorhersagewerte. |
| Abfahrtsmonitor | Unter **Abfahrtsmonitor** mindestens drei Zeichen für Ort und Haltestelle eingeben und einen Treffer auswählen. Die Suche und die nächsten zwölf Abfahrten kommen aus der VRR-Fahrplanauskunft. Die Anzeige aktualisiert sich alle 30 Sekunden. Nur bei vorhandenen Prognosedaten erscheint „Prognose“. |
| Meine Anleitungen | Im **Fotoalbum** eigene Bilder hochladen. Unter **Meine Anleitungen** Titel und Schritte eingeben und auf Wunsch jedem Schritt ein Foto zuordnen. Texte lassen sich einzeln vorlesen. Das Menü **Anleitung** für die Gerätebedienung bleibt separat. |
| Speiseplan | Unter **Speiseplan → Einrichtung verbinden** den Namen und einen iCalendar-Link der Einrichtung eintragen. Das Gerät zeigt die kommenden Mahlzeiten ab heute. |

Rezepte und Anleitungen erlauben jeweils 16 eigene Einträge mit bis zu 24 Schritten und 260 Zeichen pro Schritt. Wer am Gerät **Vorlesen** wählt, sendet den Text des aktuellen Schritts zur Sprachausgabe an OpenAI. Die Device App benötigt dafür wie bei **Lesen & Lupe** den serverseitigen `OPENAI_API_KEY`.

TV-Erinnerungen und die Küchenuhr bleiben beim App-Wechsel auf demselben Gerät aktiv. Das Gerät muss für die Anzeige eingeschaltet sein und die Device App ausführen. Die Vormerkungen sind der gekoppelten Person zugeordnet. Programmänderungen verschieben eine bestehende Erinnerung nicht automatisch.

### Speiseplan einer Einrichtung

Die Einrichtung veröffentlicht einen separaten, über HTTPS erreichbaren Kalender im Format iCalendar (ICS, `text/calendar` oder `text/plain`). Pro Mahlzeit einen Termin eintragen. `SUMMARY` enthält den Namen des Gerichts, `DTSTART` den Zeitpunkt und optional `LOCATION` den Speisesaal. Ganztägige Einträge erscheinen ohne Uhrzeit. Abgesagte Termine werden ausgelassen. Uhrzeiten für Speiseplan, Fernsehen und Abfahrten beziehen sich auf Deutschland.

```ics
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Beispielhaus//Speiseplan//DE
BEGIN:VEVENT
UID:mittag-20300504@example.org
DTSTAMP:20300501T080000Z
DTSTART;TZID=Europe/Berlin:20300504T120000
SUMMARY:Kartoffelsuppe mit frischen Kräutern
LOCATION:Speisesaal
END:VEVENT
END:VCALENDAR
```

Denselben Link bei allen teilnehmenden Personen hinterlegen. Änderungen am Kalender erscheinen beim nächsten Öffnen oder innerhalb von fünf Minuten bei geöffneter Ansicht und erreichbarem Kalender. Der Speiseplan bleibt vom persönlichen Kalender getrennt und löst keine Terminerinnerungen aus. Der Server prüft den Kalender beim Speichern und verwendet den vorhandenen `PUBLIC_CALENDAR_ENCRYPTION_KEY` der Companion API. Die Kalenderadresse ist nach dem Speichern nur serverseitig verfügbar. Bei einem Wechsel des Schlüssels müssen auch diese Verbindungen migriert oder neu eingerichtet werden.

## Eine App per KI bauen

Der [MCP-Server](../tools/omat-mcp/server.mjs) wird über die Standardein- und -ausgabe des MCP-Clients gestartet. Er braucht Node.js ab Version 24 und keine Omat-Zugangsdaten. Die folgenden Befehle laufen vom Repository-Stamm aus. Die Registrierung ist einmal pro Codex-Konfiguration nötig.

```bash
npm ci --prefix tools/omat-mcp --ignore-scripts
codex mcp add omat-apps -- "$(command -v node)" "$PWD/tools/omat-mcp/server.mjs"
codex mcp get omat-apps
```

Danach eine neue Codex-Sitzung öffnen. Ein Beispielauftrag wäre

> Erstelle mit omat-apps die App private.wochenmarkt mit Vorschlägen für Kartoffeln, Äpfel, Käse und Eier. Zeige mir beide Oberflächen mit den Rechten und exportiere die geprüfte .omat-Datei.

| Werkzeug | Funktion |
| --- | --- |
| `omat_get_capabilities` | SDK-Grenzen, eingebaute Module und zulässige Aktionen abrufen |
| `omat_list_templates` | Beide vollständigen Katalogpakete abrufen |
| `omat_create_app` | Aus Name, ID, Version und Listen- oder Kartendaten einen Entwurf erzeugen |
| `omat_create_frame` | Interaktive SDK-2-App mit zwei Ansichten und optionalem GHCR-Image entwerfen |
| `omat_validate_app` | Die Paket- und Herkunftsprüfung der API ausführen |
| `omat_preview_app` | Textvorschau mit Bedienelementen und Rechten beider Oberflächen liefern |
| `omat_build_app` | Eine geprüfte Datei mit SHA-256-Wert in einem neuen Unterverzeichnis exportieren |

Die Ressourcen `omat://sdk/v1` und `omat://sdk/v2` enthalten Beispiele und die wichtigsten Regeln. SDK-2-Exporte müssen vor dem Veröffentlichen separat signiert werden. Die Werkzeuge arbeiten mit dem übergebenen JSON-Objekt. Nur der Export schreibt eine Datei. Standardziel ist `tools/omat-mcp/exports/`. Der Betreiber kann das Ziel über `OMAT_APP_OUTPUT` beim Start festlegen. Der MCP-Client erhält keine Patientendaten oder Gerätezugänge vom Server und kann keine Installation auslösen. Die Freigabe erfolgt ausschließlich in der Companion App. Für Entwürfe mit KI ausschließlich erfundene Daten verwenden.

Ein kompletter Testlauf ohne KI erzeugt das Beispielpaket und gibt den Dateipfad aus.

```bash
node tools/omat-mcp/example.mjs
```

### Optionaler Betrieb in Docker

Das Image ist ein lokaler Entwicklungsdienst für MCP-Clients. Nur der Exportordner muss zur Laufzeit beschreibbar sein. Der Beispielclient benötigt lokal das zuvor installierte MCP-SDK.

```bash
docker build --file tools/omat-mcp/Dockerfile --tag omat-apps-mcp:local .
mkdir -p tools/omat-mcp/exports
node tools/omat-mcp/example.mjs docker run --rm -i \
  --network none --read-only --cap-drop=ALL --security-opt=no-new-privileges \
  --user "$(id -u):$(id -g)" \
  --mount "type=bind,src=$PWD/tools/omat-mcp/exports,dst=/exports" \
  omat-apps-mcp:local
```

Als Startbefehl eines anderen MCP-Clients dient der Teil ab `docker run`. Dort den absoluten Pfad und die numerische Benutzer- und Gruppenkennung einsetzen. Die ausgegebene Datei unter `/exports/` liegt im eingebundenen Verzeichnis des Hosts.

## Entwicklung im Repository

[apps/builtins.json](../apps/builtins.json) enthält alle Geräte-IDs, Anzeigenamen, Sprachziele, Verweise auf Companion-Einstellungen und das Standardmenü. Die drei Builds verwenden getrennte Docker-Kontexte und erhalten jeweils eine erzeugte TypeScript-Datei. Geänderte Metadaten mit `node tools/sync-omat-apps.mjs` übertragen und die erzeugten Dateien mit einchecken.

- [Geräte-Registry](../deviceapp/src/apps/registry.ts) und [Routen](../deviceapp/src/apps/routes.ts) registrieren die Module unter `deviceapp/src/apps/builtins/`. Die Typprüfung verlangt genau ein passendes Modul je ID.
- [Companion-Registry](../companion/packages/web/src/components/SettingsApps/registry.tsx) verbindet die Einstellungsbereiche mit Gruppen, Suche und Komponenten.
- [Paketprüfung und Katalog](../companion/packages/api/src/marketplace/packages.ts) werden auch vom MCP-Server verwendet. Eine neue Paketart benötigt zusätzlich validierte Ansichten auf beiden Oberflächen und explizite API-Rechte.
- Die [Companion-API-Dokumentation](../companion/packages/api/README.md) beschreibt die Routen und den optionalen Integrationstest mit einer frischen lokalen MongoDB.

Für die folgenden Prüfungen müssen die Abhängigkeiten der Device App, des Companion-Workspaces und des MCP-Servers vorhanden sein.

```bash
node tools/sync-omat-apps.mjs --check
node tools/sync-omat-frame.mjs --check
npm test --prefix tools/omat-mcp
(cd companion && yarn workspace @avatarmediki/companion-api vitest run tests/unit/githubReleases.test.ts tests/unit/appPackages.test.ts tests/unit/mainMenuApps.test.ts)
```
