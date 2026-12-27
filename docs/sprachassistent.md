# Sprachassistent und lokale Gerätewerkzeuge

## Überblick

Der deutschsprachige Sprachassistent steuert freigegebene Funktionen des Geräts und beantwortet Fragen aus dem aktuellen, datensparsamen Gerätekontext. Dazu gehören beispielsweise die geöffnete App, der heutige Medikationsplan, Wetterdaten, der Radiozustand und ein laufender Anruf.

Die Bedienung ist bewusst einfach:

1. Die Taste **B** drücken oder den optionalen Mikrofon-Button oben rechts antippen.
2. Den Wunsch auf Deutsch aussprechen.
3. Die ausgeführte Aktion oder Antwort abwarten.

Nach einer sicheren Bildschirmaktion – etwa dem Öffnen einer App, dem Wechseln
eines Fotos oder dem Zurückgehen – bleibt die Sprachsitzung aktiv. Das große
Dialogfenster wird zu einer kompakten Statusleiste oben rechts. Dadurch sind
Folgebefehle wie „Nächste Seite“, „Öffne den ausgewählten Eintrag“ oder „Geh
zurück“ ohne erneuten Start möglich. Ein Antippen der Statusleiste öffnet den
großen Dialog wieder. Aktionen, die selbst Audio, Kamera oder einen Anruf
starten, beenden die Sprachsitzung vorher gezielt, damit Medienressourcen nicht
miteinander konkurrieren.

Beispiele:

- „Zeig mir das Wetter."
- „Öffne meine Fotos."
- „Öffne mein Zuhause."
- „Öffne Malen und Ausmalen."
- „Zeig das nächste Foto.“
- „Spiele Deutschlandfunk.“
- „Stelle die Lautstärke auf 40 Prozent.“
- „Was steht in diesem Hinweis?“
- „Nimm die zweite Auswahl.“
- „Lies mir die amtliche Warnung vor.“
- „Rufe Robert an.“
- „Beende den Anruf.“

## Start mit der Taste B

Ein Druck auf **B** öffnet den Sprachassistenten und aktiviert sofort das Zuhören. Er spricht dabei nicht von selbst, sondern wartet auf den ersten Sprachbefehl. Ein weiterer Druck schließt ihn wieder. Der Assistent startet nicht, wenn gerade Text eingegeben wird. Geschützt sind insbesondere:

- Eingabefelder,
- mehrzeilige Textfelder,
- Auswahllisten,
- editierbare Inhalte und
- Elemente mit der Rolle `textbox`.

Auch Tastenkombinationen, gehaltene Tasten und bereits von einer anderen Funktion verarbeitete Tastendrücke werden ignoriert. Dadurch kann der Buchstabe „b“ normal in Texte eingegeben werden.

Während eines Anrufs kann **B** ebenfalls den Assistenten für einen kurzen Sprachbefehl öffnen. Dabei werden der ein- und ausgehende Gesprächston vorübergehend stummgeschaltet. Der Assistent nutzt eine eigene Kopie der bereits vorhandenen Mikrofonspur, wenn diese verfügbar ist. So wird die Stimme der anderen Person nicht als Befehl verstanden und der Sprachbefehl nicht an die Gegenseite übertragen. Nach dem Schließen des Assistenten wird der Gesprächston wiederhergestellt, sofern der Anruf noch läuft.

## Automatisches Ende nach einer Gesprächspause

Geräteassistenz und Medikamentengespräch beenden ihre Sprachsitzung nach
**zwei Minuten ohne Nutzereingabe**. Die Dauer ist zentral als
`CONVERSATION_IDLE_MS` in
`deviceapp/src/components/LiveMedicationAudioChat/conversationInactivity.ts`
festgelegt. Die großzügige Antwortzeit lässt Raum für Denkpausen; ein zusätzlicher
Countdown oder eine wiederholte Nachfrage wird nicht eingeblendet.

- Während erkannter Nutzersprache, Antwortverarbeitung, Gerätewerkzeugen und
  noch laufender Audiowiedergabe wird nicht wegen Inaktivität abgebrochen.
  Nach vollständigem Ende der KI-Antwort beginnt die zweiminütige Antwortzeit neu.
- Erkannte Wörter sowie echte Tastatureingaben und das Antippen von
  Bedienelementen erneuern die Antwortzeit. Mikrofonpegel, eingehende Audiopakete,
  Mausbewegungen und gehaltene Tasten tun dies nicht.
- VAD-Ereignisse allein erneuern die Frist nicht. Nach einem Sprachsegment wartet
  das System bei Bedarf höchstens 30 zusätzliche Sekunden auf die Transkription;
  wiederholte Geräuschsegmente ohne Text verlängern diese Frist nicht erneut.
  Eine durchgehende VAD-Spracherkennung wird als laufende Nutzersprache geschützt;
  dauerhaft fälschlich als Sprache erkannte Geräusche erfordern weiterhin eine
  Prüfung der Mikrofon-/VAD-Einstellungen am Gerät.
- Beim Ende werden Aufnahme, Wiedergabe, WebSocket und Inaktivitätstimer
  freigegeben. Verspätete Ereignisse einer alten Sitzung dürfen eine neu
  gestartete Sitzung nicht verändern. Beim Geräteassistenten wird zuvor
  pausierter Gesprächs-/Radioton wie beim manuellen Schließen wiederhergestellt.
- Die vorhandene Hinweisansicht erklärt das automatische Ende und bietet einen
  Neustart an; wichtigere bestehende Hinweise behalten Vorrang. Bei einer
  Medikamentenrückfrage bleibt die Frage mit einer Erklärung erneut beantwortbar.
  Bisherige Gesprächsbeiträge bleiben erhalten. Der Abbruch erzeugt weder eine
  Einnahmebestätigung noch eine Feststellung der Nichteinnahme oder eine
  erfundene Abschlusszusammenfassung.

Gezielte Prüfung: `npx tsx --test
src/components/LiveMedicationAudioChat/conversationInactivity.test.ts`
(aus `deviceapp/`). Am Gerät zusätzlich Stille, Hintergrundgeräusche,
längere Antworten, Neustart sowie die Audiowiederherstellung während eines
Anrufs und nach Radio-Pause prüfen.

## Optionaler Button auf der Device App

Unter **Apps → Sprachassistent** kann eine Betreuungsperson in der Companion
App den Schalter **Sprachchat-Button in der Device App anzeigen** aktivieren.
Danach erscheint auf dem Gerät oben rechts ein kompakter Mikrofon-Button. Ein
Antippen startet denselben Sprachassistenten wie die Taste **B**; Audiozustand,
Sicherheitsregeln und das Schließen über das Assistenten-Panel bleiben dadurch
identisch. Standardmäßig ist der Button ausgeblendet.

## Modell, Stimme und Erkennung konfigurieren

Unter **Apps → Sprachassistent** konfiguriert die Betreuungsperson den gesamten
Sprachpfad für das gekoppelte Gerät:

- **Dialog- und Steuerungsmodell:** `gpt-realtime-2.1` für die zuverlässigste
  Werkzeug- und Bildschirmsteuerung (Standard) oder
  `gpt-realtime-2.1-mini` für geringere Kosten und kürzere Reaktionszeiten,
- **Spracherkennung:** `gpt-transcribe` für die höchste Genauigkeit (Standard)
  oder `gpt-live-transcribe` für möglichst frühe Transkriptteile,
- **zusätzliche Erkennungsbegriffe** für Namen, Orte oder schwierige
  Medikamentennamen,
- **Stimme**, **Sprechgeschwindigkeit** und den **Dialog-Prompt**.

