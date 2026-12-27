# Optionale GPT-6-Astra-Analyse

Die bisherigen Standardmodelle bleiben erhalten. In der companion app unter
**Apps → KI-Modelle** lassen sich für die ausgewählte betreute Person die vier
Analysefunktionen getrennt konfigurieren. **Servervorgabe (Standard)** übernimmt
die unten beschriebenen Laufzeitvariablen. Eine explizite Modellauswahl hat Vorrang
und gilt ohne Neustart ab der nächsten Analyse. Speichern setzt dieselben Rechte
voraus wie die übrigen App-Einstellungen; andere Personen bleiben unverändert.

Die device app liest die Auswahl serverseitig über den authentifizierten
Geräteschlüssel. Fehler beim Abruf brechen die Analyse ab; sie schalten nicht
stillschweigend auf ein anderes Modell um. Ohne Gerätekopplung oder konfigurierte
companion API bleibt die bisherige lokale Servervorgabe erhalten.

Die Auswahl über die Serverumgebung wird nach einem Neustart wirksam. Kein API-Schlüssel
und keine Modellauswahl werden an die öffentliche Runtime-Konfiguration übergeben.

| Deployment | Variable | Standard | Option |
| --- | --- | --- | --- |
| device app | `OPENAI_ANALYSIS_MODEL` | `gpt-5.4` | `gpt-6-astra` |
| device app | `OPENAI_PACKAGE_MODEL` | `gpt-5.4` | `gpt-6-astra` |
| companion API | `OPENAI_ANALYSIS_MODEL` | `gpt-4o` | `gpt-6-astra` |
| companion API | `OPENAI_DOCUMENT_MODEL` | `gpt-4o` | `gpt-6-astra` |

Beispiel für die hosted device app:

```env
OPENAI_ANALYSIS_MODEL=gpt-6-astra
OPENAI_PACKAGE_MODEL=gpt-5.4
```

Damit verwendet nur die Video-/Einnahme-/Sturzanalyse Astra. Bei Dokploy werden
diese Werte durch Compose weitergereicht. Bei Fly oder einem direkten Container
werden sie als Laufzeitvariablen gesetzt. Der Balena-Kiosk lädt die hosted device
app und benötigt diese Variablen nicht. Für die companion API werden die Werte in
deren eigener Serverumgebung gesetzt. Andere Modellnamen werden abgelehnt.
Für den Rückwechsel die Variable entfernen oder wieder auf den Standard setzen.

Die vorhandenen Endpoints bleiben erhalten: Chat Completions für Video/OCR,
Responses für Packungserkennung. Astra nutzt `low` Reasoning, Standard-Verarbeitung,
keine Temperature-Einstellung und mindestens 4096 Ausgabetokens. Bestehende
Timeouts, fachliche Prompts und OCR-Schemas bleiben erhalten. Realtime, TTS,
Transkription und YOLO werden nicht umgestellt.

Budgetierte Analysen verwenden höhere vorläufige Reservierungen für Astra und
modellabhängige Standard-USD-Preise inklusive Cache-Schreibkosten. Reservierungen
in EUR bleiben Schätzungen. Historische Ereignisse werden nicht neu bewertet.
Die Packungserkennung hat wie bisher keine Organisationsbudget-Abrechnung.

Vor produktiver Aktivierung API-Zugriff, Erkennungsqualität, Kosten und Laufzeiten
mit repräsentativen Aufnahmen prüfen; besonders das 25-Sekunden-Limit der
Packungserkennung. Ein gültiger Modellname garantiert keine Kontofreischaltung.

Quellen (11.09.2026):
- https://developers.openai.com/api/docs/guides/latest-model
- https://developers.openai.com/api/docs/pricing
