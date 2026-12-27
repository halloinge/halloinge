# Vier Tasten in der Device App

Die Bedienung ist mit [den Beispielen im Designsystem](/design-system#Tastatur)
und in der jeweiligen App prüfbar. Die Tastatur funktioniert auch bei
deaktiviertem externem Controller. Im Electron-Kiosk werden gesperrte
Menütasten als Zurück-Aktion an die vertrauenswürdige Geräteansicht
weitergereicht. Die Browserfunktionen bleiben gesperrt. Unter Android
erhält die aktive Ansicht zuerst die Zurück-Aktion. Auf der Startseite
bleibt die Systemtaste für Android reserviert.

| Taste | Verhalten |
| --- | --- |
| Menü, Escape, ContextMenu oder BrowserBack | Entspricht der Rücktaste oben links. Zuerst den Dialog schließen oder die aktuelle Eingabe verlassen, dann eine Ebene höher gehen. |
| Links und rechts | Eine Karte markieren, in einem Lesetext blättern oder eine verfügbare Aktion fokussieren. An den Rändern bleibt die Auswahl stehen. |
| Auswählen oder Enter | Die markierte Aktion ausführen oder den nächsten ausdrücklich bezeichneten Schritt bestätigen. |

Bei einer Folge bleiben unten **Zurück**, Beschreibung und Position sowie
**Weiter** sichtbar. Die Leiste navigiert innerhalb der Folge. Das obere
**Zurück** verlässt die Folge. Bei mehreren Werkzeugen wandert der Fokus
auch auf die Schaltflächen der Leiste. Einzelaktionen, laufende Gespräche
und Warnungen haben ihre eigenen beschrifteten Aktionen. Die Startseite und
die erstmalige Kopplung sind Einstiegspunkte ohne übergeordnete Seite.

## Prüffälle für die integrierten Apps

Die folgenden Schritte sind eine Prüfliste. Für Kamera, Anrufe, Erkennung und
Wiedergabe sind zusätzlich reale Geräte und freigegebene Testdaten erforderlich.

| Ansicht | Mit den vier Tasten prüfen |
| --- | --- |
| Startseite und Hauptmenü | Hauptmenü öffnen, alle Kacheln über die Seitengrenze erreichen, Menü führt zur Startseite. |
| Szenarien | Eine sichtbare Aktion wählen. Die Uhr im Hintergrund darf keinen Fokus erhalten. |
| Medikationsplan | Bei einem langen Tag alle Einträge vor dem nächsten Datum lesen. |
| Medikamente stellen | In der Simulation die Werkzeuge anwählen. Beim Markieren pro Ecke erst die horizontale, dann die vertikale Position bestätigen. Menü bricht die Markierung ab. |
| Wetter | Vorhersage blättern. Bei einem Ladefehler den erneuten Versuch auslösen. |
| Home Assistant | Die Geräteansicht öffnen und über Menü verlassen. Die eingebettete Oberfläche separat prüfen. |
| Radio | Sender markieren, erst mit Auswählen starten. Im Player Lautstärke, Stopp und Senderwechsel erreichen. |
| Nachrichten | Meldung auswählen, Abschnitte lesen, zur gewählten Meldung zurückkehren. |
| Spotify | Playlist markieren, starten und die einzelnen Wiedergabeaktionen ansteuern. |
| Musizieren | Instrument öffnen, einzelne Töne auswählen und spielen. Menü führt zur Instrumentenauswahl. |
| YouTube | Playlist und Video auswählen, Suche bearbeiten, Wiedergabe bedienen und Ebene für Ebene zurückgehen. |
| Kalender | Alle Abschnitte eines vollen Tages anzeigen und anschließend das Datum wechseln. |
| Versorger | Kontakt öffnen und Details lesen. Ein Anruf erfordert eine eigene Bestätigung. |
| Aktivierung | Aufgabe auswählen, einzelne Schritte durchgehen und zur Auswahl zurückkehren. |
| Bewegung | Übung auswählen und die Vorbereitung mit oder ohne Kamera durchgehen. |
| Ganganalyse | Vorbereitung, Messung und Ergebnis prüfen. Abbruch und Rückweg müssen erreichbar bleiben. |
| Biografie | Thema auswählen und die einzelnen Schritte vor und zurück durchgehen. |
| Malen | Farbe und Fläche auswählen. Beim Freimalen „Mit Tasten malen“ öffnen, je Punkt beide Koordinaten bestätigen, mit Menü zur Palette zurückgehen und den Strich rückgängig machen. |
| Lesen und Lupe | Aufnahme prüfen, vergrößern, Ausschnitt verschieben, Text lesen und vorlesen lassen. |
| Dokument scannen | Aufnahme, erneute Aufnahme und Speichern erreichen. |
| Fotos | Fotos durchblättern. Bei Video und Audio auch Wiedergabe, Spulen und Beitragswechsel einzeln auswählen. |
| Bilderquiz | Frage, Antwort und nächste Karte durchgehen. Menü führt zum Quizstart. |
| Wörter raten | Einen Buchstaben bestätigen und prüfen, dass gewählte Buchstaben übersprungen werden. |
| Sudoku | Feld bestätigen, Zahl, Löschen oder Prüfen auswählen. Menü verlässt zuerst die Zahlenauswahl. |
| Foto-Schatzsuche | Aufgabe lesen, Fund bestätigen und die gemeinsame Suche verlassen. |
| Anrufe | Kontakt markieren, ohne zu wählen. Annehmen, Ablehnen und Beenden nur mit einem Testkontakt prüfen. |
| Uhr | Mit Menü zurückkehren. |
| Helligkeit | Mit den Pfeilen heller und dunkler stellen und beide Grenzwerte prüfen. |
| Einnahmeerkennung | In der Testumgebung die sichtbaren Aktionen, Hinweise und Abbruchmöglichkeiten prüfen. |
| Sturzerkennung | Im Testmodus die Warnung und deren eigene Aktionen prüfen. |
| WhatsApp | Die Geräteansicht öffnen und über Menü verlassen. Die eingebettete Oberfläche separat prüfen. |
| Anleitung | Schritte durchblättern und den gesprochenen Hinweis starten oder stoppen. |

## Wartung und weitere Ansichten

Das Wartungsmenü öffnet mit Auswählen die markierte Zeile und merkt sie sich
beim Zurückgehen. Jede Zeile einzeln aufrufen und mit Menü verlassen.

- WLAN, Baseprompt, Sprach-Chat und Videoanrufe
- System & Widgets, Geräte & Nutzer, Kamera & Audio und Testvideos im Entwicklungsmodus
- Notifications, Smilie configuration, Bildanalyse, Deep AI Ergebnisse und paperlesspaper

In einem Eingabefeld öffnet Auswählen die Bildschirmtastatur oder die
Wertauswahl. Ein Zeichen eingeben und mit Menü den Entwurf verwerfen.
Anschließend einen Testwert übernehmen. Bei einer langen Seite auch die
Abschnittstasten erreichen. Durch Klick oder Tab bleibt direkte Eingabe möglich.

Zusätzlich die Kopplung, die Downloadseite, den Testdatenrekorder, die
Fehlerseite sowie installierte Apps mit und ohne Freigabe prüfen. Bei
Dialogen bleibt der Fokus in der obersten Ansicht. Externe Websites und
Betriebssystemdialoge haben eine eigene Tastatursteuerung.