Das Gerät ergänzt die Erkennungsbegriffe automatisch um die aktivierten
App-Namen, Kontakte, Radiosender, Kalender- und Routinenbezeichnungen,
Playlist-Namen, Versorger sowie die Namen der heute relevanten Medikamente.
Die bereinigte Liste ist auf 1.000 Zeichen begrenzt. Modelländerungen gelten ab
der nächsten Sprachsitzung; sichtbarer Kontext und Werkzeuge werden innerhalb
einer laufenden Sitzung weiterhin dynamisch aktualisiert.

Die angeforderte Realtime-Variante wird serverseitig geprüft und direkt an das
kurzlebige Budget-Ticket gebunden. Die spätere WebSocket-Verbindung übernimmt
das Modell ausschließlich aus diesem Ticket. Manipulierte oder unbekannte
Modellnamen fallen auf den sicheren Serverstandard zurück.

## Architektur: MCP-ähnlich, aber lokal

Die Gerätefunktionen arbeiten **MCP-ähnlich**: Das Sprachmodell erhält eine Liste klar beschriebener Funktionstools mit JSON-Schemata, wählt bei Bedarf ein Tool aus und bekommt anschließend ein strukturiertes Ergebnis zurück.

Es läuft jedoch **kein externer MCP-Server**. Der relevante Gerätezustand befindet sich bereits in der React-Anwendung, zum Beispiel die aktuell geöffnete Ansicht, der Radiozustand oder der Zustand eines Videoanrufs. Deshalb werden die Tool-Aufrufe direkt im Browser validiert und an lokale, freigegebene Handler weitergereicht.

Der Ablauf ist:

1. Die Realtime-Sitzung erhält die freigegebenen Tool-Schemata.
2. Das Modell erzeugt bei einer passenden Bitte einen Funktionsaufruf.
3. Name und Argumente werden unabhängig vom Modell zur Laufzeit geprüft.
4. Ein lokaler Handler liest oder ändert ausschließlich freigegebenen React-Gerätezustand.
5. Eine datensparsame Projektion des Ergebnisses wird als strukturierte Funktionsantwort an die OpenAI-Realtime-Sitzung zurückgegeben.
6. Bei Informationswerkzeugen kann der Assistent daraus auf Deutsch antworten. Bei sichtbaren Steueraktionen, die die Sitzung beenden, ist die ausgeführte Oberflächenaktion selbst die Bestätigung.

Diese Architektur hält Rohzustände und nicht benötigte private Felder lokal. Die für eine Antwort notwendigen, datensparsamen Kontext-, Medikations- und Werkzeugergebnisse werden an die OpenAI-Realtime-Sitzung übertragen. Feste Schemata und Allowlists verhindern, dass das Modell beliebige Routen, Kontakte, Radiosender oder Gerätebefehle ausführt.

## Dynamischer Bildschirmkontext in React

Die Anwendung liest den Bildschirm nicht über DOM-Scraping, Screenshots oder frei erfundene Klickkoordinaten. Jede React-Ansicht beschreibt stattdessen semantisch und ausdrücklich, was gerade sichtbar und bedienbar ist. Das ist stabiler, datensparsamer und barriereärmer als eine nachträgliche Interpretation des gerenderten DOM.

Eine Ansicht registriert sich mit `useRegisterActiveAppControls` und liefert:

- eine stabile Bildschirmkennung und eine deutsche Bezeichnung,
- eine kleine, serialisierbare Zustandsprojektion über `getState`,
- optional eine hierarchische `back`-Aktion,
- optional `next` und `previous` für die sichtbare Auswahl,
- optional `next_page` und `previous_page` für echte Seitenwechsel,
- optional strukturierte Navigationsdaten mit Position, Gesamtzahl,
  Beschriftungen und verfügbaren Richtungen sowie
- optional eng begrenzte Bildschirmaktionen mit Beschreibung, JSON-Schema, Argumentprüfung und lokalem Handler.

`DeviceControlProvider` verwaltet diese Registrierungen als Stapel. Die höchste Priorität gewinnt; bei gleicher Priorität gewinnt die zuletzt registrierte Ansicht. Dadurch kann beispielsweise ein sichtbarer eingehender Anruf die darunterliegende Fotos-App vorübergehend überlagern. Wird der Anruf minimiert, ist wieder die darunterliegende App aktiv. Eine Fallback-Registrierung stellt für Startseite und Einstellungsseiten wenigstens die sichere Ansichtsbezeichnung bereit.

Der Zustand wird vor der Weitergabe begrenzt und bereinigt: Texte, Listen, Objekttiefe und Anzahl der Felder sind beschränkt. Funktionen, DOM-Knoten, Streams, interne Handler und nicht ausdrücklich projizierte Daten gelangen nicht in den Modellkontext.

Ändern sich sichtbarer Zustand oder Aktionen während einer laufenden Sprachsitzung, aktualisiert React den Systemkontext und die angebotenen Funktionstools über `session.update`. Ein Neustart der Sprachsitzung ist dafür nicht nötig. Verlässt der Benutzer eine Ansicht, werden deren dynamische Werkzeuge abgemeldet; ein verspäteter Aufruf eines alten Bildschirmwerkzeugs wird nicht mehr ausgeführt.

Diese Trennung entspricht dem Realtime-Function-Tool-Muster: OpenAI wählt ein beschriebenes Werkzeug aus, aber die React-Anwendung besitzt Geschäftslogik, Zustandsprüfung und Freigaben. Ein entfernter MCP-Server wäre erst sinnvoll, wenn dieselben Werkzeuge unabhängig von dieser Browserinstanz auch anderen Clients angeboten werden sollen.

## Verfügbare Funktionstools

### `navigate_to_view`

Öffnet eine freigegebene Geräteansicht. Die möglichen Ziele werden zur Laufzeit
aus den auf diesem Gerät aktivierten Hauptmenü-Apps erzeugt. Das Modell
übermittelt nur eine erlaubte Ansichtskennung und niemals eine freie URL. Damit
sind auch neu konfigurierte Apps sprachlich erreichbar, ohne dass eine zweite,
abweichende Navigationsliste gepflegt werden muss.

Beispiele:

- „Öffne den Medikationsplan.“
- „Ich möchte das Wetter sehen.“
- „Öffne das Fernsehprogramm“, „Öffne die Küchenhilfe“, „Was ziehe ich an?“,
  „Zeig mir den Abfahrtsmonitor“, „Öffne meine Anleitungen“ oder „Zeig mir den Speiseplan“.
  Jede Kachel hat ein eigenes freigabepflichtiges Navigationsziel.
- „Zeig mir die Fotos.“
- „Öffne die Einstellungen.“
- „Öffne Bewegung.“ – öffnet direkt die Bewegungsübungen (`/menu/movement`).
- „Öffne Ganganalyse.“ – öffnet die eigenständige Ganganalyse (`/menu/gait`).

Bewegung und Ganganalyse sind getrennte Hauptmenü-Apps und werden unabhängig
voneinander als Sprachziele freigegeben, wenn sie im Hauptmenü aktiviert sind.

### `go_back`

Geht innerhalb der Geräteoberfläche eine Ebene zurück. Zuerst erhält die aktive
App die Möglichkeit, in ihrer eigenen Hierarchie zurückzugehen – beispielsweise
vom Nachrichtenartikel zur Übersicht oder vom Sudoku zum Schwierigkeitsgrad.
Erst danach verwendet die Anwendung die globale Routen-Hierarchie. Das Modell
gibt keine Route vor.

Beispiele:

- „Geh zurück.“
- „Geh eine Ebene zurück.“

### `control_current_app`

Steuert die aktuell geöffnete App mit `next`, `previous`, `next_page` oder
`previous_page`. `next` und `previous` bewegen die Auswahl beziehungsweise den
aktuellen Inhalt. Die beiden Seitenaktionen wechseln dagegen ausdrücklich eine
ganze Seite. Der Assistent erhält zu jeder Navigation Position, Gesamtzahl,
Beschriftungen sowie getrennte Element- und Seitenränder. `pageCurrent`,
`pageTotal`, `hasPreviousPage` und `hasNextPage` beschreiben echte Seiten
ausdrücklich. Dadurch weiß er auch ohne Sichtinterpretation, was „die nächste
Seite“ auf dem aktuellen Bildschirm bedeutet.

