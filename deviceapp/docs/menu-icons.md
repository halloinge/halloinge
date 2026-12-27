# Hauptmenü: Vertraut und farbig

In der Companion-App unter **Apps → Hauptmenü → Symbole auf dem Gerät**
„Vertraut und farbig“ auswählen und **Änderungen speichern** drücken.
„Standard“ stellt die bisherigen Symbole wieder her. Die Einstellung gilt für
das Gerät der ausgewählten Person und wird über den bestehenden
Einstellungskanal sowie den regelmäßigen Abruf übertragen.

`mainMenu.iconStyle` hat die Werte `standard` und `familiar`. Ohne Einstellung
bleibt der Standard aktiv. Alte Companion-Versionen, die ausschließlich
`mainMenu.items` speichern, ändern den gewählten Stil nicht. Reihenfolge,
Sichtbarkeit, Beschriftungen und Bedienung bleiben unabhängig vom Icon-Stil.

„Vertraut und farbig“ bietet jeweils ein eigenes Motiv für die 31 integrierten
Apps, drei bekannte Pakete und die Einstellungen im Wartungsmodus.
Die [Prompts für beide Stile](../../docs/app-icons.md)
zeigen die Motive und erklären den Export für den Website-Katalog.
Die Grafiken haben einen transparenten
Hintergrund, kräftige Konturen und eine helle Außenkante. Beschriftungen sind
weiterhin echter Text. Die Bilder sind für Screenreader dekorativ; der Name
kommt vom vorhandenen Menübutton. Kann ein Bild nicht geladen werden,
erscheint das bisherige Symbol.

Die per Bildgenerierung erstellten 512×512-PNGs liegen in der Device App
unter `public/menu-icons/familiar-v1/`. Vom Repository-Stamm aus kopiert
`node deviceapp/scripts/generate-familiar-menu-icons.mjs` den geprüften Satz
in den gleichen Ordner der Companion App. Dafür wird das bereits in der
Companion-API installierte `sharp` verwendet. Beide Apps laden die Icons lokal.

`mainMenuIcons.test.ts` prüft Vollständigkeit, Duplikate, Bildgröße, Alphakanal und die
Übereinstimmung beider Sätze. API- und Snapshot-Tests prüfen die Speicherung,
Übertragung, Standardwerte und Kompatibilität mit älteren Einstellungen.
