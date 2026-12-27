# Medikamente stellen

Neuer Bereich der **device app**: Hauptmenü → **Medikamente stellen**,
Direktlink `/menu/medication-station`. Kein zusätzlicher Dienst, Port oder
Deployment nötig. Der Bereich schreibt keine Einnahmebestätigungen.

## Benutzung

1. Kamera stabil über Tisch und Medikamentenbox ausrichten. Gleichmäßiges
   Licht und eine matte, kontrastreiche Unterlage verwenden.
2. Im Prüfbereich **Einrichten** einzelne Fächer ziehen oder ein Raster um die
   Box legen. Fachnamen frei vergeben, etwa „Mo 14.09. morgens“. Bereits
   gespeicherte Koordinaten bei jedem Aufbau visuell prüfen.
3. Unter **Medikationsplan** Präparat, Stärke und Darreichungsform erfassen und
   Sollmengen pro Fach eintragen. Der vorhandene Geräteplan für das ausgewählte
   Datum wird als Quelle angezeigt. Namen/Formen können in die Eingabe übernommen
   werden; fehlende Stärken und die Zuordnung zu Fächern muss der Mensch prüfen.
   Nur positive Mengen in Schritten von 0,5 werden akzeptiert. Eine Hälfte setzt
   bestätigte Teilbarkeit und passende Verordnung voraus. Plan ausdrücklich bestätigen.
4. Arbeitsfläche und alle Fächer müssen tablettenfrei sein. **Leeren Zustand
   merken & verfolgen** speichert ein Referenzbild im Arbeitsspeicher.
5. Eine Packung nach der anderen verwenden; Tabletten einzeln sichtbar hinlegen.
   Eine Spur im Bild oder unter **Tablettenspuren** auswählen. Präparat und
   Tablettenanteil nach eigener Herkunftskontrolle zuordnen.
6. Die App verfolgt Positionen und Wege. Ein Fach zählt ein zugeordnetes Objekt
   erst nach stabiler, vollständiger geometrischer Aufnahme. **Fächer** zeigt
   Soll und aktuell beobachtete Menge. Entnahmen korrigieren den Bestand.
7. Nach Verdeckung, Überlagerung, uneindeutiger Kreuzung, Pause oder Verlust
   erneut prüfen. Keine automatische Identitätsbestätigung nach einer Sichtlücke.
   Die fertig gestellte Box abschließend selbst kontrollieren.

Der Bereich unterstützt außerdem lokale Video-Dateien. Vor dem Einlernen einen
leeren Anfangszustand suchen. Die Simulation generiert Kamera-Pixel mit zwei
Testobjekten und verwendet dieselbe Erkennung/Zuordnung wie die Live-Kamera.
**Verdeckung testen** unterbricht die Sicht absichtlich. Die Simulation verwendet
keine echten Arzneimittel und gibt keine Erkennungsresultate vor.

## Erkennung und Grenzen

- Browser: feste Referenzaufnahme, globale Belichtungskorrektur, verbundene
  Vordergrundbereiche mit Größen-/Formfilter, normalisierte Koordinaten.
- Zeitliche Zuordnung: globale eins-zu-eins-Zuordnung mit Hungarian-Algorithmus,
  Positionsvorhersage, Flächen- und Farbvergleich. IDs werden nicht wiederverwendet.
  Es werden maximal 100 aktive Spuren gehalten; starke Bildänderungen oder mehr
  als 100 Kandidaten gelten als nicht ausreichend beobachtbar.
  Positionsspuren behalten bis zu 140 veränderte Positionen. Ruhende Objekte
  verdrängen ihren bisherigen Weg nicht. Sichtlücken unterbrechen die gezeichnete
  Linie; ein verdeckter Weg wird nicht als beobachtete Bewegung dargestellt.
- Eine einzige fehlende Beobachtung macht eine bestätigte Zuordnung ungeklärt.
  Nach mehr als 2,2 Sekunden ohne Sicht gilt die Spur als verloren. Eine
  Aufnahme-Unterbrechung über 550 ms entwertet den beobachteten Zusammenhang.
  Bleibt die Videozeit länger als 550 ms stehen oder fehlen neue Videobilder,
  pausiert die Beobachtung. Wiederholtes Auslesen eines eingefrorenen Bildes
  zählt nicht als neue Beobachtung.
- Ein Objekt muss mindestens drei Bilder erkannt sein. Fachablagen benötigen
  800 ms ruhige, vollständige Aufnahme im eindeutig zugeordneten Rechteck.
  Bei überschneidenden Fachbereichen wird kein Fach geraten.
- Kleine Gegenstände sind **Kandidaten**, keine automatisch identifizierten
  Medikamente. Es gibt kein pharmakologisch validiertes Tablettenmodell.
  Farbe/Form/Größe dienen der Spurzuordnung, nicht dem Beweis von Wirkstoff,
  Stärke oder Herkunft. Staub, Verpackungsteile, Finger und Reflexe können
  Fehlkandidaten erzeugen. Berührende/überlappende Tabletten müssen vereinzelt werden.
- Eine frei bewegte Kamera, fehlender Kontrast oder undurchsichtige Fachdeckel
  erlauben keine zuverlässige Beobachtung. Kamera und Box müssen nach dem
  Einlernen unverändert bleiben. Bei Änderungen neu einrichten.
- Keine Erkennung von Schlucken, keine Änderung des ärztlichen Plans, keine
  automatische medizinische Freigabe. Vor produktivem Einsatz ist eine
  unabhängige Validierung mit echten Stellabläufen und Verwechslungsfällen nötig.

