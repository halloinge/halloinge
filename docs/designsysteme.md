# Designsysteme für AvatarMediKi

Die öffentlichen Kataloge für die [Companion App](https://designsystemcompanion.halloinge.com/)
und die [Device App](https://designsystem.halloinge.com/) funktionieren ohne
Anmeldung und Gerätekopplung. [Veröffentlichung und Updates](../tools/design-systems/README.md)

Ein Pattern beschreibt, wie mehrere Komponenten eine Aufgabe unterstützen.
Der Katalog jeder App zeigt das Verhalten mit Beispieldaten. Der angezeigte
React-Code stammt aus der Datei, die auch die Vorschau rendert. Änderungen
im Beispiel gehen beim Neuladen verloren.

| | [Companion App lokal](http://localhost:9200/design-system) | [Device App lokal](http://localhost:3203/design-system) |
| --- | --- | --- |
| Zielgruppe | Angehörige und Pflegekräfte | Menschen am Touchscreen, bei der Einrichtung auch Pflegekräfte |
| Lokal starten | In `companion/` mit `yarn workspace @avatarmediki/companion-web dev` | In `deviceapp/` mit `npm run dev` |
| React-Import | [`ui`](../companion/packages/web/src/ui/index.ts) | [`@/components/DeviceUI`](../deviceapp/src/components/DeviceUI/index.ts) |
| Gestaltung | [CSS-Variablen](../companion/packages/web/src/scss/ui.scss), heller und dunkler Modus, Tabler | [Sass-Tokens](../deviceapp/src/scss/_device-ui.scss), dunkle Grundfläche, Tabler |
| Eingabe | Touch, Maus und Tastatur, reguläre Ziele ab 44 px | Große beschriftete Tasten, optional Controller und Sprache |
| Orientierung | Liste, Detailansicht und bei Bedarf ein Dialog | Eine Aufgabe pro Ansicht, sichtbarer Rückweg, feste Reihenfolge |

Beide Apps verwenden Tabler Icons (MIT). Importiere nur die benötigten
Symbole aus `@tabler/icons-react`. Die jeweilige `AppIcon`-Komponente
übernimmt Größe und Strichstärke. Beschrifte die Aktion am Bedienelement.
Der Screenreader überspringt das dekorative Symbol. Die [Menüsymbole](app-icons.md)
stimmen in der Vorschau und auf dem Gerät überein.

Lokal liegen beide Kataloge unter `/design-system`. Die lokalen Links setzen laufende
Entwicklungsserver voraus. Über die Adresszeile lässt sich ein einzelnes
Beispiel teilen. Der Katalog ist kein Menüpunkt für Patientinnen und Patienten.
Der Geräteserver behält seinen regulären Zugriffsschutz bei.

## Technische Grundlage

Beide Apps bauen ihre Komponenten mit React, [Tailwind CSS 4](https://tailwindcss.com/docs/installation/using-vite)
und [React Aria](https://react-aria.adobe.com/Button). Sie folgen dem
[shadcn/ui-Prinzip](https://ui.shadcn.com/docs) mit eigenem, anpassbarem
Quellcode pro App. Die jeweiligen `components.json` beschreiben die lokalen
Pfade. `class-variance-authority` bündelt Varianten. `cn()` führt Klassen mit
`clsx` und `tailwind-merge` zusammen.

- [Companion](../companion/packages/web/src/tailwind.css) bindet die
  semantischen Variablen aus `ui.scss` ein. [Device](../deviceapp/src/tailwind.css)
  liest die über `global.scss` bereitgestellten Gerätetokens. Die beiden
  Builds bleiben unabhängig. Die vorhandenen Basisstile bleiben aktiv,
  damit sich Medien, eingebettete Ansichten und Druckvorlagen weiter wie
  vorgesehen verhalten.
- React Aria liefert die Formularsteuerung, Eingaben, Fokuszustände,
  Anruftasten und Schalter. `Pressable` erhält die nativen Maus-, Touch- und
  Tastaturereignisse für gehaltene Instrumententasten und Drag-and-drop.
  `DialogSurface` nutzt den Browserdialog auch bei Vollbildvideo.
- Neue Varianten gehören in die jeweilige Komponentenbibliothek. Die
  Tailwind-Quellen sind auf die Bibliothek und die Beispiele begrenzt.
  Fachseiten importieren Komponenten und behalten nur ihr spezifisches Layout
  und ihre Mediengestaltung. Die ESLint-Regeln prüfen die JSX-Elemente der
  Seiten bei jedem Lint-Lauf.

## Companion App

- [Datum und Uhrzeit](http://localhost:9200/design-system#Zeitpunkt) mit
  `DateTimeField` lassen sich direkt eingeben oder auswählen. Der Dialog
  bearbeitet einen Entwurf. Erst „Übernehmen“ ändert den Wert im Formular.
  Abbrechen und Escape verwerfen auch eine bereits angeklickte Auswahl.
- [Dateien auswählen](http://localhost:9200/design-system#Dateien) mit
  `FilePicker` funktioniert immer per Tastatur und Touch. Für mehrere Dateien
  kann man zusätzlich Dateien auf die Schaltfläche ziehen. Nenne Formate und
  Größen vorab. Die Fachseite prüft die Auswahl vor dem Hochladen und erklärt
  Fehler an der betroffenen Datei.
- [Laden und aktualisieren](http://localhost:9200/design-system#Laden)
  unterscheidet den ersten Aufruf mit `PageLoading` vom Aktualisieren mit
  `InlineLoading`. Halte vorhandene Daten und Eingaben während einer
  Aktualisierung sichtbar. Bei einem Fehler bietet `LoadError` direkt an der
  betroffenen Stelle einen neuen Versuch an.
- [Videoanruf](http://localhost:9200/design-system#Anruf) verwendet
  `CallButton` für Gesprächsaktionen und Werkzeuge. Die Beschriftung nennt
  die Aktion. Bei Schaltern vermitteln Text und `aria-pressed` den Zustand.
- [Änderungskonflikt](http://localhost:9200/design-system#Konflikt) schützt
  noch ungesicherte Eingaben. `SettingsConflict` kündigt den neueren Stand an.
  Der Entwurf bleibt bis zur ausdrücklichen Übernahme sichtbar.
- [Diagnose](http://localhost:9200/design-system#Verbindung) fasst technische
  Einzelheiten in `Disclosure` und `DataTable` zusammen. `LoadError` bietet
  am betroffenen Ort einen erneuten Versuch an.
- `Select` bietet eine kurze Liste fester Werte. `ComboBox` kapselt
  `react-select` für Suche, Gruppen, Mehrfachauswahl und frei ergänzte Orte.
  Bei einer bereits vorhandenen Feldbeschriftung nutzen Seiten die direkt
  eingebetteten Varianten `NativeInput`, `NativeSelect` und `NativeTextArea`.

- [Liste und Detail](http://localhost:9200/design-system#Liste) hält auf dem
  Desktop den Kontext neben dem Detail sichtbar. Unter 992 px zeigt `Sidebar`
  eine Ebene zur Zeit. Halte Filter, Auswahl und bei verlinkbaren Details die
  Route oberhalb der wechselnden Ansicht. So führt Zurück zur richtigen Liste.
- [Formulare](http://localhost:9200/design-system#Formular) behalten die Eingabe
  bei einem Fehler. Ein Label benennt das Feld, der Hilfetext erklärt seine
  Wirkung und die Fehlermeldung beschreibt die Korrektur. Fokussiere das erste
  fehlerhafte Feld. Sperre den Absenden-Button während einer laufenden Anfrage.
- [Zusatzinformationen](http://localhost:9200/design-system#Details) erscheinen
  über `Accordion` oder `Tooltip`. Konsequenzen einer Entscheidung und
  erforderliche Schritte bleiben ohne Aufklappen sichtbar.
- [Bestätigung](http://localhost:9200/design-system#Dialog) eignet sich für
  folgenreiche Aktionen. Nenne Ziel und Folge im Dialog, etwa welcher Kontakt
  entfernt wird. Abbrechen und Escape bewahren die Daten. Auf dem Telefon
  öffnet sich die Entscheidung am unteren Rand.
- [Leere Listen und Fehler](http://localhost:9200/design-system#Fehler)
  unterscheiden den ersten Einstieg von einem fehlgeschlagenen Abruf.
  `Empty` bietet die erste Aktion an. `Callout` erklärt den Fehler mit einem
  erneuten Versuch. Ein `Tag` benennt den dauerhaften Status in der Liste.

## Device App

Der [Standardflow](http://localhost:3203/design-system#Standardflow) kombiniert
`ReturnButton` oben links, Inhalt und die feststehende `ContentNavigation`.
Die Beschreibung in der Mitte benennt den aktuellen Inhalt. Darunter folgt
die Position, etwa „Bild 2 von 3“. Beide Blättertasten bleiben sichtbar.
Am Rand der Reihe ist die jeweilige Richtung deaktiviert. Wenn bereits
`BuiltinScreen` den Rückweg zeichnet, ergänzt die Seite nur die untere Leiste.
Andernfalls bietet `StandardFlow` den vollständigen Rahmen, etwa in der Anleitung.

| [Vier Tasten](http://localhost:3203/design-system#Tastatur) | Tastatur | Wirkung |
| --- | --- | --- |
| Menü (zurück) | Esc oder Menütaste | Oben links eine Ebene höher, zuletzt gewählte Kachel beibehalten |
| Links | ← | Vorheriger Eintrag oder unten „Zurück“ |
| Rechts | → | Nächster Eintrag oder unten „Weiter“ |
| Auswählen | Enter | Markiertes Ziel öffnen oder die benannte Aktion auslösen |

Verwende `DeviceShortcuts` für Auswahlen, bei denen mehrere Tasten auf
denselben Zustand wirken. Binde die Funktionen für Touch, Sprache und
Tastatur an dieselbe Fachlogik. Eine aktive Auswahl hat Vorrang vor den
Seitentasten. Offene Dialoge fangen die Navigation ab. Textfelder behalten
die Pfeiltasten zum Bearbeiten. Die normale Tastatur ist unabhängig von der
Hardware-Einstellung in Companion. Die Markierung erscheint bei Bedienung
mit der Tastatur oder bei aktiviertem externem Controller.

- [Lange Listen](http://localhost:3203/design-system#Lesen) teilen sich mit
  `useReadingPages` nach dem verfügbaren Platz auf. Verbinde die Liste über
  `ref` mit dem Hook. Die Leiste des `StandardFlow` zeigt die aktuelle Seite.
  Beim Blättern bleiben Einträge möglichst zusammen. Erst am Ende eines
  Tagesplans wechselt der Kalender zum nächsten Tag.
- [Punkt setzen](http://localhost:3203/design-system#Punkt) mit `PointPicker`
  ermöglicht die Auswahl ohne Ziehen. Links und Rechts bewegen zuerst die
  waagerechte Position. Auswählen wechselt zur Höhe und bestätigt beim
  zweiten Drücken den Punkt. Touch und Tasten liefern dieselbe relative
  Position innerhalb der Fläche.
- [Lautstärke](http://localhost:3203/design-system#Lautstaerke) mit
  `VolumeControl` bleibt Teil der Bedienleiste von Radio und Spotify.
  „Leiser“ und „Lauter“ ändern die Lautstärke um zehn Prozentpunkte.
  Bei 0 und 100 bleibt die gesperrte Taste sichtbar. `usePlayerVolume`
  übernimmt den vom Gerät bestätigten Wert.
- [Einstellungen](http://localhost:3203/design-system#Gruppe) mit
  `SettingsGroup` fassen zusammengehörige Schalter und ihre Wirkung unter
  einer Überschrift zusammen. Fehlt etwa die Kameravorschau, erklärt ein
  kompakter `ScreenState` den Grund. Der Schalter bleibt erreichbar.
- [Schalter](http://localhost:3203/design-system#Schalter) wirken sofort.
  Nutze eine Checkbox, wenn die Änderung erst mit Speichern gelten soll.
- [Technische Details](http://localhost:3203/design-system#Diagnose) bleiben
  in der Wartung aufklappbar. `StatusIndicator` benennt den Zustand mit Text
  und Symbol.
- [Auswahl und Detail](http://localhost:3203/design-system#Hierarchie) trennt
  Vergleichen und Handeln. Ein Kontakt öffnet zunächst die Detailansicht.
  Zurück stellt die vorherige Auswahl wieder her. Ohne sinnvolle Auswahl kann
  eine Aufgabe direkt beginnen.
- [Blättern](http://localhost:3203/design-system#Seiten) verändert die Position
  innerhalb einer Reihe. `ContentNavigation` hält die Position sichtbar und
  stoppt an beiden Enden. `ReturnButton` verlässt die Hierarchieebene.
  Verwende für Touch, Sprache und Controller dieselben Aktionen. Die Vorschau
  simuliert die aktivierte Controller-Markierung ohne Hardwarezugriff.
- [Geführte Aufgaben](http://localhost:3203/design-system#Schritte) zeigen
  immer nur den aktuellen Schritt. Am Ende benennt die Taste die konkrete
  Wirkung. Der Erfolg bleibt sichtbar, bis die Person weitermacht.
- [Rückmeldung und Wiederholung](http://localhost:3203/design-system#Erholung)
  erhalten die Auswahl. `StatusIndicator` erklärt eine Änderung innerhalb der
  Aufgabe. `ScreenState` übernimmt die Fläche, wenn die Aufgabe unterbrochen
  ist. Verbinde Farbe, Symbol, Text und eine erreichbare Folgeaktion.
- [Einrichtung](http://localhost:3203/design-system#Formular) verwendet kompakte
  Formularfelder mit nativen Eingabeelementen. Für den Alltag bleiben
  `AccessibleButton` und `ActionGroup` die erste Wahl. Das Standardziel für
  prominente Tasten ist 7 rem hoch. Prüfe Lesbarkeit und Zielgröße am echten
  Gerät. Weitere Regeln stehen in den [Geräterichtlinien](../deviceapp/docs/design-guidelines.md).

## Beispiel ergänzen

1. Verwende den öffentlichen Import der jeweiligen App. Ergänze fehlende
   Zustände an der produktiven Komponente und nutze die zentralen Tokens.
2. Lege eine TSX-Datei mit einer als Standard exportierten Komponente in
   [Companion-Beispielen](../companion/packages/web/src/design-system/examples)
   oder [Device-Beispielen](../deviceapp/src/design-system/examples) an.
   Nutze lokale Zustände und fiktive Daten. Die Beispieldatei ist als
   Quelltext im Browser sichtbar.
3. Ergänze in der zugehörigen `design-system/index.tsx` den Dateinamen ohne
   Endung als `id`, ein Symbol und die Erklärung. Beschreibe, wann das Pattern
   passt, welcher Zustand erhalten bleibt und wie die Person zurückkommt.
4. Prüfe Direktlink, Vorschau, kopierten Code, Tastaturfokus und kleine
   Breiten. In der Companion App prüfe beide Farbmodi. In der Device App
   prüfe zusätzlich das Querformat und das Ende jeder Folge.
