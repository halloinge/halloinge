import { useEffect, useRef, useState, type ComponentType } from "react";
import { Provider } from "react-redux";
import {
  IconAdjustmentsHorizontal,
  IconArrowLeft,
  IconArrowRight,
  IconArrowsHorizontal,
  IconBell,
  IconBook,
  IconCheck,
  IconCode,
  IconCopy,
  IconCornerRightUp,
  IconDeviceDesktop,
  IconEye,
  IconFocus2,
  IconHandFinger,
  IconKeyboard,
  IconLayoutGrid,
  IconLibraryPhoto,
  IconListCheck,
  IconListDetails,
  IconListNumbers,
  IconMaximize,
  IconMusic,
  IconPalette,
  IconPhone,
  IconRotateClockwise,
  IconRulerMeasure,
  IconStack2,
  IconTable,
  IconToggleRight,
  IconVolume,
} from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import { ScreenTitle, Anchor, NativeSelect, Pressable } from "@/components/DeviceUI";
import Guidelines from "./Guidelines";
import { previewStore } from "./previewStore";
import styles from "./catalog.module.scss";

const demos = import.meta.glob<ComponentType>("./examples/*.tsx", {
  eager: true,
  import: "default",
});
const sources = import.meta.glob<string>("./examples/*.tsx", {
  eager: true,
  query: "?raw",
  import: "default",
});

