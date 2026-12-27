# Balena-Bildschirmtastatur

Der Balena-Kiosk startet Onboard im selben privaten D-Bus-Sitzungsbus wie
Electron. AT-SPI und `--force-renderer-accessibility` erkennen bearbeitbare
Felder auch in eigenständigen WebContentsViews (Home Assistant, WhatsApp und
WLAN-Anmeldung). Die Eingabe erfolgt über X11 in das fokussierte Feld.

- Ein Textfeld antippen, dann auf der deutschen Bildschirmtastatur schreiben.
- Der Knopf **Tastatur** erscheint nur, wenn ein bearbeitbares Textfeld
  fokussiert ist und die Tastatur ausgeblendet wurde. Ohne Texteingabefokus,
  bei schreibgeschützten oder deaktivierten Feldern bleibt er verborgen.
  Das gilt auch für Eingabefelder in eingebetteten Anwendungen.
- Das Tastatursymbol unten rechts blendet die Tastatur aus. Solange das Textfeld
  fokussiert ist, bleibt der Knopf **Tastatur** zum erneuten Öffnen erreichbar.
  Die Seite macht oberhalb der Tastatur Platz.
- Das eigene Layout `keyboard/Omat.onboard` verwendet drei versetzte
  Buchstabenreihen plus Funktionsreihe, angelehnt an die angedockte iPad-Tastatur.
  Beide Shift-Tasten, Umlaute, Löschen und die kontextabhängige Eingabetaste
  sind direkt erreichbar. **.?123** links und rechts öffnet Sonderzeichen
  einschließlich @, €, ß; **ABC** führt zurück. Ctrl, Win, Alt und Alt Gr fehlen.
- Die dunkle Gestaltung liegt in `keyboard/Omat.theme` und `Omat.colors`.
  Bei 1280 × 800 Pixeln sind die vier Reihen zusammen 400 Pixel hoch.
  Einblenden, Ausblenden und Verschieben dauern höchstens 60 Millisekunden.
- Unterschiede zur iPad-Vorlage: Pfeiltasten statt Globus und Mikrofon;
  kein Diktieren, Sprachwechsel oder Ziffern-Flick auf den Buchstabentasten.
  Zahlen- und Sonderzeichenansichten bleiben eigenständige native Layouts.
- Ein angeschlossenes oder eingebautes Keyboard deaktiviert die Touch-Tastatur
  nicht. Textvorschläge und das Lernen eingegebener Wörter sind ausgeschaltet.

Die Konfiguration liegt in `onscreen-keyboard.py`; `systemKeyboard.cjs` verwaltet
Start, Wiederanlauf und Ende des Prozesses. `start-electron.sh` stellt den
Sitzungsbus bereit.
Da das Image ohne empfohlene Pakete gebaut wird, muss `gir1.2-atspi-2.0`
zusätzlich zu `at-spi2-core` ausdrücklich installiert sein. Ohne dieses Paket
startet Onboard zwar, kann Textfelder aber nicht automatisch erkennen.
Auf dem Host werden keine Pakete oder Einstellungen installiert. Desktop-
Installationen ohne `BALENA_KIOSK=1` sind nicht betroffen. Bestehende lokale
Web-Tastaturen werden ausschließlich im Web-Modus angezeigt.

## Auswahl

Unter **Einstellungen → System & Widgets → Bildschirmtastatur** stehen
Automatisch, Web-Tastatur und Systemtastatur zur Auswahl. Automatisch verwendet
im Browser die Web-Tastatur und auf Balena/Android die Systemtastatur.
Auf Balena liegt die Vorgabe dauerhaft in `/data/keyboard-preference.json`, im
normalen Browser im lokalen Speicher. Beim Wechsel auf Web wartet die App auf
das Ende des nativen Prozesses, bevor sie Web-Tasten rendert. Beim Wechsel auf
System werden zuerst die Web-Tasten entfernt. Eingaben mit Web-Tastatur haben
`inputmode="none"`, damit Android nicht zusätzlich seine Bildschirmtastatur öffnet.

Die gemeinsame Frontend-Regel gilt für YouTube-Suche, WLAN und Baseprompt sowie
als zusätzliche Absicherung im gemeinsamen Web-Tastatur-Baustein. Lokale
Balena-WLAN- und Anmeldedialoge fragen dieselbe native Vorgabe ab. Die manuelle
Web-Tastatur ist auf die vorhandenen App-Eingabemasken beschränkt; für fremde
Anwendungen wie Home Assistant und WhatsApp ist der System-Modus vorgesehen.