## Packungen automatisch lesen

Unter **Packungen** kann das Lesen sichtbarer Beschriftung aktiviert werden.
Es benötigt keinen Barcode-Vorgang. Die bedruckte Seite muss lesbar im Bild liegen.
Der Dienst verwendet den bereits vorhandenen serverseitigen `OPENAI_API_KEY`
und das bereits im Projekt verwendete Vision-Modell `gpt-5.4`.

- `GET /api/medication-station/config`: nur Verfügbarkeit, keine Schlüssel.
- `POST /api/medication-station/packages`: Einzelbild als JPEG/PNG Data URL,
  höchstens 3 MB Zeichenlänge, plus `frameId`. Externe Bild-URLs werden abgewiesen.
- Authentifizierung über vorhandene `requireAiApiAccess`-Middleware und
  `pairedDeviceHeaders`; gleiche Herkunft und bestehender Express-Port.
- Antworten haben striktes Schema, Laufzeitvalidierung und Bildzeitpunkt.
  Unlesbare Angaben werden nicht aus dem Plan oder Allgemeinwissen ergänzt.
  Gelesene Namen/Stärken/Formen erzeugen lediglich Vorschläge zum Planeintrag.
  Sie bestätigen keine lose Tablette und keine Arzneimittelechtheit.
- Pro Gerät höchstens eine laufende Anfrage, mindestens 6 Sekunden Abstand;
  Browser wartet 12 Sekunden nach einer Antwort. Antworten über 30 Sekunden
  gelten in der Oberfläche als veraltet. Abbruch/Quellenwechsel verwirft die
  laufende Antwort. Fehler erzeugen keine Ersatz-Erkennung.

Bildanalyse folgt den offiziellen API-Schnittstellen:
[Image inputs](https://developers.openai.com/api/docs/guides/images-vision),
[Structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs).

## Daten und Geräteintegration

Tracking und lokale Videodateien bleiben im Browser. Erst nach expliziter
Aktivierung der Packungserkennung werden Einzelbilder an OpenAI gesendet.
Die API setzt `store: false`; dies ist keine Zusicherung über alle technischen
Aufbewahrungsfristen des Providers. Es werden keine Bilder in Serverlogs geschrieben.

Plan und Fächer bleiben standardmäßig nur in der Sitzung. Optionales lokales
Speichern erfolgt ausdrücklich im Browserprofil. JSON-Import wird vollständig
validiert; der Import eines PDF/BMP-Barcodes ist noch nicht implementiert.
Der Ereignispuffer hält die letzten 1.000 Ereignisse und 32 Belegbilder im Speicher.
Ein abgeschnittener Ereignispuffer wird gekennzeichnet. Downloads enthalten
Gesundheitsdaten; die Person löst den Export selbst aus.

Die Ansicht nutzt die bestehende Kamera-Auswahl, pausiert die Hintergrundkamera,
verhindert einen Kamerastart während eines Anrufs und gibt die Kamera bei
Übernahme durch einen Anruf/anderen Kamerabereich oder Verlassen frei.
Nach Wechsel in den Browserhintergrund pausiert die Beobachtung.

Die Einrichtung ist eine dichte Arbeitsansicht für die stellende Person. Als
bewusste Ausnahme zum üblichen Patientenablauf sind Formular, Fachliste und
Prüfbereich scrollbar; die eigentliche Kamera bleibt begrenzt und die Bereiche
Einrichten, Spuren, Fächer und Packungen sind getrennt wählbar. Standard-
Zurück-Aktion, große primäre Gerätebuttons und Formularfelder aus `DeviceUI` werden
wiederverwendet. Es werden keine automatischen Dosis- oder Identitätsaktionen
für den Sprachassistenten angeboten.

## Verifikation

```bash
cd deviceapp
npx tsx --test src/components/MedicationStation/lib/tracker.test.ts server/routes/medication-station.test.ts
npm run typecheck
npm run lint
npm run build
```

Zusätzlich manuell prüfen: reale Kamera, Gerätewechsel, Kamerafreigabe für Anrufe,
Videostart/-ende, individuelle Fachzeichnungen, Planimport/-export, falsch gelesene
Packungen, gleich aussehende Tabletten, Schatten, Spiegelung, Verdeckung,
Rückentnahme, Offlineverhalten und Verlust der Bildquelle. Synthetische Tests sind
kein Nachweis klinischer Zuverlässigkeit.

Bei der Implementierung am 09.09.2026 durchgeführt: 37 Tests aus dem Tracking-,
API-, Menü-, Icon- und Sprachwerkzeug-Testumfang; Typprüfung und Produktionsbuild
erfolgreich. ESLint für die neuen Dateien ist fehlerfrei. Der vollständige
Lintlauf scheitert an einem bereits bestehenden `no-empty`-Fehler in
`electron/balena/camera/intel/bundle-runtime.cjs:39` und meldet weitere bestehende
Warnungen.

Im Browser mit synthetischen Kamerabildern und simulierten Geräte-API-Antworten
geprüft: Einrichtung, Planbestätigung, zwei durchgehend verfolgte IDs, manuelle
Zuordnung, 1/1-Fachvergleich und Rücknahme der Bestätigung nach einer Verdeckung.
Die wieder sichtbaren Objekte bleiben ungeklärt; eine erneute Zuordnung ohne
aktive Bestätigung ist gesperrt. Ansichten bei 1920×1080 und 390×844 visuell
geprüft. Reale Hardware, echte Arzneimittel und produktive OpenAI-Bildantworten
wurden dabei nicht geprüft.