const groups = [
  {
    title: "Navigation",
    entries: [
      {
        id: "Standardflow",
        icon: IconDeviceDesktop,
        name: "Standardflow",
        api: "StandardFlow · ReturnButton · ContentNavigation",
        text: "Oben links geht es zur übergeordneten Ansicht. Unten blättern Sie im Album. Die Mitte zeigt Bildbeschreibung und Position.",
        rule: "Die Pfeiltasten und die unteren Tasten wechseln das Bild. Enter merkt das aktuelle Bild. Menü oder Escape verlässt das Album. Beim erneuten Öffnen bleiben Position und Merkliste erhalten. Am Anfang und Ende bleiben gesperrte Tasten an ihrem Platz.",
      },
      {
        id: "Tastatur",
        icon: IconKeyboard,
        name: "Vier Tasten",
        api: "ChoiceNavigation · DeviceShortcuts · SelectableGrid",
        text: "Probieren Sie die Auswahl mit der Tastatur. Die Markierung zeigt, welche Karte Sie mit Enter öffnen.",
        rule: "Links und rechts ändern zuerst die Auswahl. Erst Auswählen löst die Aktion aus. Das Beispiel setzt mit Menü die Auswahl zurück. In der App führt Menü eine Ebene höher. Bei geöffnetem Dialog gelten die Tasten nur dort. Bei Eingabefeldern öffnet Auswählen die Bildschirmtastatur oder die verfügbaren Werte. Menü verwirft den Entwurf. Nach einem Klick oder Tab lässt sich ein Textfeld direkt bearbeiten.",
      },
    ],
  },
  {
    title: "Grundlagen",
    entries: [
      {
        id: "Regeln",
        icon: IconBook,
        name: "Gestaltungsregeln",
        api: "Alltag am Gerät",
        text: "Diese Regeln gelten für neue und überarbeitete Ansichten für Patientinnen und Patienten. Für Einrichtung und Wartung gibt es eigene, kompaktere Bedienelemente.",
        rule: "Prüfe die Aufgabe im kleinen Querformat und auf dem 12-Zoll-Gerät mit normaler und großer Schrift (115 %). Verwende lange Namen und teste auch den letzten Eintrag. Kann eine Person ohne Einweisung die Aufgabe erledigen, einen Fehler beheben und zurückkehren?",
      },
      {
        id: "Masse",
        icon: IconRulerMeasure,
        name: "Schrift und Maße",
        api: "ScreenTitle · src/scss/_device-ui.scss",
        text: "Verwende die Systemschrift und Größen in rem. Die Pixelangaben beziehen sich auf eine Grundgröße von 16 CSS-Pixeln. Größere Schrift und Tasten bleiben erhalten.",
        rule: "Prüfe die Schrift aus dem üblichen Sitzabstand. Plane für Tasten im Alltag 5,5 rem Höhe ein, für Hauptaktionen mindestens 7 rem. Die Höhe von 3 rem ist der Einrichtung vorbehalten.",
      },
      {
        id: "Farben",
        icon: IconPalette,
        name: "Farben",
        api: "src/scss/_device-ui.scss",
        text: "Helle Schrift steht auf dunklen Flächen. Zustände erhalten eine feste Bedeutung, ein Symbol und eine Beschriftung.",
        rule: "Verwende die Füllfarben für Tasten mit weißem Text. Die helleren Signalfarben markieren Symbole und Kanten. Prüfe mindestens 4,5 zu 1 für normalen Text und 3 zu 1 für große Schrift ab 24 CSS-Pixeln.",
      },
    ],
  },
  {
    title: "Komponenten",
    entries: [
      {
        id: "Aktionen",
        icon: IconHandFinger,
        name: "Aktionstasten",
        api: "AccessibleButton · AppIcon · ActionGroup",
        text: "Eine Hauptaktion pro Aufgabe. Starte die Übung, pausiere sie und beende sie wieder.",
        rule: "AppIcon zeigt ein Tabler-Symbol in der Größe der Schrift. Das sichtbare Wort benennt die Aktion auch für Screenreader. Blau führt weiter, Grün bestätigt ein Ergebnis, Rot beendet eine laufende Aktion. Der Text benennt die Folge jedes Tipps. Während des Speicherns verhindert busy einen zweiten Aufruf. Mit busyLabel bleibt der Grund sichtbar.",
      },
      {
        id: "Auswahl",
        icon: IconLayoutGrid,
        name: "Auswahlkarten",
        api: "SelectableGrid · SelectableCard · ScreenTitle",
        text: "Stelle vergleichbare Ziele nebeneinander. Das Symbol dient der Wiedererkennung, der Name bleibt immer lesbar.",
        rule: "Das Beispiel zeigt die Markierung bei aktiviertem Controller. Beim Wechsel der Auswahl bleiben die Plätze stabil. Die App speichert die Auswahl und öffnet beim Bestätigen das zugehörige Detail.",
      },
      {
        id: "Bestaetigen",
        icon: IconCheck,
        name: "Bestätigung",
        api: "AccessibleButton · StatusIndicator",
        text: "Grün kennzeichnet eine ausdrückliche Zustimmung. Probiere aus, wie sich die Taste während der Verarbeitung verhält.",
        rule: "Die Aktion nennt ihr Ergebnis. Während der kurzen Wartezeit zeigt busyLabel, was gerade geschieht. Der Status meldet den erfolgreichen Abschluss. Eine sichere Änderung lässt sich wieder zurücknehmen.",
      },
      {
        id: "Status",
        icon: IconBell,
        name: "Statusanzeige",
        api: "StatusIndicator",
        text: "Ein kurzer Zustand gehört direkt zur betroffenen Funktion. Text und Symbol erklären gemeinsam, was gerade passiert.",
        rule: "Verwende announce für wichtige Änderungen. Ständiges Vorlesen von Timern lenkt ab. Ersetzt ein Fehler die ganze Aufgabe, übernimmt ScreenState mit einer konkreten Aktion.",
      },
      {
        id: "Lautstaerke",
        icon: IconVolume,
        name: "Lautstärke",
        api: "VolumeControl · ActionGroup",
        text: "Leiser und Lauter ändern den Beispielwert in Zehnerschritten. Der Ton am Gerät bleibt unverändert.",
        rule: "Radio und Spotify verwenden dieselben Tasten. Die Quelle gehört zum zugänglichen Namen. An den Grenzen bleibt die jeweilige Taste sichtbar und gesperrt. In der App übernimmt usePlayerVolume den von DeviceControl bestätigten Wert.",
      },
      {
        id: "Medien",
        icon: IconMusic,
        name: "Wiedergabe",
        api: "MediaTransportControls",
        text: "Titel und Wiedergabe bleiben zusammen. Die Vorschau simuliert die Steuerung ohne Ton.",
        rule: "Zeige nur verfügbare Funktionen. Am Anfang und Ende bleibt die jeweilige Taste gesperrt. Bei Filmen übernimmt VideoPlayerControls die Steuerung. Ein Tipp auf das Bild blendet die Tasten wieder ein.",
      },
    ],
  },
  {
    title: "Patterns",
    entries: [
      {
        id: "Hierarchie",
        icon: IconCornerRightUp,
        name: "Auswahl und Detail",
        api: "SelectableCard · ReturnButton",
        text: "Wähle einen Kontakt, starte den simulierten Anruf und kehre zur Auswahl zurück. Es wird keine Verbindung aufgebaut.",
        rule: "Vom Hauptmenü geht es über die Auswahl zum Detail. Zurück führt genau eine Ebene höher und stellt die letzte Auswahl wieder her. Gibt es nur ein Ziel, darf die Auswahl entfallen.",
      },
      {
        id: "Seiten",
        icon: IconArrowsHorizontal,
        name: "Blättern",
        api: "ContentNavigation",
        text: "„Zurück“ und „Weiter“ am unteren Rand blättern innerhalb einer Reihe. Die Position zeigt, wie viele Bilder noch folgen.",
        rule: "Am ersten Bild ist „Zurück“ unten gesperrt, am letzten Bild „Weiter“. Die Pfeiltasten funktionieren auch ohne externen Controller. „Zurück“ oben links führt auf jeder Seite eine Ebene höher. Der Standardflow zeigt beide Tasten zusammen.",
      },
      {
        id: "Lesen",
        icon: IconListNumbers,
        name: "Lange Listen lesen",
        api: "StandardFlow · useReadingPages",
        text: "Blättern Sie durch die Termine. Die Seiten passen sich dem verfügbaren Platz an.",
        rule: "Verknüpfe die Liste über ref mit useReadingPages. Pfeile und Touch blättern möglichst um ganze Zeilen. In einem Kalender wechselt erst die letzte Seite zum nächsten Tag. Menü führt zurück.",
      },
      {
        id: "Punkt",
        icon: IconFocus2,
        name: "Punkt setzen",
        api: "PointPicker · DeviceShortcuts",
        text: "Wählen Sie mit den Pfeiltasten erst die waagerechte Position. Enter wechselt zur Höhe. Ein zweites Enter setzt den Punkt. Escape setzt das Beispiel zurück.",
        rule: "Nutze die gleiche relative Position für Touch und Tasten. Eine Berührung setzt den Punkt direkt. Die Achse und der Prozentwert helfen bei der Auswahl ohne Ziehen. Malen und die Markierung eines Bildausschnitts verwenden dieses Pattern.",
      },
      {
        id: "Schritte",
        icon: IconListCheck,
        name: "Geführte Aufgabe",
        api: "TaskStepper · ScreenState",
        text: "Zeige einen überschaubaren Schritt nach dem anderen. In diesem Beispiel bleibt die Kamera ausgeschaltet.",
        rule: "Die Anzeige zählt ab eins, currentStep im Code ab null. Im letzten Schritt nennt die Taste die Folge. Der Abschluss bleibt sichtbar, bis die Person selbst weitermacht.",
      },
      {
        id: "Erholung",
        icon: IconRotateClockwise,
        name: "Fehler und Neustart",
        api: "ScreenState · AccessibleButton",
        text: "Bei einer Unterbrechung erfährt die Person, was erhalten bleibt und wie es weitergeht. Probiere den erneuten Verbindungsaufbau aus.",
        rule: "Neu verbinden wechselt in einen Wartezustand und verhindert Doppeltipps. Bei Erfolg bleibt das Ergebnis stehen. Bei erneutem Fehler steht derselbe Versuch wieder zur Verfügung.",
      },
    ],
  },
  {
    title: "Einrichtung und Pflege",
    entries: [
      {
        id: "Gruppe",
        icon: IconStack2,
        name: "Einstellungen gruppieren",
        api: "SettingsGroup · SwitchRow · ScreenState",
        text: "Schalten Sie das Beispielbild ein und aus. Die Kamera bleibt dabei ausgeschaltet.",
        rule: "Gruppiere zusammengehörige Felder unter einer sichtbaren Überschrift. Ein kompakter ScreenState erklärt direkt unter dem Schalter, warum die Vorschau fehlt. Der Schalter bleibt erreichbar.",
      },
      {
        id: "Schalter",
        icon: IconToggleRight,
        name: "Schalter",
        api: "SwitchRow · StatusIndicator",
        text: "Die gesamte Zeile schaltet eine Einstellung um. Der Zustand wird sofort sichtbar. Diese Vorschau spielt keinen Ton ab.",
        rule: "Ein Schalter gilt sofort. Ein Kontrollkästchen gehört in ein Formular, das erst gespeichert wird. Der Zustand muss auch ohne Farbe eindeutig sein.",
      },
      {
        id: "Diagnose",
        icon: IconTable,
        name: "Diagnosedetails",
        api: "Disclosure · DataTable",
        text: "Öffnen Sie die Verbindungsübersicht. Die Zeilen zeigen Beispieldaten.",
        rule: "Technische Details gehören in die Wartung. Halte die Bezeichnung und den Zustand je Verbindung zusammen. Zeige einen Fehler mit dem nächsten sinnvollen Schritt direkt an der betroffenen Verbindung.",
      },
      {
        id: "Formular",
        icon: IconAdjustmentsHorizontal,
        name: "Formular",
        api: "TextInput · Select · Checkbox · Button",
        text: "Felder und kompakte Tasten sind für die technische Einrichtung vorgesehen. Leere den Gerätenamen, um die Prüfung zu sehen.",
        rule: "Verknüpfe Hilfetext und Eingabe über das Feld. Labels bleiben sichtbar. Die Checkbox lässt sich auch über den Text bedienen. Am Gerät folgt die Tastatur der in den Systemeinstellungen gewählten Eingabeart.",
      },
      {
        id: "Dialog",
        icon: IconMaximize,
        name: "Dialog",
        api: "Modal · TextArea",
        text: "Bearbeite eine kurze Einstellung, ohne die aktuelle Seite zu verlassen. Ein Entwurf wird erst mit Speichern übernommen.",
        rule: "Beim Öffnen erhält das erste Feld den Fokus. Schließen und Escape verwerfen die Bearbeitung. Nach dem Schließen kehrt der Fokus zur auslösenden Taste zurück.",
      },
      {
        id: "Hinweise",
        icon: IconListDetails,
        name: "Hinweise",
        api: "InlineLoading · Callout",
        text: "Während der Einrichtung lassen sich Wartezeit, Anleitung und Fehler direkt beim betreffenden Feld erklären.",
        rule: "InlineLoading benennt die laufende Aufgabe. Callout erklärt den nächsten Schritt. Eine Warnung wird unmittelbar angekündigt. Globale Warnungen der Device App haben Vorrang.",
      },
    ],
  },
];

