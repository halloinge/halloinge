# Hallo Inge TV am Raspberry Pi einrichten

Für die Einrichtung brauchst du einen Raspberry Pi mit der aktuellen Balena-Geräte-App,
eine Kamera mit Mikrofon, ein HDMI-Kabel und einen Fernseher mit HDMI-CEC.
Der Pi braucht eine eigene Stromversorgung, damit er im Standby des Fernsehers
Anrufe empfangen kann.

1. Verbinde den Pi direkt mit einem HDMI-Eingang. Schließe Kamera und Mikrofon
   an und wähle den Pi mit der Fernbedienung als Quelle aus.
2. Schalte am Fernseher HDMI-CEC und die Steuerung verbundener Geräte ein.
   Für das Aufwecken muss der Fernseher CEC auch im Standby unterstützen.
3. Verbinde die Geräte-App mit dem Familienkonto. Prüfe Bild und Ton zuerst
   mit einem Übungsanruf. Übungsanrufe wechseln den Eingang nie.
4. Öffne in Balena das Terminal des Dienstes `next-pwa`. Prüfe mit
   `ls /dev/cec*` die verfügbaren Anschlüsse und mit `cec-ctl -d0` die Zeile
   `Physical Address`. Steht dort `f.f.f.f`, prüfe das Kabel und gegebenenfalls
   den zweiten Anschluss mit `cec-ctl -d1`. Die Adapternummer bezeichnet den
   Anschluss des Pi. Den HDMI-Eingang des Fernsehers erkennt die App automatisch.
   Details stehen in der [Anleitung zu cec-ctl](https://manpages.debian.org/bookworm/v4l-utils/cec-ctl.1.en.html).
5. Setze in Balena für dieses Gerät und den Dienst `next-pwa` die Variablen
   `KIOSK_TV_ADAPTER` auf die ermittelte Ziffer (normalerweise `0`) und
   `KIOSK_TV_MODE` zunächst auf `switch`. Warte den Neustart des Dienstes ab.

| KIOSK_TV_MODE | Verhalten bei einem echten Videoanruf |
| --- | --- |
| `off` | Voreinstellung. Der Pi sendet keine CEC-Befehle. |
| `switch` | Der Pi schaltet nur bei bereits eingeschaltetem Fernseher um. |
| `wake` | Der Pi darf den Fernseher zusätzlich aus dem Standby wecken und anschließend wieder in den Standby versetzen. |

Die Einstellungen gelten lokal für den Linux-Kiosk. Der Browser übermittelt nur,
ob gerade ein Videoanruf klingelt, aufgebaut wird oder läuft.

## Umschalten ohne Anruf testen

Bei aktiviertem TV-Modus öffnest du **System & Widgets** auf dem Gerät.
Wähle **Umschalten testen** und wechsle innerhalb von 15 Sekunden auf
eine andere Quelle. Hallo Inge soll für weitere 15 Sekunden erscheinen.
Prüfe anschließend am Fernseher die Rückkehr zur vorherigen Quelle.
Ein echter Anruf hat Vorrang. Beim Verlassen der Einstellungen endet der Test.

Für eine zusätzliche Prüfung der Fernbedienung hilft der Terminaltest.
Wähle ein laufendes Fernsehprogramm oder einen anderen HDMI-Eingang. Starte im
Terminal von `next-pwa` außerhalb eines Gesprächs den folgenden Test.
Er steuert den echten Fernseher und beendet sich nach 15 Sekunden.

```sh
node /app/nativeTv.cjs --test
```

Auf dem Fernseher sollte Hallo Inge erscheinen. Drücke **OK**, **Links**,
**Rechts** und **Zurück**. Die erkannten Tasten erscheinen im Terminal.
Prüfe, ob anschließend wieder das vorherige Programm läuft. Bei Bedarf
wiederhole den Test mit `wake` und dem Fernseher im Standby.

## Gemeinsam einen Videoanruf prüfen

- Lass dich von einem bekannten Kontakt anrufen. Foto und Name erscheinen groß.
  **Annehmen** ist vorausgewählt. Drücke einmal **OK** oder den gekoppelten
  Drehregler. Mit den Pfeiltasten oder durch Drehen kannst du **Ablehnen** wählen.
- Mit einem eingerichteten [NFC-Leser](nfc-karten.md) kannst du beim Klingeln
  die Karte der anrufenden Person auflegen. Eine andere Karte darf den Anruf
  nicht annehmen. Nimm die passende Karte zum Auflegen wieder herunter.
- Prüfe nach dem Auflegen, Ablehnen und einem verpassten Anruf die vorherige
  Quelle. Prüfe auch das manuelle Wechseln während eines Gesprächs. Meldet
  ein anderes Gerät den Wechsel über CEC, respektiert die App diese Auswahl.
- Bei unbekanntem Stromzustand bleibt der Fernseher unverändert. Manche Geräte
  melden die vorherige Quelle nicht, besonders bei eingebauten TV-Apps und
  Tunern. Dann sendet der Pi „Inactive Source“. Ob der Fernseher das Programm
  wiederherstellt, hängt vom Modell ab. Wähle bei Bedarf die Quelle per
  Fernbedienung und stelle `KIOSK_TV_MODE` auf `off` zurück.

Für Entwicklung und Tests ohne angeschlossene Geräte läuft in `deviceapp/`
`node --test electron/nativeTv.test.cjs electron/preload.test.cjs` mit simulierten
Antworten. Die CEC-Befehle entsprechen der [Linux-CEC-Schnittstelle](https://docs.kernel.org/userspace-api/media/cec/cec-api.html).
