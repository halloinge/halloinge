import { useEffect, useLayoutEffect, useRef, useState, type ComponentType } from "react";
import {
  IconAdjustmentsHorizontal,
  IconArrowsSort,
  IconChartBar,
  IconBell,
  IconVideo,
  IconWifi,
  IconAlertTriangle,
  IconChevronDown,
  IconClipboardCheck,
  IconCode,
  IconCopy,
  IconCursorText,
  IconForms,
  IconCalendarTime,
  IconUpload,
  IconLoader,
  IconLayoutSidebar,
  IconListDetails,
  IconMoon,
  IconMouse,
  IconPalette,
  IconRefresh,
  IconSearch,
  IconSelect,
  IconSun,
  IconTable,
  IconTypography,
  IconWindow,
  IconLayoutNavbar,
} from "@tabler/icons-react";
import { Stack, Button, Search, Anchor, NativeSelect, Pressable } from "ui";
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
    title: "Komponenten",
    entries: [
      {
        id: "Button",
        icon: IconMouse,
        name: "Button & Link",
        text: "Hebe pro Bereich eine Hauptaktion hervor. Ein Button löst etwas aus, ein Link führt zu einem Ziel. Gib reinen Symboltasten einen zugänglichen Namen.",
      },
      {
        id: "Eingaben",
        icon: IconCursorText,
        name: "Text & Zahlen",
        text: "TextInput, NumberInput und TextArea behalten ihr sichtbares Label. Einheiten stehen neben dem Wert, Hilfetexte erklären die Wirkung der Eingabe.",
      },
      {
        id: "Auswahl",
        icon: IconSelect,
        name: "Auswahlfelder",
        text: "Nutze Select für lange Listen und RadioButton für wenige, sich ausschließende Optionen. Eine Checkbox steht für eine unabhängige Einstellung. InputGroup gibt den Optionen eine gemeinsame Frage.",
      },
      {
        id: "Zeitpunkt",
        icon: IconCalendarTime,
        name: "Datum und Uhrzeit",
        text: "DateTimeField öffnet den gewählten Wert als Entwurf. Wähle einen Tag im Kalender oder tippe ihn direkt ein. Erst Übernehmen ändert den Termin. Abbrechen und Escape bewahren die bisherige Auswahl.",
      },
      {
        id: "Dateien",
        icon: IconUpload,
        name: "Dateien auswählen",
        text: "FilePicker bietet für einzelne Dateien eine Schaltfläche. Bei mehreren Dateien unterstützt dieselbe Fläche auch Drag-and-drop. Nenne vor der Auswahl die erlaubten Formate und Größen. Die Fachseite prüft jede Datei vor dem Hochladen.",
      },
      {
        id: "Slider",
        icon: IconAdjustmentsHorizontal,
        name: "Schieberegler",
        text: "Ein Slider eignet sich für stufenweise Anpassungen wie die Lautstärke. Zeige den aktuellen Wert und beide Grenzen. Für genaue Eingaben gibt es NumberInput.",
      },
      {
        id: "Suche",
        icon: IconSearch,
        name: "Suche & Treffer",
        text: "Search filtert die Liste direkt. Item und Avatar helfen beim Wiedererkennen. Bleibt die Liste leer, kann die Suche an Ort und Stelle geändert oder gelöscht werden.",
      },
      {
        id: "Tabs",
        icon: IconLayoutNavbar,
        name: "Tabs",
        text: "Tabs wechseln zwischen gleichrangigen Ansichten desselben Geräts. Tab führt in die Gruppe, die Pfeiltasten wechseln die Ansicht. Pos1 und Ende springen an den Rand.",
      },
      {
        id: "Details",
        icon: IconListDetails,
        name: "Zusatzinformationen",
        text: "Ein Accordion hält längere Erklärungen griffbereit. Ein Tooltip ergänzt einen kurzen Begriff. Wichtige Anweisungen bleiben immer sichtbar.",
      },
      {
        id: "Tabelle",
        icon: IconTable,
        name: "Tabelle",
        text: "Table stellt vergleichbare Werte unter gemeinsamen Überschriften dar. Nutze Zeilenköpfe für Namen und schreibe den Status aus.",
      },
      {
        id: "Meldungen",
        icon: IconBell,
        name: "Status & Hinweise",
        text: "Ein Tag benennt einen Zustand, InlineLoading erklärt eine Wartezeit. Ein Callout nennt die Folge einer Aktion und bei Bedarf den nächsten Schritt.",
      },
    ],
  },
  {
    title: "Patterns",
    entries: [
      {
        id: "Anruf",
        icon: IconVideo,
        name: "Videoanruf",
        text: "CallButton hält Annehmen und Auflegen vor einem dunklen Videobild gut sichtbar. Schalte das Mikrofon probeweise um. Diese Simulation benötigt weder Kamera noch Mikrofon.",
      },
      {
        id: "Konflikt",
        icon: IconAlertTriangle,
        name: "Änderungskonflikt",
        text: "SettingsConflict schützt einen laufenden Entwurf. Ändere den Praxisnamen und simuliere eine zweite Bearbeitung. Erst „Aktuellen Stand laden“ ersetzt die Eingabe.",
      },
      {
        id: "Berichte",
        icon: IconChartBar,
        name: "Karten und Berichte",
        text: "SettingsIntro erklärt den Zweck einer Seite. Stack ordnet Abschnitte untereinander an. Ein Panel hält zusammengehörige Werte beieinander. Ergänze den UsageMeter immer um den Zahlenwert. Pagination zeigt die aktuelle Seite und sperrt die Navigation an den Grenzen.",
      },
      {
        id: "Reihenfolge",
        icon: IconArrowsSort,
        name: "Reihenfolge ändern",
        text: "ReorderActions bündelt Verschieben und Entfernen für Radio und Playlists. Die Schaltflächen nennen den Eintrag und die Richtung. Der erste Eintrag kann nur nach unten, der letzte nur nach oben. Änderungen im Entwurf werden erst beim Speichern übernommen.",
      },
      {
        id: "Verbindung",
        icon: IconWifi,
        name: "Gerätediagnose",
        text: "ConnectionStatus zeigt Gerätenamen, Verfügbarkeit und optional den letzten Stand. Disclosure hält technische Details eingeklappt. DataTable ordnet Statuswerte ihren Verbindungen zu. Öffne die Details und simuliere eine Unterbrechung. LoadError bietet die Wiederholung direkt an der Fehlerstelle an.",
      },
      {
        id: "Liste",
        icon: IconLayoutSidebar,
        name: "Liste und Detail",
        text: "Die Sidebar hält die Auswahl neben dem Detail sichtbar. Unter 992 px öffnet der Eintrag eine eigene Ansicht. Zurück führt wieder zur Liste. Bewahre dabei Filter und Auswahl im übergeordneten Element.",
      },
      {
        id: "Formular",
        icon: IconForms,
        name: "Prüfen und speichern",
        text: "Probiere Speichern mit leerem Namen. Der Fokus springt zum fehlerhaften Feld. Beschreibe dort die Korrektur und erhalte die Eingabe. In der App sperrst du die Aktion während der Anfrage und bestätigst erst nach Erfolg.",
      },
      {
        id: "Dialog",
        icon: IconWindow,
        name: "Entfernen bestätigen",
        text: "Verwende ConfirmAction für folgenreiche Entscheidungen und Modal für Dialoge mit eigenen Eingabefeldern. Benenne Person und Folge vor der Aktion. Abbrechen oder Escape schließt den Dialog und gibt den Fokus zurück. Auf dem Telefon öffnet er sich von unten.",
      },
      {
        id: "Laden",
        icon: IconLoader,
        name: "Laden und aktualisieren",
        text: "PageLoading kündigt den ersten Seitenaufbau an. Beim Aktualisieren bleiben vorhandene Daten und Eingaben sichtbar. InlineLoading benennt die laufende Aktion. LoadError ermöglicht einen erneuten Versuch direkt an der betroffenen Stelle.",
      },
      {
        id: "Fehler",
        icon: IconRefresh,
        name: "Leerzustand und Fehler",
        text: "Ein leeres Konto braucht einen Einstieg. Scheitert die Verbindung, bleibt der Kontext erhalten. Probiere den Ablauf vom ersten Gerät über den Fehler bis zum erfolgreichen zweiten Versuch.",
      },
    ],
  },
  {
    title: "Grundlagen",
    entries: [
      {
        id: "Farben",
        icon: IconPalette,
        name: "Farben",
        text: "Verwende die CSS-Variablen aus src/scss/ui.scss. Die Vorschau wechselt unabhängig von deiner App-Einstellung zwischen hellem und dunklem Modus.",
      },
      {
        id: "Typografie",
        icon: IconTypography,
        name: "Schrift & Maße",
        text: "Die Systemschrift folgt dem Betriebssystem. Schreibe direkt und verwende „du“. Plane pro Feld Platz für eine Rückmeldung ein. Kompakte Buttons sind für den Desktop vorgesehen.",
      },
    ],
  },
];
const entries = groups.flatMap((group) => group.entries);
type Entry = (typeof entries)[number];