const entries = groups.flatMap((group) => group.entries);
function fromHash() {
  const match = entries.findIndex((item) => item.id === location.hash.slice(1));
  return Math.max(0, match);
}

function Foundations({ colors }: { colors: boolean }) {
  const names = colors
    ? [
        "canvas",
        "surface",
        "surface-raised",
        "surface-interactive",
        "text",
        "text-secondary",
        "border",
        "primary-fill",
        "confirm-fill",
        "danger-fill",
        "info",
        "success",
        "warning",
        "danger",
      ]
    : [
        "space-1",
        "space-2",
        "space-3",
        "space-4",
        "space-5",
        "space-6",
        "touch-target",
        "touch-target-prominent",
        "touch-target-settings",
        "radius-control",
        "radius-surface",
        "control-border-width",
      ];
  return (
    <div className={styles.tokens}>
      {!colors && (
        <div className={styles.type}>
          <ScreenTitle as="h2">Übung auswählen</ScreenTitle>
          <small>Titel · ScreenTitle · 32–56&nbsp;px</small>
          <p>Wählen Sie eine Übung für die Arme oder die Beine.</p>
          <small>Lesetext · $patient-text-reading · {styles["patient-text-reading"]} · 24&nbsp;px</small>
          <p>Alle Übungen sind im Sitzen möglich.</p>
          <small>Mindestgröße · $patient-text-min · {styles["patient-text-min"]} · 20&nbsp;px</small>
        </div>
      )}
      {names.map((name) => (
        <div key={name}>
          <div
            className={styles.swatch}
            style={colors ? { background: styles[name] } : { width: styles[name] }}
          />
          <code>${name}</code>
          <small>{styles[name]}</small>
        </div>
      ))}
    </div>
  );
}