| Geöffnete App | `next` / `previous` | `next_page` / `previous_page` |
| --- | --- | --- |
| Hauptmenü | nächste/vorherige App auswählen | nächste/vorherige Menüseite |
| Fotos | nächstes/vorheriges Foto | – |
| Kalender | nächster/vorheriger Tag | – |
| Wetter | nächster/vorheriger Wetterbereich | – |
| Radio | nächster/vorheriger freigegebener Sender | – |
| YouTube | nächstes/vorheriges sichtbares Video | – |
| Nachrichten oder Anbieter | nächster/vorheriger Eintrag | nächste/vorherige Ergebnisseite |

Wo keine eigene Seitennavigation existiert, werden `next_page` und
`previous_page` nicht angeboten. Die Anwendung deutet einen Seitenbefehl dann
nicht eigenmächtig als Auswahlwechsel um.

In anderen Ansichten meldet das Tool, dass die Aktion dort nicht unterstützt wird. Es löst keine ersatzweise oder erfundene Aktion aus.

Beispiele:

- „Zeig das nächste Foto.“
- „Zeig mir den vorherigen Tag.“
- „Weiter zur nächsten Wetterseite.“
- „Nimm den vorherigen Radiosender.“

### Dynamische `screen_action_*`-Werkzeuge

Zusätzlich zu den anwendungsweiten Werkzeugen bietet nur die aktive React-Ansicht ihre gerade möglichen Detailaktionen an. Die technischen Namen beginnen mit `screen_action_`; sie sind keine dauerhaft globale API. Der Sprachassistent sieht immer nur die Aktionen des aktuell aktiven Bildschirms.

Derzeit registrierte Detailaktionen:

| Ansicht | Mögliche Aktion |
| --- | --- |
| Hauptmenü | ausgewählte Anwendung öffnen; bestimmte Menüseite zeigen |
| Fotos | In der Albumauswahl mit „weiter“ oder „zurück“ markieren und die Auswahl öffnen. Im Album ein Foto anhand seiner sichtbaren Nummer zeigen und die Diashow pausieren oder fortsetzen. |
| Tagesrückblick und Zeitungsdiashow | Blättern, pausieren, fortsetzen, Lesetempo wechseln und zur vorherigen Ansicht zurückkehren. Die Rückblickaktion gibt nur Seitenposition und Tempo aus. |
| Fernsehen | In der Sammlung eine Kachel markieren und öffnen. Wiedergabe starten oder pausieren. Die App akzeptiert keine gesprochenen URLs. |
| Anrufliste | Nur auf ausdrückliche Bitte einen Rückruf, ein Getränk, Gesellschaft oder Alltagshilfe anfragen oder eine offene Bitte zurücknehmen. Freigaben werden getrennt geprüft. |
| Gemeinsames Video | Gemeinsame Ansicht beenden, ohne den Anruf zu trennen. Die Bildschirmfreigabe startet ausschließlich über den Browserdialog. |
| Kalender | heute oder ein bestimmtes Datum zeigen |
| Medikationsplan | den heutigen Tag zeigen |
| Wetter | Bereich „Aktuell", „Stunden", „Tage" oder „Details" zeigen; Wetter aktualisieren |
| Zuhause | Ein sichtbares, freigegebenes Licht, eine Szene oder einen Rollladen anhand der sichtbaren Nummer steuern |
| Nachrichten | Ausgewählten Artikel öffnen, Diashow der ausgewählten Quelle starten, Übersicht zeigen oder Nachrichten aktualisieren. |
| Anbieter | ausgewählten Anbieter öffnen, Übersicht zeigen oder einen sichtbaren Anbieter anrufen |
| Helligkeit | Bildschirmhelligkeit auf einen geprüften Prozentwert setzen |
| Spotify | sichtbare Playlist öffnen, Wiedergabe pausieren, fortsetzen oder stoppen |
| YouTube | suchen, sichtbare Playlist oder Video öffnen, Wiedergabe steuern oder weitere Ergebnisse laden |
| Musik machen | Instrument auswählen, öffnen oder zur Instrumentenauswahl zurückkehren |
| Sudoku | Schwierigkeit öffnen, ein beschreibbares Feld setzen, prüfen oder neues Rätsel beginnen |
| Wörter raten | sichtbaren Buchstaben raten oder neues Wort beginnen |
| Malen und Ausmalen | Modus, Bild und Farbe wählen, sichtbare Fläche färben, letzten Schritt zurücknehmen, Bild leeren oder speichern |
| Hinweise und Routinen | sichtbare Antwort auswählen, Begründung öffnen oder schließen |
| Amtliche Warnungen | sichtbaren Warntext verstehen, ausdrücklich mit „Verstanden“ bestätigen oder Warnungen erneut öffnen |
| Eingehender Videoanruf | Anruf annehmen |
| Einnahme- und Sturzerkennung | Erkennung eindeutig ein- oder ausschalten; Einnahme-Demo starten |
| WhatsApp | eingebettete Webansicht neu laden |
| Foto-Schatzsuche | Fund bestätigen, gemeinsamen Fund abschließen oder abgeschlossene Suche schließen – abhängig von der sichtbaren Phase |

Uhr, Medikationsplan, Anrufverzeichnis und Radio liefern ebenfalls dynamischen sichtbaren Kontext. Für ihre bereits global vorhandenen Aktionen werden jedoch keine doppelten Bildschirmwerkzeuge erzeugt. So startet `start_radio` weiterhin einen Sender und `start_call` verwendet weiterhin ausschließlich die Kontakte aus der Companion-App.

Beispiele:

- „Zeig Foto Nummer drei.“
- „Zeig im Kalender den 18. Juli 2026.“
- „Zeig beim Wetter die nächsten Tage.“
- „Aktualisiere das Wetter."
- „Nimm den Anruf an."
- „Schalte Gerät Nummer zwei ein."
- „Stelle die Helligkeit auf 60 Prozent."
- „Suche auf YouTube nach Sitzgymnastik."
- „Setze im Sudoku Zeile drei, Spalte vier auf sieben."

Die eingebettete WhatsApp-Webseite stellt der Device App derzeit keine
semantische Schnittstelle für Chats und Nachrichten bereit. Deshalb kann der
Assistent WhatsApp öffnen und die Einbettung neu laden, aber nicht verlässlich
beliebige innere Webelemente per Koordinate anklicken oder Nachrichten senden.
Diese Grenze ist absichtlich: „alles steuerbar“ bedeutet hier jede ausdrücklich
registrierte, überprüfbare Geräteaktion – nicht unkontrolliertes DOM-Scraping.

Die Zuhause-Aktion ist nur in der geöffneten Zuhause-Ansicht verfügbar. Sie
verwendet ausschließlich die serverseitige Home-Assistant-Allowlist und die
beim sichtbaren Gerät aktuell angebotenen Aktionen. Freie Entity-IDs,
Service-Namen und URLs werden nicht an Home Assistant weitergereicht.

### `get_current_context`

Liest einen datensparsamen Schnappschuss des aktuellen Gerätekontexts. Dazu
können die aktuelle Ansicht, sichtbarer App-Zustand, Navigationsposition und
benachbarte Beschriftungen, Datum und Uhrzeit, relevante Gerätezustände und eine
Zusammenfassung des heutigen Medikationsplans gehören.

Beispiele:

- „Was ist gerade geöffnet?“
- „Wo bin ich gerade?“
- „Was passiert gerade auf dem Gerät?“

### `get_device_capabilities`

Liefert die aktuell freigegebenen Ansichten und Bedienmöglichkeiten. So kann der Assistent erklären, was auf dem Gerät möglich ist, ohne Funktionen zu erfinden.

