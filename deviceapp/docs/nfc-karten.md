# Hallo Inge Cards einrichten und testen

Die Linux-Geräte-App unterstützt einen USB-Leser vom Typ ACS ACR122U über PC/SC.
Im Balena-Image sind `pcscd`, `libccid` und `python3-pyscard` vorgesehen.
Bei einer eigenen Linux-Installation müssen diese Pakete installiert und der
PC/SC-Dienst gestartet sein. Im Browser allein läuft der Leser nicht.

1. Zum Ausprobieren eine handelsübliche NFC-Karte und einen NFC-Aufkleber
   mit fester UID verwenden. Pro Test nur einen Tag auf den Leser legen.
   Eine UID ist ein kopierbares Kürzel und eignet sich nicht als Zugriffsschutz.
2. Vor dem Einrichten der ersten Karte den leeren Leser anschließen. Im
   Linux-Terminal im Verzeichnis `deviceapp/electron` (im Container `/app`)
   `node nativeCards.cjs --check` starten. Einmal auflegen, UID notieren
   und wieder abnehmen. Den Aufkleber separat prüfen. Mit Strg+C beenden.
   Der Test zeigt die UID nur im Terminal an. Den Test bei bereits eingerichteten
   Karten mit geschlossener Geräte-App durchführen, sonst kann die App die
   hinterlegte Aktion auslösen.
3. In der Companion App bei den Fototasten unter **Hallo Inge Cards**
   eine Karte hinzufügen, UID, große Beschriftung, Aktion und optional ein Foto
   hinterlegen. Die passende App im Menü freigeben. Änderungen speichern.
   Mit **Karten drucken** bei 100 % ausdrucken und den Aufkleber anbringen.
4. Zum ersten Versuch das Wetter oder das Familienalbum wählen. Den Leser
   zunächst leer lassen. Beim Auflegen muss die Ansicht genau einmal öffnen.
   Nach dem Abnehmen sollte die vorherige Ansicht wieder erscheinen. Zum
   Vergleich eine unbekannte Karte testen. Sie darf nichts starten.
5. Mit einem freigegebenen Radiosender und einer eingerichteten Spotify-Liste
   wiederholen. Auch bei langsamer Verbindung darf nach dem Abnehmen keine
   Wiedergabe weiterlaufen. Einen Anruf nur mit einem vereinbarten Testkontakt
   prüfen. Ohne eingehenden Anruf startet die Karte das Gespräch.
   Bei einem eingehenden Anruf zuerst die Karte eines anderen Kontakts
   auflegen. Der Anruf muss weiter klingeln. Dann die passende Karte auflegen.
   Nur sie darf das Gespräch annehmen. Das Abnehmen beendet nur diesen Anruf.
   Ein zwischenzeitlich gestarteter anderer Anruf bleibt unberührt.
6. Den Leser im laufenden Radiotest trennen. Die Wiedergabe sollte enden.
   Beim Wiederanschließen mit aufliegender Karte darf nichts neu starten.
   Erst nach einer erkannten leeren Fläche löst die nächste Karte wieder aus.

Die Geräte-App wertet ausschließlich die UID aus und liest keine Inhalte der
Karte. Die Leserabfrage verwendet den Befehl „Get Data“ für die UID aus dem
[ACS-Handbuch zum ACR122U](https://downloads.acs.com.hk/drivers/en/API-ACR122U-2.04.pdf).

## Hörbücher

In der Companion App im Familienalbum ein Titelbild und eigene Audiodateien
hochladen. Ein Kapitel kann bis zu 10 MB groß sein. Unter **Hörbücher** Titel,
Bild und bis zu 24 Kapitel in Abspielreihenfolge auswählen. **Ins Regal stellen**
speichert das Buch für dieses Profil. Bis zu 16 Bücher passen ins Regal. Das
Titelbild und die Kapitel müssen im Album bleiben. Beim Entfernen eines Buchs
aus dem Regal bleiben seine Medien im Album.

Am Gerät im Fotoalbum **Hörbücher** wählen. Die Hörprobe spielt bis zu
30 Sekunden des ersten Kapitels. Das Lesezeichen gilt auf diesem Gerät je
Profil und Buch. Die Wiedergabe lädt jeweils ein Kapitel über die Verbindung
zur Companion App. Bei aktiviertem Datensparen können größere Kapitel auf
WLAN warten.

Zum Testen eine Karte unter **Hallo Inge Cards** mit dem Titel verbinden.
Die Karte auflegen, nach mindestens 15 Sekunden abnehmen und erneut auflegen.
Das Buch sollte an der letzten Stelle fortfahren. Danach **Zum Kapitelanfang**
und **In 20 Minuten stoppen** ausprobieren. Nach dem automatischen Stopp
muss **Weiterhören** an derselben Stelle fortsetzen.