function Preview({ id }: { id: string }) {
  const file = "./examples/" + id + ".tsx";
  const Demo = demos[file];
  const [code, setCode] = useState(false);
  const [copied, setCopied] = useState("");
  useEffect(() => {
    if (!copied) return;
    const timeout = setTimeout(() => setCopied(""), 2500);
    return () => clearTimeout(timeout);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(sources[file]);
      setCopied("Kopiert");
    } catch {
      setCode(true);
      setCopied("Bitte manuell kopieren");
    }
  }

  if (id === "Regeln") return <Guidelines />;
  if (id === "Farben" || id === "Masse") return <Foundations colors={id === "Farben"} />;
  return (
    <div className={styles.frame}>
      <div className={styles.tools}>
        <Pressable type="button" aria-pressed={!code} onClick={() => setCode(false)}>
          <AppIcon icon={IconEye} />
          Vorschau
        </Pressable>
        <Pressable type="button" aria-pressed={code} onClick={() => setCode(true)}>
          <AppIcon icon={IconCode} />
          Code
        </Pressable>
        <Pressable type="button" onClick={copy} aria-label="Code kopieren">
          <AppIcon icon={copied === "Kopiert" ? IconCheck : IconCopy} />
          <span role="status">{copied || "Kopieren"}</span>
        </Pressable>
      </div>
      {code ? (
        <pre tabIndex={0}>
          <code>{sources[file]}</code>
        </pre>
      ) : (
        <div className={styles.stage} data-example={id} tabIndex={0} role="group" aria-label="Interaktive Vorschau">
          <Demo />
        </div>
      )}
    </div>
  );
}

