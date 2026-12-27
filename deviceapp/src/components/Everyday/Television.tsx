import { loadChoices, type TvItem } from "@/lib/tvLibrary";
import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";
import { MediaChoices } from "../MainMenu/MediaChoices";
import { TvPlayer } from "./TvPlayer";
import { useState } from "react";
import { useGetTelevisionQuery } from "@/store/everydayApi";
import { AccessibleButton } from "@/components/DeviceUI";
import { Board, State } from "./Shared";
import { clock, useNow } from "./time";
import { useReminders } from "./useReminders";
import styles from "./everyday.module.scss";

export default function Television({ onReturn, shortcutTarget, suspended }: {
  onReturn: () => void; shortcutTarget?: string; suspended: boolean;
}) {
  const { currentData } = useGetTelevisionQuery(undefined, { pollingInterval: 300000, refetchOnMountOrArgChange: true });
  const patient = useGetDeviceSettingsQuery().currentData?.assignedPatientId;
  const [selected, select] = useState<{ item: TvItem; patient: string }>();
  const [guide, showGuide] = useState(false);
  const [position, highlight] = useState(0);
  const library = currentData?.tv;
  const prefix = "inge.episode.tv." + patient + ".";
  const choices = patient && library ? loadChoices(library, id => localStorage.getItem(prefix + id)) : [];
  const shortcut = choices.find(item => item.live && item.id === shortcutTarget);
  const current = shortcut ?? (selected?.patient === patient ? selected?.item : undefined);
  const titles = [...choices.map(item => (item.position ? "Weitersehen · " : "") + item.title), "Fernsehprogramm"];
  const open = (i: number) => {
    if (choices[i] && patient) select({ patient, item: choices[i] });
    else showGuide(true);
  };
  if (current && patient) return <TvPlayer key={current.url} item={current} suspended={suspended}
    bookmark={prefix + current.id} onReturn={shortcut ? onReturn : () => select(undefined)} />;
  if (guide || !choices.length) return <Guide onReturn={choices.length ? () => showGuide(false) : onReturn} />;
  return <MediaChoices id="tv_guide" title="Fernsehen" labels={titles} position={position}
    select={highlight} open={open} onReturn={onReturn} />;
}

function Guide({ onReturn }: { onReturn: () => void }) {
  const [evening, setEvening] = useState(false);
  const result = useGetTelevisionQuery(undefined, { pollingInterval: 300000 });
  const { items, scope, update } = useReminders();
  const now = useNow();
  const shows = result.currentData?.shows.filter((show) => show.end > now);
  if (!shows?.length || result.isError) {
    return <State query={result} onReturn={onReturn} empty="Heute sind keine Sendungen mehr eingetragen." />;
  }
  const visible = evening ? shows.filter((show) => clock.format(Math.max(now, show.start)) >= "18:00") : shows;
  return (
    <Board
      id="tv_guide"
      title={evening ? "Heute Abend" : "Jetzt und später"}
      caption="ARD · Erinnerung zum Sendestart"
      contentKey={String(evening)}
      onReturn={onReturn}
      actions={
        <AccessibleButton className={styles.button} onClick={() => setEvening(!evening)}>
          {evening ? "Ab jetzt" : "Ab 18 Uhr"}
        </AccessibleButton>
      }
    >
      {!visible.length && <li>Für heute Abend sind keine Sendungen eingetragen.</li>}
      {visible.map((show) => {
        const key = show.name + "-" + show.start;
        const saved = items.some((item) => item.key === key);
        const started = show.start <= now;
        return (
          <li key={key}>
            <div className={styles.time}>
              {clock.format(show.start)}
              <small>bis {clock.format(show.end)}</small>
            </div>
            <div>
              <small>{show.name}</small>
              <strong>{show.title}</strong>
            </div>
            {started ? (
              <strong className={styles.remaining}>Läuft jetzt</strong>
            ) : (
              <AccessibleButton
                disabled={!scope}
                className={styles.button}
                intent={saved ? "confirm" : "neutral"}
                aria-pressed={saved}
                aria-label={(saved ? "Erinnerung löschen für " : "Erinnern an ") + show.title}
                onClick={() =>
                  update(
                    key,
                    saved
                      ? undefined
                      : {
                          title: show.name + " zeigt jetzt „" + show.title + "“",
                          at: show.start,
                          expires: Math.min(show.end, show.start + 600000),
                        },
                  )
                }
              >
                {saved ? "Vorgemerkt ✓" : "Erinnern"}
              </AccessibleButton>
            )}
          </li>
        );
      })}
    </Board>
  );
}
