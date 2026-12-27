# Automatische Einnahmeerkennung

Die Companion App bietet unter **Apps → Medikamenteneinnahme** den Schalter
**Einnahmeerkennung aktivieren** und den Gesamtzeitraum ab Einnahmezeit (Stunden und Minuten,
1 Minute bis 3 Stunden, Standard 1 Stunde). Die ANABOX-Verbindung wird wie bisher unter
**Medikationsplan** eingerichtet. Es sind keine neuen Umgebungsvariablen nötig.

Das gekoppelte Gerät liest `/devices/medication-intakes` über den same-origin
Express-Proxy alle zwei Sekunden. Der Companion-Server verwendet den verschlüsselt
hinterlegten Memo-Schlüssel und den zugeordneten externen Patienten. Wiederholungen
werden mit dem vorhandenen Memo-Kalenderhelper aufgelöst; gebackene Termine und
Medikamente desselben Zeitpunkts werden zusammengeführt. `intake.time` aus Memo
ist das Entnahmesignal. Unbekannte Hardware-Button-Events bestätigen keine Einnahme.

Ab Fälligkeit beginnt der Beobachtungszeitraum mit einem stillen Hinweis und
einem Kamera-Ringpuffer im Arbeitsspeicher. Der Hinweis zeigt beispielsweise
„Ihre nächste Einnahmezeit: 9:00 Uhr“ mit der geplanten Uhrzeit in der eingestellten
Zeitzone. Er fordert noch nicht zur Einnahme auf. Er kann geschlossen werden, ohne die spätere
Erinnerung auszuschalten.

Die vier Stufen beziehen sich auf den konfigurierten Gesamtzeitraum:

- **0 %:** „Ihre nächste Einnahmezeit: 9:00 Uhr“, ohne Ton.
- **30 %:** „Bitte nehmen Sie Ihre Medikamente“, ohne Ton.
- **60 %:** dieselbe Aufforderung mit Ton.
- **100 %:** Rückfrage mit „Beantworten“, falls die Einnahme noch offen ist.

Bei zwei Stunden ab 9:00 Uhr beginnen diese Stufen um 9:00, 9:36, 10:12 und
11:00 Uhr. Bestehende Minutenwerte bleiben gespeichert; die Companion-App zeigt
sie als Stunden und Minuten an. Die frühere feste 30-Minuten-Regel entfällt.
Der Ton läuft jeweils drei Sekunden und pausiert danach fünf Minuten. Zwischen
60 und 100 % steigt seine Lautstärke von 20 auf bis zu 100 Prozent der eingestellten
Wiedergabelautstärke; jeder Ton blendet außerdem sanft ein. Globale Stummschaltung
und Lautstärke bleiben wirksam, die Systemlautstärke wird nicht verändert.
Erfolgreiche Erkennung beendet den Ablauf ohne Rückfrage. Die Anzeige lautet
„Einnahme von 9:00 Uhr erkannt“ mit der jeweiligen geplanten Uhrzeit.

**Alarm ausschalten** beendet den Ton und schließt den Hinweis; die bestehende
Beobachtung läuft weiter; die Rückfrage bei 100 % bleibt vorgesehen. Die Entnahme beendet den Alarm ebenfalls. Aufnahme
und Auswertung erhalten eigene stille Statusanzeigen. Solange keine Bilder
vorliegen, meldet die Anzeige die Vorbereitung statt einer laufenden Aufnahme.
Ist die Aufnahme abgeschlossen, aber die Auswertung noch blockiert, wird das
Warten auf den Start der Auswertung angezeigt. Erst wenn die Auswertung
tatsächlich läuft, erscheint „Die Aufnahme wird ausgewertet“.

