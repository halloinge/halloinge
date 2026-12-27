# App-Icons entwerfen

Wähle einen Stil und ersetze `[MOTIV]` durch eine Beschreibung aus der [Motivliste](#motivliste). Für eine neue App hilft die Frage, woran man die Tätigkeit erkennt. Eine einzelne Achtelnote steht für Musik, eine Klaviatur für Musizieren. Die beiden Formen lassen sich auch ohne Farbe unterscheiden.

## Vertraut und farbig

Die farbigen Icons für Hauptmenü, Companion App und Website stammen aus der Bildgenerierung. Erzeuge jeweils ein Motiv und gib [Radio](../deviceapp/public/menu-icons/familiar-v1/radio.png), [Lesen & Lupe](../deviceapp/public/menu-icons/familiar-v1/reader.png) und [Dosierbox](../deviceapp/public/menu-icons/familiar-v1/medication-station.png) als Stilreferenzen mit.

```text
Übernimm Linien, Farben, Außenkante und Detailgrad der drei Referenzbilder.
Zeichne nur das neue Omat-Symbol auf einer transparenten Fläche von 512 × 512 px.
Motiv: [MOTIV]
Zeige den Gegenstand möglichst frontal als flache Vektorillustration.
Zentriere ihn optisch und lasse rundum etwa 10 % Platz.
Die Silhouette soll auch bei 32 px erkennbar sein.
Verwende abgerundete, etwa 13 px breite Konturen in #25313A
und eine etwa 6 px breite Außenkante in Cremeweiß #FFF9ED.
Wähle wenige Vollfarben aus Himmelblau #7CC9ED, Grün #83BD55,
Koralle #ED7950, Gelb #FFD45B, Violett #BA9BE7 und Cremeweiß.
Gestalte das Motiv ruhig und erwachsen. Keine Kachel, Verläufe,
Schatten, Texturen, Markenzeichen oder Beschriftungen.
Buchstaben und Ziffern nur, wenn sie ausdrücklich zum Motiv gehören.
```

## Standard

Beide Apps verwenden dieselben Symbole aus `@tabler/icons-react` unter MIT-Lizenz.
Für „Musik“ erzeugt `createReactComponent` eine einzelne Achtelnote im
[Gerätemodul](../deviceapp/src/apps/builtins/spotify.tsx) und in der
[Menüvorschau](../companion/packages/web/src/components/SettingsApps/components/MainMenuSettings/index.tsx).
Die jeweilige `AppIcon`-Komponente übernimmt die Darstellung. Die Device App
zeichnet etwas kräftigere Linien für die Betrachtung aus größerem Abstand.
Die farbige, abgerundete Kachel kommt in beiden Apps aus dem Stylesheet.
Wenn das farbige Bild fehlt, bleibt das Tabler-Symbol sichtbar.

## Motivliste

Die verlinkten Namen öffnen die fertigen PNGs. Das Beispiel „Einnahmeerkennung“ zeigt die Kameraerfassung ohne Häkchen, damit das Menüsymbol keine erfolgte Einnahme signalisiert.

| App | ID | Motiv für den Farbprompt |
| --- | --- | --- |
| [Anrufen](../deviceapp/public/menu-icons/familiar-v1/call.png) | `call` | Ein einzelner apfelgrüner Telefonhörer mit gebogenem Griff und breiten, dunkelgrün abgesetzten Endmuscheln, schräg von links oben nach rechts unten. Am Mundstück hängt ein dickes dunkelblaues Spiralkabel mit drei großen Schlaufen nach links. Ohne Telefonbasis oder Wählscheibe. |
| [WhatsApp](../deviceapp/public/menu-icons/familiar-v1/whatsapp.png) | `whatsapp` | Eine grüne Sprechblase mit hellem Telefonhörer und zwei gebogenen Schallwellen rechts oben. |
| [Fotoalbum](../deviceapp/public/menu-icons/familiar-v1/photos.png) | `photos` | Zwei leicht gegeneinander gedrehte Fotoabzüge. Vorne grüne Berge und gelbe Sonne unter blauem Himmel. |
| [Foto-Schatzsuche](../deviceapp/public/menu-icons/familiar-v1/photo-hunt.png) | `photo-hunt` | Ein einzelner Fotoabzug hinter einer großen Lupe mit korallrotem Griff und Häkchen im Glas. |
| [Bilderquiz](../deviceapp/public/menu-icons/familiar-v1/picture-quiz.png) | `picture-quiz` | Ein gerader Fotoabzug. Ein großer violetter Kreis mit dunklem Fragezeichen überdeckt die rechte untere Ecke. |
| [Biografiearbeit](../deviceapp/public/menu-icons/familiar-v1/biography.png) | `biography` | Ein offenes Album mit korallrotem Einband. Links ein Porträt, rechts vier kurze Linien. |
| [Anleitung](../deviceapp/public/menu-icons/familiar-v1/guide.png) | `guide` | Ein geschlossenes blaues Handbuch mit rundem Infozeichen und korallrotem Lesebändchen. |
| [Lesen & Lupe](../deviceapp/public/menu-icons/familiar-v1/reader.png) | `reader` | Ein helles Blatt mit umgeknickter Ecke. Eine große Lupe mit Pluszeichen liegt rechts unten über dem Blatt. |
| [Scannen](../deviceapp/public/menu-icons/familiar-v1/scanner.png) | `scanner` | Ein hochkant stehendes Blatt zwischen vier dunklen Sucherecken. Ein korallroter Scanbalken läuft quer über die Mitte. |
| [Kalender](../deviceapp/public/menu-icons/familiar-v1/calendar.png) | `calendar` | Ein Abreißkalender mit zwei Ringen, korallrotem Kopf und sechs Feldern. Ein Feld ist gelb. |
| [Uhr](../deviceapp/public/menu-icons/familiar-v1/clock.png) | `clock` | Eine runde analoge Uhr mit blauem Rand, vier Stundenmarken und zwei verschieden langen Zeigern. |
| [Wetter](../deviceapp/public/menu-icons/familiar-v1/weather.png) | `weather` | Eine gelbe Sonne links oben, unten teilweise von einer breiten cremeweißen Wolke verdeckt. |
| [Helligkeit](../deviceapp/public/menu-icons/familiar-v1/brightness.png) | `brightness` | Eine freie gelbe Sonnenscheibe mit acht kräftigen, abgesetzten Strahlen. Keine Wolke. |
| [Zuhause](../deviceapp/public/menu-icons/familiar-v1/home-assistant.png) | `home-assistant` | Ein Haus von vorne mit korallrotem Giebeldach, blauer Tür und zwei gelben Fenstern. |
| [Radio](../deviceapp/public/menu-icons/familiar-v1/radio.png) | `radio` | Ein sandfarbenes Kofferradio mit schräger Antenne, rundem Lautsprecher links und zwei Drehknöpfen unter der Senderskala rechts. |
| [Musik](../deviceapp/public/menu-icons/familiar-v1/spotify.png) | `spotify` | Eine einzelne goldgelbe Achtelnote mit ovalem Kopf, aufrechtem Hals und einer gebogenen Fahne. Keine Kopfhörer oder weiteren Symbole. |
| [Musizieren](../deviceapp/public/menu-icons/familiar-v1/music-making.png) | `music-making` | Eine kurze Klaviatur mit fünf hellen und drei violetten Tasten in einem korallroten Gehäuse. |
| [Filme](../deviceapp/public/menu-icons/familiar-v1/youtube.png) | `youtube` | Eine blaue Filmklappe mit schrägem Streifenbalken und hellem Wiedergabedreieck. |
| [Nachrichten](../deviceapp/public/menu-icons/familiar-v1/news.png) | `news` | Eine gefaltete Zeitung mit blauem Titelbalken, grünem Bildfeld und kurzen Spaltenlinien. |
| [Malen](../deviceapp/public/menu-icons/familiar-v1/painting.png) | `painting` | Eine nierenförmige Holzpalette mit fünf Farbtupfern und einem diagonal aufliegenden Pinsel. |
| [Aktivierung](../deviceapp/public/menu-icons/familiar-v1/activation.png) | `activation` | Ein einzelnes violettes Puzzleteil mit zwei Zapfen, zwei Aussparungen und gelbem Stern in der Mitte. |
| [Wortraten](../deviceapp/public/menu-icons/familiar-v1/word-guess.png) | `word-guess` | Zwei sandfarbene Spielsteine mit A und B, darunter ein blauer Stein mit einer leeren Lösungslinie. |
| [Sudoku](../deviceapp/public/menu-icons/familiar-v1/sudoku.png) | `sudoku` | Ein 3-mal-3-Raster mit den Ziffern 7, 1 und 2 diagonal auf Blau, Gelb und Violett. |
| [Bewegung](../deviceapp/public/menu-icons/familiar-v1/movement.png) | `movement` | Eine aufrecht stehende Person im blauen Shirt, beide Arme seitlich angewinkelt und angehoben. |
| [Ganganalyse](../deviceapp/public/menu-icons/familiar-v1/gait.png) | `gait` | Zwei versetzte Schuhabdrücke mit getrennten Absätzen. Der grüne Fuß steht vor dem blauen. |
| [Sturzerkennung](../deviceapp/public/menu-icons/familiar-v1/fall-detection.png) | `fall-detection` | Ein blauer Schutzschild mit einer seitlich kippenden Figur im Inneren. |
| [Meine Versorger](../deviceapp/public/menu-icons/familiar-v1/providers.png) | `providers` | Ein türkisgrüner Arztkoffer mit blauem Griff, zwei korallroten Schnallen und hellem Kreuz. |
| [Szenarien](../deviceapp/public/menu-icons/familiar-v1/assistant.png) | `assistant` | Eine blaue Kamera mit rundem Objektiv und vier dunklen Sucherecken. |
| [Medikationsplan](../deviceapp/public/menu-icons/familiar-v1/medication-plan.png) | `medication-plan` | Ein blaues Klemmbrett mit gelber Klammer. Eine Tablette und zwei Kapseln stehen jeweils vor einer kurzen Linie. |
| [Medikamente stellen](../deviceapp/public/menu-icons/familiar-v1/medication-station.png) | `medication-station` | Eine offene blaue Dosierbox mit drei deutlich getrennten Fächern. Zwei runde Tabletten und eine Kapsel liegen darin. |
| [Einnahmeerkennung](../deviceapp/public/menu-icons/familiar-v1/medication-intake.png) | `medication-intake` | Eine einzelne schräge Kapsel in Koralle und Cremeweiß zwischen vier Sucherecken. Kein Bestätigungshaken. |
| [Einstellungen](../deviceapp/public/menu-icons/familiar-v1/settings.png) | `settings` | Ein blaues Zahnrad mit heller Nabe und dunkler Mitte. |

### Installierbare Apps

| App | ID | Motiv für den Farbprompt |
| --- | --- | --- |
| Einkaufsliste | `shopping-list` | Ein grüner Einkaufskorb mit zwei gelben Griffen und drei breiten Schlitzen. |
| Erzählkarten | `story-cards` | Zwei leicht gefächerte Karten in Violett und Cremeweiß. Vorne eine gelbe Sprechblase mit drei Punkten. |
| Wassergläser | `water` | Ein leicht konisches Trinkglas, zu zwei Dritteln blau gefüllt, mit einer Welle und zwei Luftblasen. |

Die drei Paket-IDs sind in [`packageIcons`](../apps/builtins.json) den Dateinamen des Website-Katalogs zugeordnet. Andere installierte Pakete behalten das Standardsymbol für ihren Pakettyp. Nach Änderungen an dieser Zuordnung `node tools/sync-omat-apps.mjs` ausführen.

Wer den früheren zweifarbigen Katalogstil für einen Entwurf braucht, kann diesen Prompt verwenden.

```text
Zeichne [MOTIV] als zentriertes Phosphor-Duotone-Piktogramm.
Nutze eine kräftige Kontur in der Akzentfarbe und eine einzelne
Binnenfläche in derselben Farbe mit 20 % Deckkraft. Transparenter
Hintergrund, keine Kachel, kein Schatten, keine Beschriftung.
```

## Export und Prüfung

Für ein einzelnes Motiv die ausgewählte Grafik als quadratische RGBA-Datei mit 512 × 512 px unter der App-ID im [Icon-Ordner der Device App](../deviceapp/public/menu-icons/familiar-v1/) ablegen. Die PNGs dort sind die Quelle für alle weiteren Kopien. Das [Exportskript](../deviceapp/scripts/generate-familiar-menu-icons.mjs) ruft keine Bildgenerierung auf. Nach Installation der Companion-Abhängigkeiten vom Repository-Stamm aus starten.

```bash
node deviceapp/scripts/generate-familiar-menu-icons.mjs
cd deviceapp
node --import tsx --test src/components/MainMenu/mainMenuIcons.test.ts
```

Für den Website-Katalog den Checkout als Argument übergeben. Die Einstellungen bleiben auf Gerät und Companion App beschränkt. `--check` prüft alle Kopien ohne Schreibzugriff. Beide Befehle laufen vom Repository-Stamm aus.

```bash
node deviceapp/scripts/generate-familiar-menu-icons.mjs ../omat-website
node deviceapp/scripts/generate-familiar-menu-icons.mjs --check ../omat-website
```

Für den Import einer **vollständigen Serie** den ersten Exportbefehl um `--from /pfad/zur/serie` ergänzen. Das ersetzt auch die Quelldateien in der Device App. Größere quadratische PNGs werden auf 512 px verkleinert. Die drei Referenzen lassen sich so zusammen mit den übrigen Motiven importieren.

Prüfe die Symbole bei 32 und 64 px auf hellen und dunklen Flächen. Vergleiche ähnliche Funktionen direkt nebeneinander und achte darauf, dass ihre Formen auch ohne Farbe unterscheidbar bleiben. Die sichtbare Beschriftung bleibt außerhalb des Bildes. Mehr zu Einstellung und Ersatzsymbolen steht unter [Hauptmenü](../deviceapp/docs/menu-icons.md).