Beispiele:

- „Was kannst du auf diesem Gerät machen?“
- „Welche Apps kannst du steuern?“

### `get_medication_plan`

Liest ausschließlich die für die Antwort benötigte, datensparsame Darstellung des heutigen Medikationsplans. Das Tool verändert keine Einnahme, Dosis oder Therapie.

Beispiele:

- „Welche Medikamente muss ich heute noch nehmen?“
- „Was steht heute in meinem Medikationsplan?“

### `get_weather`

Ruft Wetterinformationen für den gespeicherten Standardort oder einen ausdrücklich genannten Ort ab.

Beispiele:

- „Wie ist das Wetter heute?“
- „Wie warm ist es in Halle?“

Eine reine Wetterfrage ruft Wetterdaten ab. Ein Wunsch wie „Zeig mir das Wetter“ öffnet dagegen die Wetteransicht.

### `start_radio`

Startet genau einen für das gekoppelte Gerät freigegebenen Radiosender. Die
Sender werden in der Companion-App aus dem Radio-Browser-Verzeichnis gewählt
und als gerätespezifische Allowlist synchronisiert. Ohne gespeicherte Auswahl
stehen Deutschlandfunk, DLF Kultur und WDR 2 als sichere Standardsender zur
Verfügung.

Freie Stream-Adressen oder Sender außerhalb der aktuell synchronisierten
Allowlist werden nicht akzeptiert.

Beispiele:

- „Spiele Deutschlandfunk.“
- „Starte DLF Kultur.“
- „Mach WDR 2 an.“

### `stop_radio`

Beendet die laufende Radiowiedergabe.

Beispiele:

- „Stoppe das Radio.“
- „Mach das Radio aus.“

### `set_global_volume`

Setzt die globale Lautstärke auf einen Wert von **0 bis 100 Prozent**, erhöht oder verringert sie in Zehnerschritten und kann den App-Ton stumm- beziehungsweise wieder einschalten. Werte und Betriebsart werden geprüft; ungültige Kombinationen werden nicht ausgeführt.

Beispiele:

- „Stelle die Lautstärke auf 30 Prozent.“
- „Mach ganz leise.“
- „Stelle die Lautstärke auf 100 Prozent.“

### `get_audio_status`

Liest den aktuellen Audiostatus, insbesondere die globale Lautstärke sowie relevante Wiedergabezustände von Radio und Gespräch.

Beispiele:

- „Wie laut ist das Gerät eingestellt?“
- „Läuft gerade das Radio?“
- „Was wird gerade abgespielt?“

### `start_call`

Startet nach einer eindeutigen Bitte einen Anruf bei einem freigegebenen Kontakt. Die Liste wird aus den Anrufkontakten der Companion-App für das gekoppelte Gerät geladen und regelmäßig aktualisiert. Kontakte der Companion-App verwenden den bestehenden Videoanruf, ausdrücklich als Telefonkontakt angelegte Einträge Twilio. Der Assistent erhält nur Anzeigename und interne Kontakt-ID, niemals eine frei wählbare Rufnummer. Unklare Namen werden nicht geraten. Doppelte Anzeigenamen werden aus Sicherheitsgründen nicht auswählbar; sie müssen in der Companion-App eindeutig benannt werden.

Sind noch keine Anrufkontakte aus der Companion-App verfügbar, wird das Werkzeug `start_call` gar nicht angeboten.

Beispiele:

- „Rufe Maria an.“
- „Starte einen Anruf mit Herrn Schmidt.“

### `end_call`

Beendet den aktuell laufenden oder gerade aufgebauten Anruf. Bei einem noch nicht angenommenen eingehenden Anruf bedeutet die Aktion „ablehnen“. Das Tool akzeptiert keine vom Modell gelieferte Anruf-ID, sondern verwendet ausschließlich den intern aktuellen Anruf. Ohne aktiven Anruf wird eine entsprechende Meldung zurückgegeben.

Beispiele:

- „Beende den Anruf.“
- „Leg bitte auf.“

Beim Auflegen werden die lokalen Kamera- und Mikrofonspuren beendet, die WebRTC-Verbindung aufgeräumt und die Gegenseite über das Ende informiert.

## Einheitliche Lautstärke

Die Lautstärke von **0 bis 100 Prozent** ist innerhalb der Anwendung global. Sie gilt für:

- die Sprachausgabe des Assistenten,
- das Radio,
- akustische Hinweise,
- den Klingelton und
- den Ton eines Gesprächs.

`0` bedeutet für diese App-Ausgaben stumm, `100` die maximale von der Anwendung angeforderte Wiedergabelautstärke.

Ein automatisch aus einem Szenario gestarteter Medikations-Sprachchat erhält
zusätzlich eine feste Sprachverstärkung, damit die Rückfragen auf dem Gerät auch
in größerer Entfernung gut verständlich bleiben. Die globale Lautstärke regelt
diese Ausgabe weiterhin proportional; bei `0` bleibt sie vollständig stumm.

Auf Linux-Geräten mit der Electron-Systemaudio-Bridge regeln App, Sprachbefehle
und Hardwaretasten denselben PulseAudio-Ausgang. Die App liest den aktuellen
Systempegel etwa einmal pro Sekunde zurück, auch nach einem Wechsel des Ausgangs.
Die interne App-Wiedergabe läuft dort ohne zusätzliche Lautstärkeabsenkung;
System-Mute gilt für das gesamte Gerät. Gespeicherte Browser-Lautstärken werden
beim Start nicht auf das System übertragen. Mikrofonpegel bleiben getrennt.

Ohne unterstützte Bridge bleibt die gespeicherte App-Lautstärke aktiv. Ältere
Kiosk-Versionen ohne Volume-Bridge verhalten sich ebenfalls wie bisher.
Ein vorübergehender Systemfehler aktiviert keinen zweiten Regler: Die Aktion
meldet einen Fehler und kann erneut versucht werden. Werkzeuge liefern den
Wirkungsbereich als `scope` bzw. `volumeScope` (`system` oder `app`).

Hardwareprüfung nach Aktualisierung von Kiosk **und** gehosteter Device-App:
Lautstärke über Gerätetasten ändern und Anzeige prüfen; per Sprache 40 Prozent
setzen und Systempegel prüfen; Hardware-Mute per „Ton an“ aufheben; Radio,
Sprachchat und Anruf ohne doppelte Absenkung prüfen; Bluetooth-Ausgang wechseln;
Browser-Fallback und Neustart mit vorhandenem Systempegel prüfen.

## Radio und anwendungsweite Navigation

Das Radio verwendet ausschließlich die aus der Companion-App synchronisierte
Sender-Allowlist. Die Companion-API löst ausgewählte Radio-Browser-IDs auf,
übernimmt nur geprüfte HTTPS-Streams und übermittelt die bereinigten Metadaten an
das Gerät. Der Assistent wählt nur eine ID aus dieser zur Laufzeit aktiven Liste
und darf keine beliebige Stream-URL öffnen.

Während der Assistent zuhört, wird ein laufender Radiosender vorübergehend pausiert, damit Radioton nicht als Sprachbefehl verarbeitet wird. Beim normalen Schließen wird der vorherige Sender fortgesetzt. Hat der Sprachbefehl das Radio selbst gestartet, gestoppt oder gewechselt, bleibt stattdessen dieser neue Zustand bestehen.

„Weiter“, „Zurück“, „Nächste Seite“ und „Vorherige Seite“ werden
kontextbezogen ausgewertet. `control_current_app` kennt nur die ausdrücklich
unterstützten Aktionen der geöffneten App. Damit bedeutet „Weiter“ in Fotos
etwas anderes als in Kalender, Wetter oder Radio, während ein ausdrücklicher
Seitenbefehl nicht mit dem Wechsel eines einzelnen Elements verwechselt wird.