function Tokens({ colors, dark }: { colors: boolean; dark: boolean }) {
  const [values, setValues] = useState<[string, string][]>([]);
  useEffect(() => {
    const css = getComputedStyle(document.documentElement);
    const names = colors
      ? [
          "canvas",
          "surface",
          "ink",
          "muted",
          "line",
          "accent",
          "action",
          "tint",
          "success",
          "warning",
          "danger",
          "danger-action",
        ]
      : [
          "space-1",
          "space-2",
          "space-3",
          "space-4",
          "space-5",
          "target",
          "control-radius",
          "radius",
        ];
    setValues(names.map((name) => [name, css.getPropertyValue("--" + name).trim()]));
  }, [colors, dark]);
  return (
    <Stack>
      {!colors && (
        <div>
          <strong className={styles.sampleTitle}>Gerät einrichten</strong>
          <p>Wähle das Gerät, das du verbinden möchtest.</p>
          <small>Zuletzt aktualisiert um 14:30 Uhr</small>
        </div>
      )}
      <div className={styles.tokens}>
        {values.map(([name, value]) => (
          <div key={name}>
            <span style={colors ? { background: value } : { width: value }} />
            <code>--{name}</code>
            <small>{value}</small>
          </div>
        ))}
      </div>
    </Stack>
  );
}