Das Ergebnis bleibt im Notification Center rechts neben der Uhr auf dem
Startbildschirm sichtbar, auch nach dem Schließen der Abschlussmeldung.
Eine große, kurze Überschrift zeigt den Zustand, ohne zusätzliches Datum oder
Uhrzeit; die stille Einleitung und das erfolgreiche Kameraergebnis nennen die
geplante Einnahmezeit. Die erklärenden
Texte bleiben im Einnahmeablauf. Bei einer Rückmeldung
im Gespräch bleiben deren Herkunft und ein vorhandenes Kameraergebnis erkennbar.
Andere Hinweise und Erinnerungen
bleiben im selben Bereich erreichbar. Das Ergebnis wird beim nächsten
fälligen Zeitraum ersetzt. Kameraerkennung, ausdrückliche Gesprächsrückmeldung
und ungeklärte Ergebnisse sind getrennt formuliert; ein Gesprächsabschluss
allein bestätigt keine Einnahme. Ein fehlgeschlagener Kamera-/Auswertungslauf
führt weiterhin zur Rückfrage, nicht zur Bestätigung.

Für ein Neuladen wird nur der letzte reguläre Ergebnisstatus pro Patient lokal
zwischengespeichert (keine Bilder, Namen oder Transkripte). Die gespeicherten
Serverberichte stellen das Ergebnis ebenfalls wieder her, auch wenn der
zugehörige Termin nicht mehr im aktuellen Kalenderfenster liegt. Ein neuer
Zeitraum oder das Deaktivieren der Erkennung entfernt den alten Status.
Testresultate werden als Test gekennzeichnet und nicht als reguläres Ergebnis
zwischengespeichert. Andere globale Warnungen werden nicht überschrieben.

Frames älter als 30 Sekunden werden verworfen. Damit bleiben auch bei einem
um 12–18 Sekunden verzögerten Signal Vorbereitung und kurze Einnahmebewegungen
erhalten. Der Empfang des Entnahmesignals
fixiert den Puffer; weitere 50 Sekunden werden aufgenommen. Das ergibt maximal
80 Sekunden einschließlich Vorlauf, unabhängig von Bildrate oder verspäteten
Timer-Ticks. Die vorhandene YOLO-/KI-Auswertung verarbeitet die Aufnahme.
Kameraausfall, unterbrochene Aufnahme, unklare Auswertung oder fehlende Entnahme
führen zur Rückfrage „Hast du deine Medikamente genommen?“ mit „Beantworten“.
Ein später gestartetes Gerät erfindet keine Aufnahme vor der Entnahme.

Nach Ablauf der Wartezeit geht der Alarm in die Rückfrage über. Bei Becherentnahme
endet der Alarm sofort beim nächsten erfolgreichen Abgleich. Ein fehlgeschlagener
Abgleich gilt niemals als Entnahmesignal. Ohne frischen Abgleich werden keine
neuen Beobachtungen gestartet. Die Kamera anderer Funktionen, insbesondere eines
Videoanrufs, kann zeitweise nicht für die Einnahmeerkennung verfügbar sein.

`MedicationIntake` speichert einen eindeutigen Eintrag je lokalem Patienten und
externem Patienten/Zeitpunkt: Memo-Kalender-IDs, Medikamentennamen, geplante Zeit,
Empfangszeit, Auswertungs-ID, Ergebnis, Frame-Zeitraum sowie Sprachfeedback mit
Transkript. Kameraergebnis und Selbstauskunft bleiben getrennt. Die bekannten
Erkennungsereignisse mit Evidenzbildern bleiben in der vorhandenen Detailansicht.
Die neue Ergebnisablage benötigt keine fest konfigurierte Geräte-ID.

