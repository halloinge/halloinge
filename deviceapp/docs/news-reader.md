# Originalartikel aus Nachrichten öffnen

In der Artikelansicht öffnet „Auf der Webseite weiterlesen“ die Originalseite.
Die Electron-Shell zeigt sie in einer isolierten WebContentsView innerhalb des
freien Inhaltsbereichs. Der Zurück-Knopf bleibt außerhalb der Webseite sichtbar:
Webseite → Meldung (mit Leseposition) → bisherige Nachrichtenübersicht.
Escape funktioniert auch bei Fokus in der Originalseite. Große Tasten scrollen
um 80 Prozent der sichtbaren Höhe. Die fremde Webseite selbst behält ihr Layout
und ihre Cookie-Dialoge; dies ist eine bewusste Ausnahme von der paginierten
Patientenoberfläche. Sie wird weder kopiert noch über einen Proxy umgeschrieben.

Anrufe, Medikamentenhinweise und andere bestehende nativeContentSuspended-Zustände
blenden den Gastinhalt aus. Schließen zerstört den Gast; er erhält weder den
Omat-Preload noch die App-Sitzung. Downloads, neue Fenster, Geräteberechtigungen
und Navigation außerhalb der erlaubten Nachrichtenhosts sind gesperrt.

Unterstützt werden zunächst die eingebauten Quellen Tagesschau, Deutschlandfunk,
Nachrichtenleicht, MDR und BR. Die Hostlisten in `electron/newsReader.cjs` und
`src/lib/newsArticleUrl.ts` müssen gemeinsam gepflegt werden. Eigene RSS-Quellen
benötigen vor der Freigabe ihrer Originalseiten eine explizite Erweiterung.

Ohne Electron wird ein neuer Browser-Tab geöffnet; die Meldung bleibt im
ursprünglichen Tab erhalten. Der Hinweis am Knopf erklärt die Rückkehr durch
Schließen des neuen Tabs. Alte Electron-Versionen ohne newsReader-Bridge zeigen
keinen Öffnen-Knopf: Für die eingebettete Ansicht müssen Web-App und Shell
aktualisiert werden. Android hat noch keine native Nachrichtenansicht.

Prüfung: `node --test electron/newsReader.test.cjs` sowie Typecheck, Lint und Build.
Browserprüfungen mit einer simulierten Shell decken Öffnen, Fehlermeldung,
Wiederholen und Rückkehr mit erhaltener Übersichtsseite ab. Sie ersetzen keinen
Test der Originalseiten auf der Raspberry-Pi-Hardware.
