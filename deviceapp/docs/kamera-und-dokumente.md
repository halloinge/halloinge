# Kameramann, Lesen und Scannen

## Videoanrufe

Während eines aktiven Videoanrufs in der Companion-App **Aktivitäten & Tools →
Kameramann** öffnen. Ganzer Raum, Sofagruppe, Person folgen sowie manueller Zoom
(1–3×) und Verschieben wirken auf den vom Gerät gesendeten Videostream, auch für
weitere Konferenzteilnehmer. Die eigene Vorschau zeigt denselben Ausschnitt.
Audio bleibt unverändert. Es handelt sich um digitalen Zuschnitt, nicht um
optisches Zoomen oder einen Kameramotor.

„Person folgen“ nutzt den bereits gebündelten MediaPipe-Pose-Worker lokal auf dem
Gerät. Eine einzelne erkannte Person wird langsam nachgeführt. Ohne erkennbare
Person öffnet sich der Ausschnitt zum Raum; ein Modellfehler setzt die Raumansicht
zurück. Die Sofagruppe ist ein fester zentraler Ausschnitt. Auflösung, Gegenlicht,
Verdeckungen und die Raspberry-Pi-Leistung begrenzen die Bildqualität und das
Tracking. Bildschirmfreigabe pausiert Tracking und Companion-Kamerasteuerung.
Beim Auflegen werden Quellkamera, Canvas-Track, Worker und Zeichentimer beendet;
ein neuer Anruf startet mit dem ganzen Raum. Browser ohne Canvas-Capture behalten
die normale Kamera und melden keine Ausschnittsteuerung.

Die bestehende authentifizierte WebRTC-Verbindung transportiert
`camera-framing.set` über `memo.remote-control.v1`; eine Statusantwort bestätigt
die angewendeten Einstellungen. Keine neue Verbindung oder zusätzlicher Port.

## Lesen & Lupe / Scannen

Beide Apps lassen sich unter **Companion → Apps → Hauptmenü** ein- und ausblenden.
Direktpfade: `/menu/reader` und `/menu/scanner`.

1. Kamera starten. Dokument vollständig ins Bild oder in den A4-Rahmen halten.
2. „Jetzt aufnehmen“ wählen und ruhig halten. Nur der markierte
   Ausschnitt wird aufgenommen; „Ganzes Bild verwenden“ nimmt das ganze Bild auf.
3. Das Dokument kann danach weggelegt werden. Die Kamera wird freigegeben.
4. **Lesen & Lupe** erkennt deutsche Druckschrift lokal mit Tesseract.js.
   Beim ersten Öffnen lädt das Gerät Worker, WebAssembly und das deutsche
   Sprachmodell von der eigenen App. Das Foto und der Text bleiben im
   Arbeitsspeicher auf dem Gerät. Zurück und Schließen verwerfen beides.
   Den gewünschten Absatz antippen oder mit „Vorlesen“ ab der angezeigten
   Seite lesen lassen. Der aktuelle Satz wird hervorgehoben. „Tempo“ wechselt
   die Geschwindigkeit, „Satz wiederholen“ liest den letzten Satz erneut.
   Zum Vorlesen muss eine lokale deutsche Systemstimme verfügbar sein.
   Es gibt keinen Wechsel zu Online-Stimmen. Ohne Worker oder WebAssembly
   steht die Bildlupe zur Verfügung.
5. **Scannen** überträgt das Foto schon bei der Aufnahme zur Online-Texterkennung.
   **Für Betreuung speichern**
   speichert das Bild und den erkannten Text beim zugeordneten Patienten.
   Ohne erfolgreich erkannten Text lässt sich das Bild nach Abschluss/Fehler
   der Erkennung trotzdem speichern. „Neu aufnehmen“ ersetzt die Vorschau;
   nach dem Speichern lässt sich ein weiteres Dokument scannen.
   Vorlesen und Lupe sind ausschließlich im eigenen Hauptmenüpunkt verfügbar.