Die Bildauswahl berücksichtigt die ganze Aufnahme unabhängig von Personentrack-Grenzen,
die kurze Hand-Mund-Bewegung und den tatsächlichen Becherentnahmezeitpunkt.
Die erste Prüfung erhält bis zu 12 Bilder, weitere Prüfungen bis zu 15 und 18.
Zusätzliche Bilder prüfen zunächst weitere lokal erkannte Hand-Mund-Sequenzen
anderer Tracks und schließen dann zeitliche Lücken. Die ausgewählte stärkste
Bewegung kann bloß Trinken sein; eine frühere kurze Bewegung darf nicht durch
Tracking-Unterbrechungen entfallen. Bildunterschriften verwenden die Aufnahmezeitstempel.
Die Einnahmeprüfung erhält vollständige Szenenbilder einschließlich Tisch und
Medikamentenbehälter. Die KI muss die handelnde Person visuell zuordnen und darf
Handlungen verschiedener Personen nicht zu einer Einnahme verbinden. Aufnahmen
ohne jede erkannte Person bleiben nicht auswertbar. Die Diagnose kennzeichnet
diese Auswahl als `scene-context-v3` und protokolliert den Evidenzzeitraum.
Bei sichtbarem Medikamentenbehälter, fehlender Entnahmesequenz und negativem
Ergebnis wird auch unter 35 % ein zweiter Durchlauf mit zusätzlicher Evidenz
angefordert. Das bestätigt keine Einnahme automatisch; die Bildgrenze bleibt 18.
Ein Behälter in der anderen Hand und ein plausibler Handwechsel sind keine
Widersprüche; sichtbares Wegwerfen und reines Trinken bleiben Ausschlussgründe.
Eine verdeckte Tablettenentnahme allein löst keine kritische Zweitprüfung aus.

Die Übersicht zeigt Kameraergebnis und Gesprächsrückmeldung unabhängig voneinander.
Neue abgeschlossene Gespräche speichern `feedback.reportedIntake` als `taken`,
`not_taken` oder `unclear` aus einem expliziten internen Zusammenfassungsfeld.
Nur eine ausdrückliche Aussage zur bereits erfolgten konkreten Einnahme darf
`taken` ergeben. Ältere Freitext-Zusammenfassungen werden sichtbar angezeigt,
aber nicht automatisch als Bestätigung interpretiert oder umgeschrieben.
Bei einer erfolgreichen YOLO-Auswertung ohne erkannte Person wird
`person_not_detected` statt einer negativen Einnahmeentscheidung gespeichert.

Nicht bestätigte Schreibvorgänge werden pro Patient im Browser gespeichert und
wiederholt; Rohbilder gehören nicht in diese Warteschlange. Gesprächsfortschritte
werden als unvollständig gesichert und können durch den Gesprächsabschluss ergänzt
werden. Abgeschlossene Ergebnisse werden bei wiederholten Requests nicht überschrieben.
Bereits über die Rückfragefrist hinaus vergangene Termine werden beim Start nicht
nachträglich begonnen. Rechtzeitig gestartete Beobachtungen können wiederaufgenommen
werden. Entfällt ein Termin in einem frischen, erfolgreichen Abgleich, endet die
zugehörige Beobachtung und Rückfrage. Bereits gespeicherte Gesprächsdaten bleiben erhalten.
Nach einem Neustart werden vorhandene Ergebnisse berücksichtigt; fehlende Rohbilder
werden als ungeklärte Einnahme behandelt. Das Gerät muss für die Aufzeichnung
laufen und Zugriff auf die Kamera haben.

## Testbedienung in der Companion App

Unter **Apps → Medikamenteneinnahme → Einnahmeerkennung testen** ein gekoppeltes
AvatarMediKi-Gerät auswählen. Ein Testtermin lässt sich sofort, in 30 Sekunden
oder in einer Minute starten. Die automatische Erkennung muss dafür nicht
aktiviert und keine ANABOX verbunden sein. Das Gerät muss online sein; Alarm,
Kamera und gegebenenfalls Sprachchat laufen tatsächlich auf diesem Gerät.
Für Tests keine Medikamente einnehmen.

- **Becherentnahme simulieren:** Sobald der vom Gerät bestätigte Puffer mindestens
  30 Sekunden läuft, das Signal auslösen. Es folgen 50 Sekunden Aufnahme und
  die echte Auswertung mit Speicherung des Ergebnisses.
- **Rückfrage ohne Becherentnahme · Wartezeit überspringen:** Die Wartefrist überspringen und direkt die
  Rückfrage anzeigen lassen.
- **Einnahme nicht erkannt testen:** Ein ausdrücklich als simuliert markiertes
  negatives Ergebnis erzeugen und den Rückfrage-/Sprachfeedbackablauf testen.