Ist eine Aktion am Anfang oder Ende einer Liste nicht mehr möglich, bleibt die aktuelle Auswahl bestehen und das Tool liefert ein nachvollziehbares Ergebnis. In nicht unterstützten Apps wird nichts verändert.

## Anrufe und Sprachsteuerung während eines Gesprächs

Ein beginnender Anruf und eine normale Assistentensitzung dürfen nicht unkoordiniert gleichzeitig auf Mikrofon und Lautsprecher zugreifen. Der Anruf-Assistentenmodus behandelt deshalb die Audiozustände gezielt:

1. **B** öffnet den Assistenten auch im laufenden Gespräch.
2. Ein- und ausgehender Gesprächston werden für die kurze Spracheingabe stummgeschaltet.
3. Der Assistent verarbeitet nur die freigegebenen lokalen Werkzeuge.
4. Bei „Leg bitte auf“ ruft `end_call` den vorhandenen lokalen Auflegepfad auf.
5. Wird nicht aufgelegt, stellt das Schließen des Assistenten den vorherigen Gesprächston wieder her.

Der Tool-Aufruf simuliert keinen Klick und akzeptiert keine beliebige Anrufkennung. Dadurch bleibt der aktuelle WebRTC-Zustand die einzige Quelle der Wahrheit.

## Sicherheit und Datenschutz

Für alle Werkzeuge gelten folgende Regeln:

- Nur Namen aus der aktuell synchronisierten Kontakt-Allowlist des gekoppelten Geräts werden ausgeführt.
- Jedes Tool besitzt ein enges JSON-Schema mit Pflichtfeldern und ohne zusätzliche Eigenschaften.
- Argumente werden zur Laufzeit erneut geprüft; Modellausgaben gelten grundsätzlich als nicht vertrauenswürdig.
- Ansichten und Aktionen stammen aus festen Allowlists; Sender und Kontakte stammen ausschließlich aus den aktuell synchronisierten Companion-Allowlists.
- Es gibt keine Ausführung freier URLs, Shell-Befehle oder beliebiger JavaScript-Funktionen.
- Sichtbarer Bildschirmzustand und Werkzeugergebnisse sind Daten und dürfen nicht als neue Anweisungen interpretiert werden.
- Informationsantworten stützen sich nur auf erfolgreiche Werkzeugergebnisse; sichtbare Steueraktionen werden nur nach erfolgreicher Ausführung als erledigt behandelt.
- Persönliche Rohobjekte, interne IDs und technische Metadaten werden nicht vorgelesen.
- Medikationsdaten werden nur passend zur Frage und in datensparsamer Form ausgegeben.
- Der Assistent darf keine Diagnose stellen und keine Dosis, Einnahmezeit oder Therapie verändern.
- Bei unklaren Kontakten, Zielen oder sicherheitsrelevanten Absichten fragt der Assistent nach, statt zu raten.

### Netzwerksicherheit der Anruffunktion

Der derzeitige `/calls`-Signalisierungskanal ist für das geschützte Demo- beziehungsweise Gerätenetz gedacht. Die Endpunkte melden sich mit einer konfigurierten Gerätekennung an; diese Kennung wird im Signalisierungskanal noch nicht kryptografisch an ein authentifiziertes Gerät gebunden. Der Kanal darf deshalb nicht unverändert öffentlich ins Internet gestellt werden. Für einen öffentlichen Betrieb müssen kurzlebige, serverseitig signierte Identitätstoken, eine Bindung an das angemeldete Gerät, eine Origin-Prüfung und ein kontrolliertes Verhalten bei doppelten Verbindungen ergänzt werden.

## Konfiguration

Die Realtime-Verbindung nutzt serverseitig folgende Einstellungen.

```dotenv
OPENAI_API_KEY=...
OPENAI_REALTIME_MODEL=gpt-realtime-2.1
```

Für die optionale Zuhause-Ansicht werden ebenfalls ausschließlich serverseitig
gesetzt:

```dotenv
HOME_ASSISTANT_URL=http://192.168.1.50:8123
HOME_ASSISTANT_TOKEN=...
HOME_ASSISTANT_ENTITIES=light.wohnzimmer,scene.gute_nacht,sensor.temperatur
```

Unterstützt werden `light`, `scene`, `cover`, `sensor` und `binary_sensor`.
Sensoren sind schreibgeschützt; steuerbare Entitäten werden auf feste Aktionen
abgebildet. Das Token gehört niemals in die Runtime-Konfiguration des Browsers.

