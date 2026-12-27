import { Disclosure, DisclosureTrigger, Hint } from "ui";
import { Link } from "react-router-dom";
import { IconChevronRight, IconLayoutGrid } from "@tabler/icons-react";
import { AppIcon } from "ui/AppIcon";
import { BUILTIN_SETTINGS, MAIN_MENU_APP_IDS, MAIN_MENU_APP_LABELS } from "../../builtins.generated";
import type { AppContext } from "../../registry";
import styles from "./marketplace.module.scss";

const sortedIds = [...MAIN_MENU_APP_IDS].sort((a, b) =>
  MAIN_MENU_APP_LABELS[a].localeCompare(MAIN_MENU_APP_LABELS[b], "de")
);

export default function Builtins({ patient, organization }: AppContext) {
  const base = `/${organization}/apps`;
  const query = `?patient=${encodeURIComponent(patient.id)}`;
  return (
    <div className={styles.builtins}>
      <Disclosure>
        <DisclosureTrigger>Mitgelieferte Apps ({sortedIds.length})</DisclosureTrigger>
        <Hint>
          Ausblenden entfernt nur die Kachel aus dem Hauptmenü. Hintergrundfunktionen wie
          Medikamentenerinnerungen bleiben aktiv.
        </Hint>
        <ul>
          {sortedIds.map((id) => (
            <li key={id}>
              <Link to={`${base}/${BUILTIN_SETTINGS[id]}${query}&appId=${id}`}>
                <img src={`/menu-icons/familiar-v1/${id}.png`} width={32} height={32} alt="" loading="lazy" />
                <span>{MAIN_MENU_APP_LABELS[id]}</span>
                <AppIcon icon={IconChevronRight} />
              </Link>
            </li>
          ))}
        </ul>
      </Disclosure>
      <Link to={`${base}/main-menu${query}`}>
        <AppIcon icon={IconLayoutGrid} /> Hauptmenü bearbeiten
      </Link>
    </div>
  );
}
