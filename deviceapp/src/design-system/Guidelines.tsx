import {
  IconBell,
  IconChevronLeft,
  IconChevronRight,
  IconEye,
  IconHandFinger,
  IconLayoutGrid,
  IconMicrophone,
  IconTypography,
} from "@tabler/icons-react";
import { Anchor, AppIcon, StatusIndicator } from "@/components/DeviceUI";
// Small WebP copies of public/photos and public/guide travel with the standalone catalog.
import back from "./images/back-v2.webp";
import lake from "./images/bergsee.webp";
import flowers from "./images/blumengarten.webp";
import listening from "./images/listen.webp";
import touch from "./images/touch-v2.webp";
import forest from "./images/waldweg.webp";
import styles from "./guidelines.module.scss";

export default function Guidelines() {
  return (
    <div className={styles.rules}>
      <section>
        <h3><AppIcon icon={IconTypography} /> Schriftgröße</h3>
        <figure
          className={styles.scale}
          role="img"
          aria-label="Schriftmuster bei 16 Pixel Grundgröße. Titel 32 Pixel, Lesetext 24 Pixel, Bildposition 20 Pixel."
        >
          <span>Fotos <small>32 px</small></span>
          <span>Am Bergsee <small>24 px</small></span>
          <span>Bild 2 von 5 <small>20 px</small></span>
        </figure>
        <ul>
          <li>
            Verwende <strong>mindestens 1,25&nbsp;rem</strong> (20&nbsp;px bei 16&nbsp;px Grundgröße).
            Das gilt auch für Beschriftungen, Hinweise und Statusmeldungen.
          </li>
          <li>
            Plane für Lesetexte <strong>1,5&nbsp;rem (24&nbsp;px)</strong> ein.
            Titel skalieren mit <code>ScreenTitle</code> von 32 bis 56&nbsp;px.
            Prüfe die <Anchor href="#Masse">Schriftmuster</Anchor> am Gerät.
          </li>
        </ul>
      </section>
      <section>
        <h3><AppIcon icon={IconEye} /> Lesbarkeit</h3>
        <figure className={styles.contrast}>
          <img src={lake} alt="Bergsee mit spiegelglattem Wasser" />
          <figcaption>Die Berge spiegeln sich im See.</figcaption>
        </figure>
        <ul>
          <li>
            Schreibe kurze Sätze mit vertrauten Wörtern. Nutze standardmäßig „Sie“
            und übernimm die eingestellte Anrede auch beim Vorlesen.
          </li>
          <li>
            Setze Absätze linksbündig mit <strong>1,5-fachem Zeilenabstand</strong>.
            Begrenze die Textbreite auf <code>60ch</code> und lasse lange Namen umbrechen.
          </li>
          <li>
            Prüfe den <Anchor href="#Farben">Kontrast</Anchor> auf dem tatsächlichen Hintergrund.
            Normaler Text braucht mindestens <strong>4,5 zu 1</strong>, große Schrift ab 24&nbsp;px
            mindestens <strong>3 zu 1</strong>. Erkläre Zustände mit Text und Symbol.
          </li>
        </ul>
      </section>
      <section>
        <h3><AppIcon icon={IconLayoutGrid} /> Inhalt pro Seite</h3>
        <figure
          className={styles.pages}
          role="img"
          aria-label="Drei Fotokarten auf Seite 2 von 5. Die Pfeile zum Blättern stehen neben der Seitenzahl."
        >
          <span><img src={lake} alt="" loading="lazy" />See</span>
          <span><img src={flowers} alt="" loading="lazy" />Garten</span>
          <span><img src={forest} alt="" loading="lazy" />Wald</span>
          <figcaption>
            <AppIcon icon={IconChevronLeft} /> Seite 2 von 5 <AppIcon icon={IconChevronRight} />
          </figcaption>
        </figure>
        <ul>
          <li>
            Zeige <strong>eine Aufgabe und eine Hauptaktion</strong>. Beschränke die Anleitung
            auf zwei kurze Sätze pro <Anchor href="#Schritte">Schritt</Anchor>.
            Wichtige Sicherheitshinweise bleiben bei der zugehörigen Aktion.
          </li>
          <li>
            Zeige höchstens <strong>drei Karten mit Zusatztext</strong> pro Seite,
            etwa bei Nachrichten. Im Hauptmenü passen bis zu <strong>acht Kacheln</strong> in zwei Reihen.
          </li>
          <li>
            Teile <Anchor href="#Lesen">lange Listen und Texte</Anchor> nach dem verfügbaren Platz auf.
            „Zurück“, „Seite 2 von 5“ und „Weiter“ bleiben sichtbar. Alle Inhalte müssen
            ohne Scrollen und ohne kleinere Schrift erreichbar sein.
          </li>
        </ul>
      </section>
      <section>
        <h3><AppIcon icon={IconHandFinger} /> Einfache Bedienung</h3>
        <figure className={styles.touch}>
          <img
            src={touch}
            alt="Eine Hand tippt im Hauptmenü auf die beschriftete Radio-Kachel."
            loading="lazy"
          />
        </figure>
        <ul>
          <li>
            Im Standardmodus genügt <strong>ein Tipp</strong>. Benenne die Wirkung direkt
            auf der Taste, etwa „Foto merken“. Wischen, Ziehen und langes Drücken bleiben optional.
          </li>
          <li>
            Plane für Tasten 5,5&nbsp;rem Höhe ein, für <Anchor href="#Aktionen">Hauptaktionen</Anchor> mindestens
            7&nbsp;rem. Lasse zwischen benachbarten Aktionstasten mindestens 0,75&nbsp;rem Platz.
          </li>
          <li>
            Jede Aufgabe funktioniert auch mit <Anchor href="#Tastatur">vier Tasten</Anchor>.
            Die Pfeile bewegen die sichtbare Markierung oder blättern. „Auswählen“ löst die Aktion aus.
          </li>
        </ul>
      </section>
      <section>
        <h3><AppIcon icon={IconChevronLeft} /> „Zurück“ oben links</h3>
        <figure className={styles.touch}>
          <img
            src={back}
            alt="Ein Finger tippt in der Anleitung auf „Zurück“ oben links. Die Pfeile zum Blättern stehen unten."
            loading="lazy"
          />
        </figure>
        <ul>
          <li>
            Platziere auf jeder Unterseite <strong>genau eine „Zurück“-Taste oben links</strong>.
            Der <code>ReturnButton</code> mit Pfeil und Text bleibt beim Blättern an derselben Stelle.
          </li>
          <li>
            Ein Tipp, die Menütaste oder Escape führen <strong>eine Ebene höher</strong>.
            Stelle dort die letzte Auswahl und die Seitenposition wieder her.
          </li>
          <li>
            Im <Anchor href="#Standardflow">Fotoalbum</Anchor> verlässt „Zurück“ oben links
            das Album. „Zurück“ unten links zeigt das vorherige Bild.
          </li>
        </ul>
      </section>
      <section>
        <h3><AppIcon icon={IconMicrophone} /> Sprachsteuerung</h3>
        <figure className={styles.voice}>
          <img src={listening} alt="Eine Frau sitzt vor ihrem Tablet." loading="lazy" />
          <figcaption><AppIcon icon={IconMicrophone} /> Nächstes Foto</figcaption>
        </figure>
        <ul>
          <li>
            Sprache, Touch und Tasten lösen <strong>dieselbe Aktion</strong> aus.
            Verwende die sichtbaren Bezeichnungen und biete nur aktuell verfügbare Aktionen an.
            Die Bedienung bleibt auch ohne Sprachassistenten möglich.
          </li>
          <li>
            „Nächstes Foto“ zeigt das folgende Bild im Album. „Nächste Seite“ blättert im Hauptmenü
            eine ganze Seite. „Eine Ebene zurück“ verlässt die Ansicht.
          </li>
          <li>
            Zeige, wann der Assistent zuhört, antwortet oder das Mikrofon aus ist.
            Halte „Gespräch beenden“ erreichbar. Frage bei unklarem Ziel nach und
            bestätige die Aktion erst nach Erfolg.
          </li>
        </ul>
      </section>
      <section>
        <h3><AppIcon icon={IconBell} /> Rückmeldung</h3>
        <figure className={styles.feedback}>
          <img src={lake} alt="Das ausgewählte Foto vom Bergsee" loading="lazy" />
          <figcaption><StatusIndicator kind="success">Foto gemerkt</StatusIndicator></figcaption>
        </figure>
        <ul>
          <li>
            Gib sofort Rückmeldung. Während des Speicherns bleibt die Taste gesperrt.
            Das Ergebnis bleibt sichtbar, bis die Person selbst weitermacht.
          </li>
          <li>
            Erhalte bei einem <Anchor href="#Erholung">Fehler</Anchor> die Auswahl und
            biete einen nächsten Schritt an, etwa „Neu verbinden“.
          </li>
          <li>
            Lass die Person Änderungen selbst <Anchor href="#Bestaetigen">rückgängig machen</Anchor>.
            Biete bei automatischen Abläufen „Pause“ und „Weiter“ an.
          </li>
        </ul>
      </section>
    </div>
  );
}