function Example({ entry, dark }: { entry: Entry; dark: boolean }) {
  const file = "./examples/" + entry.id + ".tsx";
  const Demo = demos[file];
  const foundation = entry.id === "Farben" || entry.id === "Typografie";
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!message) return;
    const timeout = setTimeout(() => setMessage(""), 2400);
    return () => clearTimeout(timeout);
  }, [message]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(sources[file]);
      setMessage("Kopiert");
    } catch {
      setOpen(true);
      setMessage("Bitte manuell kopieren");
    }
  }

  return (
    <section id={entry.id} aria-labelledby={entry.id + "-title"} className={styles.section}>
      <h2 id={entry.id + "-title"}>
        <Anchor href={"#" + entry.id}>{entry.name}</Anchor>
      </h2>
      <p>{entry.text}</p>
      <div className={styles.frame}>
        <div className={styles.stage} data-example={entry.id}>
          {foundation ? <Tokens colors={entry.id === "Farben"} dark={dark} /> : <Demo />}
        </div>
        {!foundation && (
          <>
            <div className={styles.toolbar}>
              <Pressable
                type="button"
                aria-expanded={open}
                aria-controls={"code-" + entry.id}
                onClick={() => setOpen(!open)}
              >
                <IconCode size={18} />
                Code {open ? "ausblenden" : "anzeigen"}
                <IconChevronDown size={15} />
              </Pressable>
              <Pressable type="button" onClick={copy} aria-label={entry.name + " kopieren"}>
                {message ? <IconClipboardCheck size={17} /> : <IconCopy size={17} />}
                <span role="status">{message || "Kopieren"}</span>
              </Pressable>
            </div>
            <pre id={"code-" + entry.id} tabIndex={0} hidden={!open}>
              <code>{sources[file]}</code>
            </pre>
          </>
        )}
      </div>
    </section>
  );
}