- **Aufnahme beenden und auswerten:** Während einer Testaufnahme die restlichen
  50 Sekunden überspringen und die echte Auswertung mit den bisher aufgenommenen
  Bildern starten. Reguläre Einnahmeaufnahmen behalten ihre volle Dauer.
- **Test abbrechen:** Aufnahme und gegebenenfalls Sprachchat beim nächsten
  Geräteabgleich beenden. Eine bereits laufende Auswertungsanfrage kann noch
  fertiglaufen; ihr Ergebnis wird für den abgebrochenen Test verworfen.

Jeder Test zeigt den vom Gerät gemeldeten Ablaufstatus, Frame-Anzahl und Zeitpunkt
der letzten Rückmeldung. Ergebnis und Gesprächstranskript erscheinen beim Test.
Die aufklappbare Auswertung enthält **Erkennungsergebnisse**, **Gespräch** und
**Laufprotokoll**. Neue Kameraauswertungen speichern zusätzlich alle lokalen
Bildbewertungen, ausgewählte Evidenzindizes, KI-Verifikation mit Hinweisen und
Alternativen, Tokenverbrauch und geschätzte Kosten sowie das Pipelineprotokoll.
Diese Diagnosedaten werden auch bei fehlgeschlagener Verifikation gesichert;
die häufig abgefragte Verlaufsliste enthält nur einen Verfügbarkeitshinweis.
Die Details lädt die Companion-App beim Öffnen über den patientenberechtigten
Endpunkt `GET /apps/:patientId/medication-intakes/:key/diagnostics` nach.
Rohbilder werden dabei nicht in die Ergebniswarteschlange übernommen.
Gesprächsbeiträge aus unterbrochenen Rückfragen bleiben beim Fortsetzen erhalten.
Das Gespräch lässt sich als Text, die gesamte Auswertung als JSON herunterladen.
Bei älteren Läufen ohne Diagnosedaten zeigt die Ansicht einen ausdrücklichen Hinweis.
Die Becherentnahme kann auch ohne Geräterückmeldung simuliert und gespeichert
werden. Kameraaufnahme und Auswertung benötigen weiterhin das verbundene Gerät;
ein fehlender Vorlauf wird dadurch nicht nachträglich erzeugt. Auch die Rückfrage ohne Becherentnahme kann vor der Geräterückmeldung angefordert
werden. Nur die simulierte negative Auswertung benötigt die Startbestätigung
des Geräts. Tests verfallen nach
15 Minuten. Testdaten sind gesondert gekennzeichnet und erscheinen
nicht im regulären Einnahmeverlauf oder den bisherigen Erkennungs-/Chatlogs.
Die Simulation prüft nicht die Übertragung eines echten ANABOX-Entnahmesignals;
diese muss zusätzlich mit der Box geprüft werden.

## Prüfung

- Device: `node --import tsx --test src/components/MedicationIntake/intakeObservation.test.ts`
- Darstellung, Alarmzeitpunkt, Lautstärke und Ergebniswiederherstellung:
  `node --import tsx --test src/components/MedicationIntake/intakePresentation.test.ts`
- Companion (aus `companion/`): `yarn workspace @avatarmediki/companion-api exec vitest run tests/unit/intakeDeviceFlow.test.ts tests/unit/medicationIntakes.test.ts tests/unit/anabox.service.test.ts tests/unit/apps.schemas.test.ts`
- Zusätzlich Device-Typecheck, Lint und Build sowie Companion-Web-Build.
- Am echten Gerät: zukünftigen Memo-Termin abwarten, Becher entnehmen,
  Alarmende und gespeicherten Auswertungszeitraum prüfen; danach eine ausbleibende
  Entnahme bzw. negative Auswertung mit Sprachfeedback durchspielen. Kamera- und
  Netzunterbrechung sowie erneutes Laden nach dem Ergebnis prüfen.

## Laufzeitdiagnose

