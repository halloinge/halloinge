# Puck.js als Einnahmeauslöser

## Bedienung

1. In der Companion App den Patienten auswählen und **Bluetooth** öffnen.
2. Puck einschalten, andere Verbindungen (z. B. Espruino Web IDE) schließen,
   **Geräte suchen** und beim Puck **Verbinden** wählen.
3. Unter **Einstellungen** Bewegung/Taste, Empfindlichkeit einstellen. Die Signalpause liegt unter **Weitere Einstellungen**.
   **Blinken lassen** identifiziert das Zubehör; **60 Sekunden testen** zeigt
   Signale, ohne eine Einnahme auszulösen. Die Signalpause gilt auch im Test.
4. Unter **Einnahmeerkennung** als Auslöser **Puck.js** auswählen, genau diesen
   Puck zuordnen, tägliche Uhrzeiten und Zeitzone eintragen und speichern.
5. Den Puck fest am normalen Medikamentenspender befestigen und die
   Empfindlichkeit am tatsächlichen Einsatzort testen.

Eine Bewegung startet nur eine fällige, noch wartende Einnahmebeobachtung.
Sie bestätigt keine Medikamenteneinnahme. Die vorhandene Kameraauswertung
und gegebenenfalls Rückfrage entscheiden weiterhin über das Ergebnis.
Bei mehreren gleichzeitig offenen Zeiten wird die zuletzt fällige gewählt.
Ohne ANABOX sind nur tägliche Uhrzeiten hinterlegt, keine Dosierungsangaben.
Nicht existierende Uhrzeiten bei der Umstellung auf Sommerzeit werden
übersprungen; eine doppelte Herbst-Uhrzeit erzeugt eine einzige Beobachtung.

## Technik und Grenzen

- Die Companion App steuert den Bluetooth-Adapter des zugeordneten Geräts,
  nicht den Adapter des Handys. Audio und Puck teilen sich die Verwaltung.
- Linux/BlueZ über System-D-Bus, `python3-dbus` und `python3-gi` sind nötig.
  Das Balena-Image enthält diese Pakete; bei einer Linux-Desktop-Installation
  müssen sie vorhanden sein. macOS, Windows und reine Browser liefern einen
  erklärenden Status statt eines nicht funktionsfähigen Verbindungsbuttons.
- Native GATT-Verbindung über den Espruino Nordic UART Service, 20-Byte-Pakete,
  Notifications, Geräte-Handshake und begrenzte Verbindungszeiten. „Verbinden“
  speichert die Gerätezuordnung; es erfordert kein Betriebssystem-Pairing mit PIN.
- Ein kleines Espruino-Programm läuft nur im RAM. Kein `reset()`, `save()` oder
  Flash-Überschreiben. Nur eigene Listener/Timer werden entfernt. Ein vorhandenes
  eigenes Puck-Programm, das dieselben Sensoren nutzt, kann dennoch interferieren.
- Puck.js v2/v2.1 bieten Beschleunigung/Gyro. V1 kann weiterhin Taste,
  Batterie, Temperatur und Licht liefern. Der Handshake prüft den Sensorzugriff.
- Abtastung mit 12,5 Hz, zwei aufeinanderfolgende Bewegungssamples,
  Startschutz, einstellbare Pause (10–600 Sekunden). Dauernde Sensorabtastung
  verkürzt die Batterielaufzeit gegenüber dem Tastenbetrieb.
- Einstellungen liegen lokal in `bluetooth.json` im Electron-Benutzerverzeichnis.
  Bestätigte Verbindungen werden nach Neustart und Verbindungsverlust wieder
  aufgebaut (15 Sekunden Abstand). **Trennen** deaktiviert Wiederverbindung;
  **Gerät entfernen** entfernt außerdem gespeicherte Einstellungen.
- Ein Signal enthält Verbindungskennung und Sequenznummer. Fremde/duplizierte
  Notifications, Testsignale, falsche Patientenzuordnung, Signale außerhalb der
  Wartezeit und mehr als 15 Sekunden verspätete Signale starten keine Beobachtung.
  Es gibt bewusst keinen nachträglichen Versand von Offline-Bewegungen.
- Der bestehende autorisierte Companion-WebSocket transportiert ausschließlich
  erlaubte Aktionen, keine frei ausführbaren Programme. Native IPC prüft den
  Absender. Die API speichert Auslöser und Zeit atomar und unveränderlich;
  ein eindeutiger Index auf Patient und Signal-ID verhindert Wiederverwendung.
- Das bestehende Feld `cupRemovedAt` trägt aus Kompatibilitätsgründen den
  Auslösezeitpunkt. `triggerSource: puck` und `trigger` erhalten die tatsächliche
  Herkunft für Berichte, Exporte und den Gesprächskontext.

## Prüfung und spätere Inbetriebnahme

Native Tests: `cd deviceapp/electron && node --test nativeBluetooth.test.cjs`.
Protokolltests: `cd deviceapp && npx tsx --test src/components/CompanionBridge/protocol.test.ts`.
Companion-Tests aus `companion/` mit Yarn 1 (bei Bedarf `corepack yarn`):
`yarn workspace @avatarmediki/companion-api vitest run tests/unit/puckIntakeSchedule.test.ts tests/unit/medicationIntakes.test.ts tests/unit/intakeDeviceFlow.test.ts`.

Vor realem Einsatz sind auf dem Zielgerät Suche, Sensorreaktion, Neustart,
Reichweitenverlust, Wiederverbindung, Testmodus und genau eine reguläre
Beobachtung mit dem echten Puck zu prüfen. Für die Nutzung müssen
Companion-Web/API, Device-Web und die native
Gerätesoftware gemeinsam auf einen Stand mit dieser Schnittstelle gebracht werden.

Herstellerquellen: [Puck.js Hardware und Sensoren](https://www.espruino.com/Puck.js),
[Espruino Sensor-API](https://www.espruino.com/Reference#l_Puck_accelOn),
[BLE/UART-Anbindung](https://www.espruino.com/Interfacing#bluetooth-le),
[BlueZ GATT](https://bluez.readthedocs.io/en/latest/gatt-api/).