export default function DesignSystem() {
  const [index, setIndex] = useState(fromHash);
  const followLink = useRef(false);
  const entry = entries[index];
  useEffect(() => {
    const navigate = () => {
      followLink.current = !!document.activeElement?.closest("aside a, article a");
      setIndex(fromHash());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  useEffect(() => {
    document.querySelector("aside [aria-current]")?.scrollIntoView({ block: "nearest" });
    // Focus the destination after React has replaced the previous example.
    if (followLink.current) {
      followLink.current = false;
      const article = document.getElementById("beispiel");
      const target = article?.querySelector<HTMLElement>("[data-example]") ?? article;
      target?.focus({ preventScroll: true });
    }
  }, [index]);

  return (
    <Provider store={previewStore}>
      <div
        className={styles.catalog}
        onKeyDown={(event) => {
          // Only the active example may receive device keyboard shortcuts.
          if (!(event.target as Element).closest("[data-example]")) event.stopPropagation();
        }}
      >
        <Pressable
          type="button"
          className={styles.skip}
          onClick={() => document.getElementById("beispiel")?.focus()}
        >
          Zum Beispiel
        </Pressable>
        <aside>
          <Anchor href="#Aktionen" className={styles.brand}>
            <img src="/icon-192.png" alt="" />
            Device App
          </Anchor>
          <nav aria-label="Designsystem">
            {groups.map((group) => (
              <div key={group.title}>
                <h2>{group.title}</h2>
                {group.entries.map((item) => (
                  <Anchor
                    key={item.id}
                    href={"#" + item.id}
                    aria-current={entry === item ? "page" : undefined}
                  >
                    <AppIcon icon={item.icon} />
                    {item.name}
                  </Anchor>
                ))}
              </div>
            ))}
          </nav>
          <NativeSelect
            aria-label="Beispiel auswählen"
            value={entry.id}
            onChange={(event) => {
              location.hash = event.target.value;
            }}
          >
            {groups.map((group) => (
              <optgroup key={group.title} label={group.title}>
                {group.entries.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </NativeSelect>
        </aside>
        <main>
          <header className={styles.hero}>
            <div>
              <p>
                <AppIcon icon={IconDeviceDesktop} /> Hallo Inge
              </p>
              <h1>Designsystem</h1>
              <span>Touch, Tastatur, Controller und Sprache</span>
            </div>
            <div className={styles.tablet} aria-hidden="true">
              <img src="/icon-192.png" alt="" />
              <AppIcon icon={IconMusic} />
              <AppIcon icon={IconPhone} />
              <AppIcon icon={IconLibraryPhoto} />
            </div>
          </header>
          <article tabIndex={-1} id="beispiel">
            <div aria-live="polite">
              <h2>{entry.name}</h2>
              <code>{entry.api}</code>
            </div>
            <p>{entry.text}</p>
            <Preview key={entry.id} id={entry.id} />
            {["Standardflow", "Tastatur", "Lesen", "Punkt"].includes(entry.id) && (
              <dl className={styles.keys} aria-label="Tastenbelegung">
                <div><dt><kbd>Esc</kbd></dt><dd>Menü (zurück)</dd></div>
                <div><dt><kbd>←</kbd></dt><dd>Links</dd></div>
                <div><dt><kbd>→</kbd></dt><dd>Rechts</dd></div>
                <div><dt><kbd>Enter</kbd></dt><dd>Auswählen</dd></div>
              </dl>
            )}
            <h3>Im Einsatz</h3>
            <p>{entry.rule}</p>
            <footer>
              {index > 0 && (
                <Anchor href={"#" + entries[index - 1].id}>
                  <AppIcon icon={IconArrowLeft} /> {entries[index - 1].name}
                </Anchor>
              )}
              {index < entries.length - 1 && (
                <Anchor href={"#" + entries[index + 1].id}>
                  {entries[index + 1].name} <AppIcon icon={IconArrowRight} />
                </Anchor>
              )}
            </footer>
          </article>
        </main>
      </div>
    </Provider>
  );
}
