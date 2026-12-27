# Ganganalyse mit einer Weitwinkelkamera

Die Device-App enthält mit **Ganganalyse** eine eigenständige App für die
experimentelle, rein lokale Auswertung von Fußbewegungen. Die Companion-App
steuert sie unter **Apps → Ganganalyse**. Direkter Gerätepfad: `/menu/gait`.
Die separate App **Bewegung** öffnet unter `/menu/movement` direkt die Übungen.
Beide Apps lassen sich im Hauptmenü unabhängig anordnen und ausblenden. Die
bisherigen Pfade `/menu/movement/gait` und `/menu/movement/coach` bleiben als
Direkteinstiege in die jeweilige App erreichbar.

## Bedienung

1. Die Kamera fest aufstellen. Eine seitliche Aufnahme geraden Gehens ist das
   bevorzugte Profil. Die Frontansicht ist bei Verdeckung und schlurfenden Füßen
   deutlich eingeschränkt. Profil und maximale Dauer (20–120 Sekunden) können in
   der Companion-App für die nächste Messung gewählt werden.
2. Den ganzen Körper und beide Füße innerhalb des eingeblendeten Rahmens halten.
   Der Rahmen meidet die äußeren 12 % der Bildbreite; er korrigiert keine
   Objektivverzerrung. Gewohnte Gehhilfen beibehalten, nötige Begleitung sicherstellen.
3. **Am Gerät öffnen**, dann **Kamera vorbereiten**. Nach mindestens zwei Sekunden
   überwiegend brauchbarer Bilder wird **Messung starten** freigegeben (mindestens
   90 % zeitlich brauchbar, 15 Bilder/s, keine Bildlücken über 200 ms). Einzelne
   kurze Erkennungsfehler setzen die Vorbereitung nicht mehr vollständig zurück.
   Anhaltend unsichtbare Füße oder mehrere Personen sperren den Start wieder.
   Vorbereitung öffnet die Kamera, aber beginnt noch keine Messung.
   Touch, die vorhandenen Controlleraktionen und die aktiven
   Sprachaktionen verwenden dieselben Bedienfunktionen.
4. Gerade durch den Bildbereich gehen. Erst außerhalb des Messbereichs wenden.
   **Beenden und auswerten** beendet früher; andernfalls endet die Aufnahme nach
   der gewählten Maximaldauer. **Abbrechen** verwirft die aktuelle Messung.
5. Ergebnisse und Qualitätsangaben am Gerät oder in der Companion-App prüfen.
   Vor der nächsten Aufnahme oder dem Verlassen der Ganganalyse den JSON-Bericht
   in der Companion-App herunterladen, wenn die Messung aufbewahrt werden soll.

Die Companion-App kann ein zugeordnetes Gerät auswählen und empfängt dessen
bestätigte Befehle und aktuelle Messphase. Bei unterbrochener Verbindung sind
Start und Streckenmarkierungen gesperrt. Eine lokale Messung endet weiterhin
spätestens nach ihrer Maximaldauer. Es wird kein neuer WebSocket-Port benötigt.

Live-Hinweise bestätigen einen gleichbleibenden Erkennungsfehler erst nach
800 ms und bleiben mindestens zwei Sekunden lesbar. Die Erholung muss mindestens
1,2 Sekunden bestehen. Wechselnde unsichere Körperpunkte erhalten einen gemeinsamen
Hinweis. Der feste Bildrahmen und die reservierte Hinweisfläche verhindern
Farbflackern und Größenwechsel des Kamerabilds; die unruhige Skelettüberlagerung
entfällt. Diese Beruhigung betrifft ausschließlich die Bedienung. Ungültige
Einzelbilder bleiben für die eigentliche Gangberechnung ungültig.

## Welche Werte entstehen?

- Schrittfrequenz und mittleres Schrittintervall aus wechselnden Extrema der
  geglätteten, körpergrößennormierten Fußbewegung.
- Anzahl der tatsächlich ausgewerteten Schritte, **keine vollständige Zählung
  aller während der Sitzung gegangenen Schritte**.
- Experimentelle Schwankung der Schrittintervalle erst ab 20 gültigen Intervallen.
- Aufnahmedauer, ausgewertete Dauer, zeitlich gewichteter brauchbarer Anteil,
  tatsächlich erreichte Auswerterate und größte Bildlücke.
- Optional Geschwindigkeit aus einer **manuell gestoppten, vorher vermessenen
  Strecke**. Dafür 1–10 Meter in der Companion-App angeben und beim Übertritt der
  Start- und Ziellinie die entsprechende Schaltfläche drücken. Das geht am Gerät
  oder in der Companion-App. Reaktionszeiten und bei Fernsteuerung Netzwerklatenz
  gehören zum Fehler dieser Stoppuhrmessung; sie ist keine automatische
  kamerabasierte Geschwindigkeitsmessung.

Die Ausgabe ist keine medizinische Beurteilung. Es gibt keine Diagnose,
Sturzrisikoklassifikation oder automatisch verordnete Gangkorrektur. Fußkontakte,
Stand-/Schwungphase, Links-rechts-Belastung, Schrittlänge, Spurbreite, Druck und
metrische 3D-Winkel werden nicht aus unkalibrierten Bildern behauptet.

## Verarbeitung und Ablehnung

MediaPipe läuft im lokalen Worker und stellt die vollständigen 33 Landmarken
bereit. Für die Ganganalyse werden bis zu zwei Personen gesucht; bei mehr als
einer erkannten Person wird das Bild nicht ausgewertet. Der bisherige
17-Punkte-Adapter des Bewegungstrainers bleibt erhalten.