Neue Einnahmeberichte enthalten unter „Laufzeiten der Auswertung“ die Summe
und jeden einzelnen Aufruf für YOLO, Bildaufbereitung (Scoring, Evidenzauswahl
und Crops) und DeepAI. Die Messungen stehen auch im Live-Log unter „Laufzeit“
und werden als strukturierte Diagnose-Logs gespeichert. Fehlgeschlagene
Requests behalten ihre gemessene Dauer. Ältere Berichte bleiben lesbar.

Browserzeiten nutzen eine monotone Uhr und enthalten Übertragung sowie
Serverwartezeit. Serverzeiten sind darin enthalten, nicht zusätzlich zu addieren.
YOLO liefert je Bild Dekodierung sowie Ultralytics-Vorverarbeitung, Inferenz und
Nachverarbeitung; Express summiert diese pro Batch und meldet die Zahl der
Bilder mit Messdaten und Fehlern. Fehlende Messwerte bleiben unbekannt.
DeepAI meldet die Provider-Aufrufzeit einschließlich SDK-Retries; das ist keine
isolierte GPU-Inferenzzeit. Jeder Verifikationspass erhält einen eigenen Eintrag.
Die Gesamtauswertungsdauer des Hintergrundablaufs schließt die vorherige
Kameraaufnahme und die anschließende Speicherung des Berichts nicht ein.

### Optionale Skelettbilder im Einnahmebericht

In der Companion-App kann unter **Einnahmeerkennung** die Option
**Skelettbilder mit Langzeitbelichtung mitgenerieren** aktiviert werden. Sie ist
standardmäßig aus und gilt für danach beginnende reguläre Beobachtungen und
Kameratests. Die Einstellung wird beim Beginn einer Beobachtung festgehalten.

Parallel zur Auswertung erstellt ein separater Browser-Worker genau einen
JPG-Hintergrund (höchstens 500 Pixel breit) aus bis zu zehn vorhandenen Frames
der letzten fünf Sekunden, höchstens ein Frame pro 500-ms-Zeitfenster. Kurze
und lückenhafte Aufnahmen sind erlaubt. Es gibt keine zusätzliche Aufnahmezeit
und keine weiteren YOLO-Anfragen. Der Worker dekodiert nur diese Bilder
nacheinander, bildet ihren Mittelwert und gibt Bitmaps sofort frei. Bei einem
Workerfehler, nach fünf Sekunden oder ohne Worker-/OffscreenCanvas-Unterstützung
wird das letzte Kamerabild über einen kleinen Canvas als JPEG gespeichert.
Nur wenn auch dieses Bild fehlt oder unlesbar ist, bleibt die Vorschau unverfügbar.
Die tatsächliche Bildanzahl und Zeitspanne werden gespeichert; ein Einzelbild
wird im Bericht als Ersatz für die Langzeitbelichtung gekennzeichnet.
Ergebnis und Rückfrage warten nicht auf die optionale Bilderzeugung.

Der Upload enthält den Hintergrund einmal als JPEG-Daten-URL und pro Aufnahmeframe
skalierte YOLO-Keypoints als JSON. Er wird getrennt von Ergebnissen und Gesprächen
mit niedrigerer Priorität über die bestehende authentifizierte Outbox versendet.
Die API validiert JPEG-Format, tatsächliche Abmessungen, Payloadgröße und Zuordnung
zum gespeicherten, freigegebenen Lauf. Bilddaten werden in Historien-/Geräteabfragen
nicht mitgeladen. Der geschützte Endpunkt
`GET /apps/:patientId/medication-intakes/:key/previews` lädt sie erst beim Öffnen
des neuen Tabs **Skelettbilder**. Je Seite werden höchstens zwölf Ansichten
gezeichnet; Filter und Textmarkierungen zeigen die für DeepAI ausgewählten Bilder.
Die Begründung stammt aus dem Auswahlzweig, einschließlich zusätzlicher Pässe,
und wird zusammen mit Relevanz und Bildqualität gespeichert. DeepAI erhält
weiterhin die ursprünglichen Evidenzbilder, nicht diese Darstellung.