export default function DesignSystem() {
  const [dark, setDark] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(entries[0].id);
  const navigation = useRef<HTMLElement>(null);
  const matches = entries.filter((entry) =>
    [entry.name, entry.id, entry.text]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );

  useLayoutEffect(() => {
    const root = document.documentElement;
    const previous = root.dataset.theme;
    root.dataset.theme = dark ? "dark" : "light";
    return () => {
      if (previous) root.dataset.theme = previous;
      else delete root.dataset.theme;
    };
  }, [dark]);

  useEffect(() => {
    document.title = "Designsystem · Companion App";
    const sections = entries.map(({ id }) => document.getElementById(id));
    const sync = () => {
      const current = sections.filter((node) => node.getBoundingClientRect().top <= 110).pop();
      const atEnd =
        window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
      setActive(atEnd ? entries[entries.length - 1].id : current?.id || entries[0].id);
    };
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    return () => window.removeEventListener("scroll", sync);
  }, []);

  useEffect(() => {
    const nav = navigation.current;
    const item = nav?.querySelector<HTMLElement>("[aria-current]");
    if (!item || query) return;
    const box = item.getBoundingClientRect();
    const bounds = nav.getBoundingClientRect();
    if (box.bottom > bounds.bottom || box.top < bounds.top)
      nav.scrollTop += box.top - bounds.top - 56;
  }, [active, query]);

  return (
    <div className={styles.catalog} lang="de" id="top">
      <Anchor className={styles.skip} href="#Button">
        Zu den Komponenten
      </Anchor>
      <aside className={styles.sidebar}>
        <div className={styles.brandRow}>
          <Anchor className={styles.brand} href="#top">
            <img alt="" src="/icon-192.png" />
            Companion
          </Anchor>
          <Button
            kind="secondary"
            small
            aria-label={dark ? "Hell anzeigen" : "Dunkel anzeigen"}
            icon={dark ? <IconSun size={18} /> : <IconMoon size={18} />}
            onClick={() => setDark(!dark)}
          />
        </div>
        <div className={styles.filter}>
          <Search
            placeholder="Katalog durchsuchen"
            value={query}
            onChange={(_, value) => setQuery(value)}
          />
        </div>
        <nav ref={navigation} aria-label="Designsystem">
          {groups.map((group) => {
            const results = group.entries.filter((item) => matches.includes(item));
            return (
              results.length > 0 && (
                <div key={group.title}>
                  <h2>{group.title}</h2>
                  {results.map(({ id, icon: Icon, name }) => (
                    <Anchor
                      key={id}
                      href={"#" + id}
                      aria-current={active === id ? "location" : undefined}
                    >
                      <Icon size={18} stroke={1.7} aria-hidden />
                      {name}
                    </Anchor>
                  ))}
                </div>
              )
            );
          })}
          {!matches.length && <p role="status">Kein Eintrag gefunden.</p>}
        </nav>
        <NativeSelect
          className={styles.mobile}
          aria-label="Zum Abschnitt"
          value={active}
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
            <h1>Designsystem</h1>
            <p>Komponenten und Patterns der Companion App für Angehörige und Pflegekräfte.</p>
            <div className={styles.shortcuts}>
              <Anchor href="#Button">Komponenten</Anchor>
              <Anchor href="#Liste">Patterns</Anchor>
              <Anchor href="#Farben">Grundlagen</Anchor>
            </div>
          </div>
          <div className={styles.art} aria-hidden="true">
            <i />
            <i />
            <img src="/icon-192.png" alt="" />
          </div>
        </header>
        <div className={styles.body}>
          {entries.map((entry) => (
            <Example key={entry.id} entry={entry} dark={dark} />
          ))}
        </div>
      </main>
    </div>
  );
}