`requestVideoFrameCallback` liefert Medienzeitstempel. Doppelte Bilder werden
nicht erneut ausgewertet; Inferenzzeiten ersetzen die Aufnahmezeit nicht. Es
läuft höchstens eine Inferenz gleichzeitig. Es werden keine fehlenden Bilder
synthetisch ergänzt. Speicherbedarf und Dauer sind begrenzt.

Eine automatische Auswertung braucht mindestens fünf Sekunden Aufnahme,
15 tatsächlich ausgewertete Bilder/s, 80 % zeitlich brauchbare Aufnahme und sechs
plausible Schrittintervalle aus zusammenhängenden geraden Abschnitten. Zusätzlich:

- Sichtbarkeitswert von mindestens 0,65 für Schultern, Hüfte, Knie, Knöchel,
  Fersen und Fußspitzen sowie genügend Körperhöhe im Bild;
- Unterbrechung der Zeitreihe bei Verdeckung, Positionssprüngen oder Bildlücken
  über 200 ms; kein Überbrücken von Pausen;
- Zurückweisung von Abschnitten mit erkannten Richtungswechseln;
- Mindestbewegung des Körpers, um ruhiges Stehen und Marschieren auf der Stelle
  nicht als Vorwärtsgehen auszuwerten;
- mindestens vier aufeinanderfolgende plausible Intervalle pro akzeptierter
  Serie und wechselnde Extremrichtungen.

Diese Schwellen sind technische Startwerte, keine nachgewiesenen klinischen
Genauigkeitsgrenzen. Besonders langsamer, asymmetrischer oder schlurfender Gang
kann abgelehnt oder falsch geschätzt werden. Auch ein akzeptiertes Ergebnis muss
vor klinischer Verwendung mit Referenzdaten der vorgesehenen Zielgruppe geprüft
werden. Die Randbeschränkung ersetzt weder eine optische Kalibrierung noch eine
Validierung des Weitwinkelobjektivs.

Kamerafehler, ausbleibende Bilder, Tabwechsel, Navigation und die Übergabe der
Kamera an andere Funktionen beenden oder verwerfen die Messung. Spät erteilte
Kamerafreigaben nach Abbruch/Timeout dürfen keinen Stream zurücklassen.

## Daten und Schnittstellen

Bilddaten verbleiben lokal und werden nicht gespeichert oder an die Companion-App
übertragen. Landmarken werden direkt auf eine begrenzte temporäre Zeitreihe
reduziert; nach Auswertung oder Abbruch wird diese freigegeben. Ergebnisse bestehen
nur während der geöffneten Ganganalyse. Es gibt noch keine automatische dauerhafte
Patientenakte oder Verlaufsdatenbank. Der Bericht enthält Algorithmusversion,
Aufnahmeprofil, Kennzahlen und Qualitätsangaben.

Erweiterte erlaubte Befehle des bestehenden Companion-Sync-Protokolls:

- `gait.open`: Vorbereitung öffnen, ohne Kameraaufnahme.
- `gait.prepare`: vollständige Einstellungen `{ durationSeconds, view, distanceMeters }`
  anwenden und Kamera vorbereiten. `view` ist `side` oder `front`, `distanceMeters`
  ist `null` oder eine Zahl von 1 bis 10.
- `gait.start`: nur nach erfolgreicher, aktueller Bildprüfung.
- `gait.stop`: auswerten und Kamera freigeben.
- `gait.cancel`: verwerfen und Kamera freigeben.
- `gait.marker`: Start-/Zielmarke der optionalen manuellen Streckenzeit.

Alle anderen Gangbefehle erwarten keinen Payload. Die bestehenden Organisations-
und Patientenzugriffsgrenzen des Companion-Sync-Servers gelten unverändert.
`device.state.gait` berichtet Einstellungen, Phase, Qualitätshinweis und Ergebnis.

## Entwicklungsprüfung und verbleibende Validierung

Reproduzierbare Algorithmen- und Protokollprüfungen vom Repository-Root:

```bash
node --import ./deviceapp/node_modules/tsx/dist/loader.mjs --test \
  deviceapp/src/components/GaitAssessment/gaitEngine.test.ts \
  deviceapp/src/components/GaitAssessment/gaitFeedback.test.ts \
  deviceapp/src/components/CompanionBridge/protocol.test.ts \
  deviceapp/src/components/MovementCoach/movementCoachPoseProtocol.test.ts
```

Companion-Sync einschließlich Zugriffstrennung: von `companion/` aus
`yarn workspace @avatarmediki/companion-api test tests/unit/companionSync.ws.test.ts`.
Die normalen Typecheck-, Lint- und Build-Prüfungen der Apps bleiben erforderlich.

Im Browser wurden ein künstlicher, personenfreier Videostream mit echter
MediaPipe-Inferenz sowie der Ablauf mit synthetischen Pose-Daten geprüft. Letztere
prüfen Bedienung, Zeitreihe und Ergebnisdarstellung, nicht die Genauigkeit der
Körpererkennung. Die Zielkamera, Raspberry-Pi-Leistung und echte Gangaufnahmen
wurden damit noch nicht validiert. Als nächster Praxisschritt sind synchronisierte
Referenzaufnahmen mit tatsächlichem Gehen, Gehhilfen und verschiedenen Licht- und
Abstandsbedingungen erforderlich. Siehe auch `ganganalyse-plan.md`.