Die Bildvergrößerung funktioniert ohne Internet. Beim Scannen benötigen
Texterkennung und Online-Ablage eine Verbindung. Nach Verbindungsfehlern bleibt das Standbild bis zum
Verlassen der Ansicht im Arbeitsspeicher; Wiederholen verwendet dieselbe
Aufnahme-ID und erzeugt keinen zweiten Scan. Es gibt keine dauerhafte lokale
Offline-Warteschlange. Das Lesen allein legt kein Dokument in der Companion-DB
an. Die Texterkennung kann Fehler enthalten und unleserliche Stellen markieren;
das Original bleibt bei gespeicherten Scans verfügbar. Zuschnitt ist rechteckig;
es gibt keine automatische Perspektivkorrektur.

## Companion-Dokumentbereich

Unter **Apps → Dokumente & Scans** erscheinen neue Aufnahmen automatisch
(15-Sekunden-Abfrage, 30 Dokumente pro Seite). Originalbild öffnen/herunterladen,
Titel bearbeiten, Text prüfen/korrigieren/kopieren/herunterladen und Dokument
löschen sind dort möglich. Scans werden nicht in die Fotogalerie oder Diashow
übernommen.

## Betrieb und Zugriff

Die Companion-API verwendet ihre vorhandene MongoDB für separate `DocumentScan`
Datensätze. Jeder Scan enthält ein serverseitig neu kodiertes JPEG (höchstens
2400 Pixel Kantenlänge), Text, Patient, Organisation und Aufnahme-ID. Uploads sind
auf 6 MiB JPEG und 20 Millionen Eingangspixel begrenzt. Gespeicherte Bildbytes
zählen gegen das vorhandene Organisations-Speicherlimit. Neue DB-Indizes werden
wie bei den übrigen Mongoose-Modellen bereitgestellt; die eindeutige Kombination
Patient/Organisation/Aufnahme-ID ist für konkurrierende Uploads erforderlich.

Für Scans nutzen Geräte die same-origin Express-Brücke
`/api/device-pairing/document-reading` bzw. `/document-scans`. Sie leitet den
Geräteschlüssel an die Companion-API weiter. Patient und Organisation stammen
immer aus der Geräteauthentifizierung. Companion-Zugriffe laufen über
`/v1/apps/:patientId/document-scans` mit den bestehenden Patientenrechten.
Antworten und Downloads sind privat und nicht cachebar.

Die Texterkennung beim Scannen verwendet den vorhandenen serverseitigen `OPENAI_API_KEY` der
Companion-API und deren KI-Budgetreservierung/-abrechnung. Modell: `gpt-4o`,
Bilddetail `high`, maximal 6000 Ausgabetokens, kein API-Response-Storage.
Der OCR-Auftrag ignoriert Personen und Fotos und schreibt ausschließlich sichtbare
Schrift ab, einschließlich gedruckter Namen. Die Antwort wird als strukturiertes
Textfeld geprüft. Ablehnungen, gefilterte Antworten und ungültige oder unvollständige
JSON-Antworten werden als Erkennungsfehler behandelt und nicht angezeigt,
vorgelesen oder als Dokumenttext übernommen. Das Bild bleibt zum Vergrößern oder
erneuten Erkennen erhalten; bei sehr langen Texten einen kleineren Abschnitt
aufnehmen. API und device app müssen für die deutsche Fehlermeldung aktualisiert
werden.
Siehe [OpenAI-Bildverarbeitung](https://developers.openai.com/api/docs/guides/images-vision).
Ohne Schlüssel funktionieren Aufnahme, Vergrößerung und Bildablage weiterhin;
die Texterkennung meldet einen Fehler. Keine neuen Umgebungsvariablen erforderlich.

## Verifikation

Automatische Tests prüfen Ausschnittgrenzen, Protokollvalidierung, Kamera-/Worker-
Cleanup, verlustfreie Textseiten, Bildvalidierung, Zugriffsabgrenzung, idempotente
Uploads und Speicherfreigabe bei Fehlern. Browserprüfungen können Kamera und
OCR-/Speicherantworten simulieren. Echte Schärfe, Tracking-Geschwindigkeit,
Systemstimme und Zwei-Geräte-Anrufe müssen zusätzlich mit der Zielhardware und
dem produktiven Companion geprüft werden.

Die Rezeptansicht der Küche kann Audioabschnitte über die authentifizierte
Same-Origin-Route `/api/documents/speech` laden. **Lesen & Lupe** nutzt diese
Route nicht.