Die native Onboard-Tastatur ist eine bewusste Ausnahme vom React-Komponenten-
Design: Sie muss außerhalb der einzelnen Webseiten und ohne Fokusübernahme
arbeiten. Ihr Wiederherstellungsknopf ist beschriftet und 168 × 72 Pixel groß.
Die Standard-Tastatur nutzt für Löschen, Eingabe und Ausblenden Tastensymbole.
Der kleine Zeichen-Hook für den Knopf ist auf Debian Bookworms Onboard 1.4.1
abgestimmt und muss bei einem Debian-/Onboard-Upgrade erneut geprüft werden.

## Prüfung

In einem isolierten Debian-Bookworm-Container mit Xvfb und Electron prüfen:
normales Eingabefeld, Shadow-DOM-Feld, `contenteditable`, Passwort sowie eine
separate WebContentsView. Native Mausklicks auf die Bildschirmtasten müssen
den Feldinhalt ändern, ohne dessen Fokus zu verlieren. Außerdem Ausblenden,
manuelles Wiederöffnen, ein Textfeld am unteren Bildschirmrand und ein später
gestartetes Vollbildfenster prüfen. AT-SPI allein ersetzt keinen Touch-Test auf
der Zielhardware.

Nur das gewünschte Gerät auf einen Draft-Release pinnen. Bei Geräten mit
Home-Assistant-VM den vorhandenen Home-Assistant-Overlay mitbauen und dessen
Datenvolume beibehalten; keinen flottenweiten Release-Wechsel vornehmen.

## Tablet-Verhalten und freier Seitenbereich

`tablet_keyboard.py` ergänzt Onboard 1.4.1 um einen großen Zahlenblock und
feldabhängige Eingabetasten. Shift gilt einmalig; ein Doppeltipp stellt auf
Dauergroßschreibung um. Buchstaben haben Onboards native Sonderzeichen-Auswahl
beim längeren Drücken; Löschen verwendet die native Tastenwiederholung.
Die Leertaste länger halten und den Finger bewegen verschiebt den Cursor
horizontal oder vertikal, ohne ein Leerzeichen einzufügen. Sichtbare Pfeiltasten
bleiben als Alternative ohne Geste erhalten.
**123** öffnet die Zeichenebene, **ABC** führt zurück. Zahlen-/Telefonfelder
öffnen den Zahlenblock; `inputmode` und `enterkeyhint` werden berücksichtigt,
wenn die Webseite sie bereitstellt. **Weiter** verwendet die native Tab-Reihenfolge,
**Fertig** schließt die Tastatur, **Suchen/Senden/Los** verwenden die normale
Enter-Verarbeitung der Anwendung. Es wird kein Formular automatisch abgesendet.

Die Tastatur bleibt unten angedockt; ihre alte automatische Bewegung über
Textfelder ist deaktiviert. Ein Fokusverlust wird 350 ms verzögert verarbeitet,
damit der Wechsel zwischen Feldern die Tastatur nicht einklappt.

Die native Tastatur meldet Sichtbarkeit und Oberkante über ihre private
Standardausgabe an `systemKeyboard.cjs`. `keyboardViewport.cjs` verkleinert das
Balena-Kiosk-Fenster bis zu dieser Kante (mit Umrechnung physischer Pixel in
Electron-Koordinaten). Dadurch ändern sich `innerHeight`, `100vh`, feste
Fußleisten und Scrollcontainer tatsächlich. Die bestehenden ResizeObserver
passen WhatsApp und Home Assistant an; die WLAN-Anmeldung reagiert auf die
geänderten Inhaltsgrenzen. Native Ansichten werden zusätzlich sofort begrenzt.
Beim Ausblenden, Prozessende oder Wechsel zur Web-Tastatur wird die volle
Fensterhöhe wiederhergestellt.

Ein isolierter Session-Preload scrollt das aktive Feld nach der Größenänderung
mit `scrollIntoView` durch seine Scroll-Vorfahren in den sichtbaren Bereich,
auch in offenen Shadow-Roots. Er übermittelt ausschließlich Feldtyp, Eingabemodus,
Mehrzeiligkeit und Enter-Hinweis über feste Wertelisten; keine Feldinhalte,
Passwörter, URLs oder ausführbaren Befehle. Anwendungen ohne DOM-Metadaten
verwenden die native AT-SPI-Erkennung als Rückfall. Websites müssen ihre
Scrollbereiche weiterhin an die verfügbare Fensterhöhe anpassen; absichtlich
abgeschnittene, starre Fremdseiten-Layouts kann der Kiosk nicht allgemein reparieren.

Zusätzlich prüfen: letztes Feld und letzte Schaltfläche in verschachteltem
Scrollcontainer, feste Fußleiste, native WebContentsView, schneller Feldwechsel,
Zahlenfeld, E-Mail, Weiter/Fertig, Shift/Doppeltipp, Sonderzeichen-Langdruck,
Löschwiederholung und Wiederherstellung der Höhe nach Prozessende.