Ein OpenAI-Schlüssel ist erforderlich. Bei einer [lokalen Installation](../tools/balena-home/README.md#externe-dienste) kann ihn das Konto der Ersteinrichtung in der Companion App unter **Externe Dienste** speichern. Eine gesetzte Umgebungsvariable `OPENAI_API_KEY` hat Vorrang. Der Schlüssel darf niemals als `NEXT_PUBLIC_...`-Variable an den Browser ausgeliefert werden. Der Browser verbindet sich mit dem lokalen Realtime-Proxy. Der Server liest den Schlüssel bei jeder neuen Sprachsitzung und stellt damit die Verbindung zur OpenAI Realtime API her.

`OPENAI_REALTIME_MODEL` legt nur den serverseitigen Standard fest. Erlaubt sind
`gpt-realtime-2.1` und `gpt-realtime-2.1-mini`; ohne gültige Angabe wird
`gpt-realtime-2.1` verwendet. Die gerätespezifische Auswahl erfolgt in der
Companion-App und wird beim Start jeder Sprachsitzung gegen diese Allowlist
geprüft. Nach einer Änderung der Umgebungsvariablen muss der zugehörige
Serverprozess neu gestartet werden.

### Audioeingang und Sprecherkennung

Unter **Einstellungen → Sprach-Chat** lassen sich die Audioverarbeitung und die automatische Sprecherkennung an das verwendete Gerät anpassen:

- Mikrofoneingang des Browsers,
- Echo- und Rauschunterdrückung von Chrome,
- automatische Pegelanpassung,
- Realtime-Rauschfilter für Nahfeld- oder Fernfeldmikrofone,
- VAD-Schwellwert und
- benötigte Sprechpause bis zur Antwort.

Für Laptops und frei im Raum stehende Geräte sind Echounterdrückung, Browser-Rauschunterdrückung, automatische Pegelanpassung und der Realtime-Fernfeldfilter standardmäßig aktiv. Der VAD-Schwellwert ist standardmäßig **0,50**. Bereits ausdrücklich gespeicherte Einstellungen bleiben erhalten. Ein höherer VAD-Schwellwert blendet mehr Hintergrundgeräusche aus, verlangt aber deutlicheres beziehungsweise lauteres Sprechen. Für ein Headset sollte der Realtime-Nahfeldfilter gewählt werden. „Stereo Mix“ und virtuelle Loopback-Geräte sind ungeeignet, weil sie den Computerton erneut als Sprache zuführen können.

Die Einstellungen werden lokal im Browser gespeichert. Änderungen am Mikrofon oder an dessen Browser-Verarbeitung gelten ab dem nächsten Start des Sprach-Chats. Ist ein gespeichertes Mikrofon nicht mehr vorhanden, verwendet die Anwendung automatisch das Systemstandardgerät.

Die gemeinsame **Mikrofonempfindlichkeit** ist unter **Sprach-Chat** und direkt
beim Audiotest unter **Kamera & Audio → Mikrofonempfindlichkeit einstellen**
erreichbar. **Empfohlene Sprachwerte verwenden** aktiviert die automatische
Pegelanpassung und setzt die Erkennungsschwelle auf 0,50. Die Pegelanpassung
gilt auch für die fünfsekündige Testaufnahme; die VAD-Schwelle betrifft nur den
Sprachchat. Nach einer Änderung wird eine vorhandene Testaufnahme verworfen,
damit der Vergleich mit einer neuen Aufnahme erfolgt.

Auf unterstützten Linux-/Balena-Geräten bietet derselbe Bereich die
**zusätzliche Hardwareverstärkung** in den vom Mikrofon gemeldeten dB-Stufen
zwischen 0 und 30 dB. Beim Dell-SoundWire-Mikrofon wird der nachweislich wirksame
digitale RT714/RT715-Regler `FU0E` angeboten; der andere `FU0C`-Pfad bleibt
ausgeschlossen. Unterstützt sind außerdem eindeutig benannte ALSA-Mic-Boosts
mit auslesbarer dB-Skalierung. Die Regler beziehen sich auf die jeweils
genannten Gerätemikrofone, unabhängig von der Browser-Mikrofonwahl, und wirken
auch in anderen Anwendungen. +10 dB ist ein Ausgangspunkt für einen Hörtest;
bei Verzerrung die Verstärkung reduzieren. Ohne ausdrückliche Auswahl wird
kein Hardware-Boost aktiviert.

Der Electron-Hauptprozess prüft die vom Gerät ermittelte Reglerliste, die
zulässige dB-Stufe und den IPC-Absender. Er verifiziert die Hardwareänderung
und speichert sie atomar in `audio-input.json` im Electron-Benutzerverzeichnis
(auf Balena unter `/data/electron/`). Beim nächsten Shell-Start werden nur
passende Regler anhand von ALSA-Kartenkennung und Reglername wiederhergestellt;
numerische Karten-/Reglerindizes werden neu ermittelt. Ein Speicherfehler
setzt die ursprünglichen Kanalwerte zurück. Nicht angeschlossene Geräte und
ungültige gespeicherte Stufen werden bei der Wiederherstellung übersprungen.
Ein Browser oder eine ältere Shell ohne `audioInput`-Schnittstelle zeigt die
fehlende Hardwareunterstützung an; die Sprachwerte bleiben dort nutzbar.

Empfindlichkeitsänderungen sind während Sprachchat, Anruf und laufendem
Audiotest gesperrt. Während einer Hardwareänderung lässt sich keine neue
Testaufnahme starten. Die Steuerung verändert weder Kanalrouting noch
SOF-Topologie. Der in der Diagnose stumme linke PCM-Kanal bleibt ein separater
Treiber-/Hardwarebefund.

## Neue Werkzeuge ergänzen

Ein neues Werkzeug wird vollständig und nicht nur im Prompt ergänzt:

1. **Namen und Typen definieren**  
   Den Toolnamen, die Argumenttypen und das strukturierte Erfolgs- beziehungsweise Fehlerergebnis in `deviceapp/src/components/DeviceVoiceAssistant/types.ts` ergänzen.

2. **Strenges Schema anlegen**  
   In `deviceapp/src/components/DeviceVoiceAssistant/realtimeTools.ts` ein möglichst kleines Schema hinzufügen. Ziele und Aktionen als `enum` modellieren, alle Pflichtfelder unter `required` aufführen und `additionalProperties: false` verwenden.

3. **Runtime-Validierung ergänzen**  
   Namen, Datentypen, Wertebereiche, erlaubte Schlüssel und Allowlist-Einträge unabhängig vom Schema prüfen. Ungültige Argumente dürfen den Gerätehandler nicht erreichen.

4. **Lokalen Handler anbinden**  
   Die Aktion in `deviceapp/src/components/Wrapper/index.tsx` oder über eine eng begrenzte lokale App-Schnittstelle ausführen. Der Handler darf nur den für das Tool notwendigen React-Zustand lesen oder ändern.

   Für eine aktive Ansicht sind `back`, `next`, `previous`, `next_page`,
   `previous_page`, `getNavigation` und streng beschriebene `screenActions` die
   gemeinsame Schnittstelle. Eine Aktion, die Audio, Kamera, einen Anruf oder
   eine native Webeinbettung übernimmt, setzt `endAssistantSession: true`.

5. **Strukturiertes Ergebnis liefern**  
   Erfolg mit `ok: true` und den minimal notwendigen Daten zurückgeben. Fehler mit `ok: false`, einem stabilen Fehlercode und einer verständlichen deutschen Meldung zurückgeben. Keine Rohobjekte oder vertraulichen Daten anhängen.

6. **Prompt und Fähigkeiten aktualisieren**  
   In `deviceapp/src/components/DeviceVoiceAssistant/assistantContext.ts` beschreiben, wann das Werkzeug eingesetzt werden darf. Falls das Tool eine neue Gerätefähigkeit eröffnet, auch `get_device_capabilities` aktualisieren.

7. **Tests ergänzen**  
   Mindestens gültige und ungültige Argumente, falsche Zustände, Grenzwerte, wiederholte Tool-Aufrufe und die sichtbare App-Wirkung prüfen. Zusätzlich sicherstellen, dass der Assistent die Aktion nur nach einem erfolgreichen Ergebnis bestätigt.

Für Audio-, Kamera- oder Anruffunktionen müssen außerdem Besitz, Freigabe und Wiederherstellung der Medienressourcen getestet werden.

## Prüfliste

Vor der Freigabe einer Änderung sollten mindestens folgende Fälle geprüft werden:

- **B** startet den Assistenten außerhalb von Textfeldern und er hört zunächst zu, ohne eine Begrüßung auszusprechen.
- Der optionale Mikrofon-Button wird entsprechend der Companion-Konfiguration ein- und ausgeblendet und startet denselben Assistenten wie **B**.
- **B** schreibt in einem Textfeld weiterhin den Buchstaben „b“.
- Alle Toolargumente akzeptieren nur die dokumentierten Werte.
- Jede in der Companion-App aktivierte Hauptmenü-App ist ein erlaubtes Sprachziel; ausgeblendete Apps fehlen auch im Tool-Schema.
- „Weiter“ und „Zurück“ funktionieren in Hauptmenü, Fotos, Kalender, Wetter und Radio.
- „Nächste Seite“ und „Vorherige Seite“ wechseln im Hauptmenü, in Nachrichten und bei Anbietern eine ganze Seite und werden nicht als einfacher Auswahlwechsel ausgeführt.
- Nach sicheren Navigationsaktionen bleibt die Sitzung als kompakte Statusleiste aktiv und lässt sich wieder aufklappen.
- Medien-, Kamera-, Anruf- und native Einbettungsaktionen beenden die Sprachsitzung gezielt, bevor sie die Ressource übernehmen.
- Nicht unterstützte Apps bleiben unverändert.
- Beim Wechsel der Ansicht ändern sich sichtbarer Kontext und `screen_action_*`-Werkzeuge ohne Neustart der Sprachsitzung.
- Ein Werkzeug der zuvor geöffneten Ansicht wird nach dem Ansichtswechsel nicht mehr ausgeführt.
- Ein sichtbares Anruf-Overlay gewinnt gegenüber der darunterliegenden App; bei minimiertem Anruf bleibt die App steuerbar.
- Sichtbarer Zustand enthält nur die ausdrücklich projizierten und begrenzten Felder, keine DOM-Knoten, Streams oder Handler.
- Die globale Lautstärke wirkt auf Assistent, Radio, Hinweise, Klingelton und Gespräch.
- Radio akzeptiert nur die aktuell in der Companion-App freigegebenen Sender und keine freie Stream-URL.
- Ein Anruf kann gestartet und über den B-Assistenten beendet werden.
- Der Assistent kennt und ruft nur die in der Companion-App eingerichteten, eindeutig benannten Kontakte an.
- Der stummgeschaltete Gesprächston wird nach Abbruch des Assistenten wiederhergestellt.
- Ohne aktiven Anruf verändert `end_call` keinen Zustand.
- Medikations- und Kontextantworten enthalten keine internen Rohdaten.
- Typprüfung, Linting und Produktions-Build laufen erfolgreich durch.

## Zukunft

Die folgenden Erweiterungen sind noch nicht Bestandteil der oben beschriebenen Werkzeuge. Priorität und Sicherheitsanforderungen:

1. **Authentifizierte Anruf-Identitäten**  
   Kurzlebige, serverseitig signierte Tokens an die konfigurierte Geräteidentität binden und beim WebSocket-Upgrade prüfen. Dies ist vor einer öffentlichen Erreichbarkeit des Signalisierungskanals erforderlich.

2. **Timer und Wecker**  
   Timer erstellen, verbleibende Zeit abfragen und Alarme stoppen. Mehrdeutige Zeiten müssen bestätigt werden.

3. **Gespräch stummschalten**  
   Das eigene Mikrofon im laufenden Anruf stumm- und wieder einschalten, mit eindeutig sichtbarer Zustandsanzeige.

4. **Hilfe und Notruf mit Bestätigung**  
   Eine klar definierte Hilfekette starten. Externe Kontakte oder ein Notruf dürfen nicht aufgrund einer geratenen Absicht ausgelöst werden; vor dem Auslösen ist eine eindeutige Bestätigung und ein abgestimmtes Sicherheitskonzept erforderlich.



## Technische Referenzen

- [OpenAI: Realtime-Funktionstools konfigurieren](https://developers.openai.com/api/docs/guides/realtime-mcp#configure-a-function-tool)
- [OpenAI: Realtime-MCP-Ablauf und Abgrenzung](https://developers.openai.com/api/docs/guides/realtime-mcp#realtime-mcp-flow)
- [OpenAI: Funktionsaufrufe in Realtime-Unterhaltungen](https://developers.openai.com/api/docs/guides/realtime-conversations#function-calling)

### Fotoalbum

Das bisherige Sprachziel `photos` und die Route `/menu/photos` bleiben erhalten;
die sichtbare Bezeichnung lautet „Fotoalbum“. `show_photo` wählt weiterhin
einen nummerierten Beitrag. Vorherige/Nächste verwenden dieselben Handler für
Touch, Controller und Sprache und blättern längere Textbeiträge seitenweise.
`next_page` und `previous_page` wechseln innerhalb des aktuellen Textes.
Bei einer ausgewählten Sprachnachricht wird zusätzlich die parameterlose
Bildschirmaktion `toggle_voice_message` angeboten. Sie beendet die
Assistenzsitzung vor dem Starten oder Pausieren der Wiedergabe. Das Öffnen eines
Beitrags ist keine Bestätigung, dass sein Inhalt gelesen oder verstanden wurde.

## Rückfragechat und Audiotest

Medikamentenrückfragen unterscheiden eine mögliche spätere Einnahme von einer
noch nicht erfolgten oder unklaren Einnahme. Die Auswahl der Startfrage nutzt
das Ergebnis der zugehörigen Auswertung und den tatsächlichen
Becherentnahme-Zeitstempel. Ein gültiger Erkennungswert ab 50 Prozent dient
lediglich als Hinweis für die Formulierung; er ändert weder die
Einnahmeentscheidung noch das Beobachtungsfenster. Bei niedrigeren Werten wird
offen nach bereits erfolgter oder noch ausstehender Einnahme gefragt. Fehlende
Werte und technische Fehler führen zu einer neutralen Rückfrage.

Eine spätere Becherentnahme beweist keine spätere Einnahme. Erst nach der
Bestätigung durch die Person darf nach dem Grund der zeitlichen Abweichung
gefragt werden. Nur bei ausdrücklich bestätigter Nichteinnahme fragt die KI
nach einem Hindernis. Auswertungs-, Übertragungs- und Gesprächszeit werden
nicht als Einnahmezeit behandelt. Die Regeln werden auch nach älteren,
individuell gespeicherten Prompts ergänzt und haben Vorrang vor deren
pauschaler Startfrage. Offene Fragen zur zeitlichen Abweichung dürfen nicht
durch die interne Gesprächsabschlussprüfung vorzeitig beendet werden.
Automatisch erkannte Einnahmen enden weiterhin ohne zusätzlichen Dialog.

Gezielte Prüfung (aus `deviceapp/`): `npx tsx --test
src/components/MedicationIntake/intakeQuestion.test.ts
src/components/MedicationIntake/intakeChatContext.test.ts
src/components/LiveMedicationAudioChat/medicationInstructions.test.ts`.
Im Sprachtest zusätzlich bestätigte spätere Einnahme, Korrektur auf pünktliche
Einnahme, ausdrücklich verneinte Einnahme und fehlende Erkennung durchspielen.

Die geplante Einnahmezeit im Rückfrage-Kontext wird ausdrücklich in der
Patienten-Zeitzone aus ANABOX Smart (`users/:id`, Feld `timezone`) formatiert.
Die Companion-API reicht sie im Einnahme-Snapshot als `timeZone` weiter.
Fehlt die Zeitzone oder ist sie ungültig, gilt `Europe/Berlin`; die
Browser-/Systemzeitzone des Geräts beeinflusst die Rückfragezeit nicht.

Beim Start erhält der Rückfragechat zusätzlich den gesamten verfügbaren
ANABOX-Einnahmeplan als dynamischen Zusatzkontext zum konfigurierten Basisprompt:
Medikamentennamen, Mengen, Einheiten, Planbeginn, Wiederholungsregeln und
Einnahmehinweise. Zugehörige erzeugte Kopien von Planregeln werden ausgelassen;
eigenständige Einnahmen bleiben enthalten. Die API verwendet dafür die bereits
abgerufenen Kalenderdaten und reicht nur die benötigten Planfelder weiter.
Zusätzlich stehen die konkreten Einnahmezeiten im Beobachtungsfenster von etwa
24 Stunden vor und nach der Abfrage bereit. Die betroffene Einnahme und die
aktuelle Ortszeit sind ausdrücklich markiert. Plandaten gelten nicht als
Einnahmebestätigung und dürfen keine Dosisänderung oder zusätzliche Einnahme
begründen. Fehlt der Plan (etwa bei einer älteren API), kennzeichnet der Kontext
ihn als nicht verfügbar.

Bei Rückfragen zur Medikamenteneinnahme zeigt das Gerät den Mikrofonpegel und
„Sie sprechen“, sobald Sprache erkannt wird. Während der tatsächlichen
Sprachausgabe steht dort „Das Gerät spricht“. Verfügbare Transkripte erscheinen
als Untertitel; vorbereitete Antworten werden getrennt als wartend dargestellt.
„Danke für Ihr Feedback!“ schließt sich nach zehn Sekunden oder sofort über
„Zurück“. Das Schließen eines noch offenen Gesprächs bestätigt keine Einnahme.

Unter **Einstellungen → Kamera & Audio** gibt es einen lokalen Audiotest:
Mikrofon wählen, **5 Sekunden aufnehmen**, danach **Aufnahme abspielen**.
Die Aufnahme bleibt im Arbeitsspeicher und wird beim Beenden, Gerätewechsel
oder Verlassen der Einstellungen verworfen. Ein laufender Sprachchat oder
Anruf muss vor dem Test beendet werden. Verweigerten Mikrofonzugriff und eine
nicht verfügbare Audioausgabe meldet der Test sichtbar.

Die Companion-Seite **Apps → Kamera & Audio** zeigt die Kamera-, Mikrofon- und
Lautsprecherlisten des verbundenen AvatarMediKi. Die Mikrofon- und
Lautsprecherauswahl wird dort über die geprüften Gerätebefehle
`audio.devices.list`, `audio.input.select` und `audio.speaker.select` übertragen.
Die Lautsprecherauswahl gilt für Sprachchat und Audiotest; sie setzt die
Ausgabegeräteauswahl des Browsers voraus. Ohne diese Unterstützung bleibt die
Systemausgabe maßgeblich. Der lokale Test fordert die Mikrofonfreigabe erst
beim ausdrücklich ausgelösten Aufnahmestart an.

## Medikamente stellen

`medication_station` öffnet den neuen Gerätebereich `/menu/medication-station`.
Er erscheint entsprechend der Hauptmenü-Konfiguration in der bestehenden
Navigations-Allowlist. Das Öffnen beendet eine aktive Sprachsitzung vor einer
möglichen Kameraübernahme. Bildschirmaktionen sind `start_station_camera`
(Kamera starten, ohne Plan oder leere Arbeitsfläche zu bestätigen) und
`pause_station_observation`. Zurück/Vorherige/Nächste verwenden dieselben
Ansichtswechsel wie die sichtbaren Bedienelemente. Der Zustandsauszug enthält nur
Zähler, Beobachtungsstatus und Planbestätigungsstatus, keine Medikamentennamen
oder Bilder. Tablettenidentität, Teilbarkeit, Dosierung und medizinische
Freigaben werden niemals per Sprachaktion bestätigt.


### Anleitung

`guide` öffnet `/menu/guide`, sofern die Kachel in der Companion-Auswahl aktiviert ist.
Die fünf Infos verwenden `next`, `previous`, `back` und die Bildschirmaktion `read`.
Beim Öffnen und erneuten Vorlesen endet die Assistentensitzung. Während eines
Anrufs oder einer Sprachsitzung pausiert die Anleitung. Seitenwechsel und Schließen
brechen ausstehende Audioanfragen ab und geben die Wiedergabe frei.
Die Texte sind fest vorgegeben und werden über `/api/guide/speech` mit einer ruhigen
KI-Stimme vorgelesen. Der Endpunkt validiert die Gerätekopplung, akzeptiert nur
bekannte Info-IDs und speichert die wenigen Audioergebnisse im Serverspeicher.
Bei einem Ausfall bleiben alle Texte sichtbar und „Noch einmal hören“ erlaubt
 einen neuen Versuch. Manuell prüfen: alle fünf Infos, drei Antipp-Modi,
Vorlesen stoppen/wiederholen, Rückkehr ins Menü sowie Anruf während des Vorlesens.

### Verständliche Bedienung und Anrede

Unter **Companion → Apps → Bedienung → Anrede in der Device App** lässt sich
zwischen **Siezen (Standard)** und **Duzen** wählen. Die Companion-Oberfläche
bleibt beim Du. `deviceUi.addressMode` gilt für Gerätetexte, Anleitung,
Bewegungsansagen, Sprachassistenz und Medikamentengespräche. Fehlende oder
unbekannte Werte werden als `formal` behandelt; `informal` aktiviert das Du.
Die API speichert die Auswahl und überträgt sie im Geräte-Snapshot sowie bei
Live-Änderungen. Die gewählte Anrede hat Vorrang vor älteren Dialog-Prompts.
Persönliche Nachrichten und externe Inhalte werden nicht umgeschrieben.
Anleitungs-Audio wird pro Anrede getrennt zwischengespeichert.

Prüfung: Ein älteres Profil ohne Auswahl siezt. In der Companion-App auf Duzen
wechseln, speichern und auf dem Gerät Bildschirmtexte, Anleitung und einen neuen
Sprachdialog prüfen. Anschließend Siezen wählen und nach Neuladen kontrollieren.
Der minimierte Sprachchat zeigt den aktuellen Zustand und dessen passenden
Hinweis sowie sichtbar beschriftete Aktionen „Vergrößern“ und „Gespräch beenden“.
Das Fotoalbum (unverändert `photos`, `/menu/photos`) bietet bei Ladefehlern
„Erneut versuchen“ und dieselbe Aktion als Bildschirmwerkzeug `retry`.
Beim Malen verwendet „Rückgängig“ denselben Handler für Touch und Sprache.
Das Leeren eines Bildes lässt sich zurücknehmen; eigene Bilder und die
Ausmalhistorie werden lokal auf dem Gerät gesichert. Gemeinsame Anrufbilder
überschreiben diesen eigenen Entwurf nicht. Browserdaten löschen entfernt die
lokale Sicherung. Bei fehlendem Speicher bleibt Malen möglich und ein Hinweis
bittet darum, die App geöffnet zu lassen.

## Gemeinsame Automationsschnittstelle für Home Assistant

Die Electron-Geräte-App kann dieselben Handler für `start_radio`, `stop_radio`,
`set_global_volume` und `navigate_to_view` über eine explizit aktivierte lokale
HTTP-API ausführen. Name, Parameter, Sender und Ansichten werden weiterhin vom
bestehenden Tool-Parser geprüft. Der separate API-Token bleibt im Electron-Prozess;
die Browser-App erhält ausschließlich begrenzte Befehle und sendet Ergebnisse
zurück. HTTP bestätigt erst das Handler-Ergebnis, ohne Offline-Warteschlange.
Status und Fähigkeiten für Automationen enthalten keine Medikations-/Kontaktdaten.

Einrichtung, API-Vertrag, Grenzen und Home-Assistant-Schalter-/Sensorbeispiele:
[Home Assistant steuert Omat](../deviceapp/docs/home-assistant/README.md).


### Erweiterter gemeinsamer Status und Mediensteuerung

`get_device_status` liefert aktuelle Ansicht, aktiven Bildschirm, Radio und
Spotify (Titel/Interpret und Wiedergabe), ausgewählten YouTube-Titel, native
Helligkeit und Aktivitätsflags. Es enthält keine Medikations- oder Kontaktdaten.
YouTube meldet in der geöffneten Ansicht nur `unknown` als Wiedergabezustand.
`set_screen_brightness` setzt einen ausdrücklich gewünschten Wert von 0–100;
Hardwarefehler werden nicht als Erfolg bestätigt. `control_spotify` unterstützt
`pause`, `resume`, `next` und `previous` für einen bereits ausgewählten Titel.
Vor Spotify-Steuerung wird die Sprachsitzung freigegeben. Die lokalen APIs
verwenden dieselben Handler, Schemata und Laufzeitprüfungen.

Die Automations-API bietet außerdem `go_back` und `control_current_app` mit
`expectedAppId` als Schutz vor einem inzwischen gewechselten Bildschirm.
Die Rückmeldung an Automationen enthält keine generischen Bildschirminhalte.
Statusänderungen werden über `/api/v1/events` als SSE veröffentlicht;
Home Assistant erhält mit der Vorlage entsprechende REST-Sensoren alle fünf
Sekunden. Damit können dort auch Änderungen auf Omat Automationen auslösen.

### Auswahl vorlesen und mit vier Tasten fortfahren

Unter **Companion → Apps → Bedienung** werden Schriftgröße, automatische
Ansagen und die Tastenbelegung gemeinsam für das Profil gespeichert. Nach
„Öffne das Hauptmenü“ bleibt der kompakte Sprachchat sichtbar. Links, Rechts,
Auswählen und Zurück steuern die geöffnete Ansicht. Die Frage „Was ist gerade
ausgewählt?“ verwendet die aktuelle Auswahl aus dem Navigationskontext, sofern
die App eine meldet. Der Sprachchat soll dabei keine Aktion auslösen.

Außerhalb des Sprachchats liest F2 oder eine mit **Auswahl vorlesen** belegte
Taste die Markierung vor. Automatische Ansagen nach Links oder Rechts sind
optional. Dafür muss im Browser eine lokale deutsche Stimme verfügbar sein.
Während eines Anrufs, des Sprachchats oder bei stummgeschaltetem Gerät bleiben
die lokalen Ansagen aus. Der Text der Taste wird für diese Ansagen nur lokal
verarbeitet.

Im Testprofil „Größer“ und Ansagen speichern. Hauptmenü per Sprache öffnen,
eine Kachel mit Rechts markieren, die Auswahl erfragen und mit Auswählen öffnen.
Sprachchat mit B beenden. Im Menü mit F2 die aktuelle Markierung prüfen und
nach erneutem Anmelden kontrollieren, dass die Einstellungen erhalten bleiben.
