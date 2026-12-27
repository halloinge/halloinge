import { useGetDeparturesQuery } from "@/store/everydayApi";
import { Board, State } from "./Shared";
import { clock, day, useNow } from "./time";
import styles from "./everyday.module.scss";

export default function Departures({ onReturn }: { onReturn: () => void }) {
  const result = useGetDeparturesQuery(undefined, { pollingInterval: 30000 });
  const now = useNow();
  const data = result.currentData;
  const rides = data?.departures.filter((ride) => ride.time > now - 60_000);
  if (!data?.stop || !rides?.length || result.isError) {
    return (
      <State
        onReturn={onReturn}
        query={result}
        empty={data?.stop ? "Keine nächsten Abfahrten gefunden." : "Noch keine Haltestelle ausgewählt."}
        hint={data?.stop ? data.stop : "Ihre Haltestelle lässt sich in der Companion App auswählen."}
      />
    );
  }
  return (
    <Board
      id="departures"
      title={data.stop}
      onReturn={onReturn}
      contentKey={data.stop}
      caption={"VRR · Stand " + clock.format(result.fulfilledTimeStamp)}
    >
      {rides.map((ride, index) => {
        const minutes = Math.max(0, Math.ceil((ride.time - now) / 60000));
        return (
          <li key={ride.line + ride.time + index}>
            <div className={styles.time}>
              {clock.format(ride.time)}
              <small>
                {day.format(ride.time) !== day.format(now) ? "Morgen" : ride.live ? "Prognose" : "Fahrplan"}
              </small>
            </div>
            <div>
              <strong>
                {ride.line} · {ride.direction}
              </strong>
              <small>
                {[
                  ride.platform && "Steig " + ride.platform,
                  ride.time !== ride.planned && "Planmäßig " + clock.format(ride.planned),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </div>
            <strong className={ride.cancelled ? styles.cancelled : styles.remaining}>
              {ride.cancelled ? "Fällt aus" : minutes === 0 ? "Jetzt" : "in " + minutes + " Min."}
            </strong>
          </li>
        );
      })}
    </Board>
  );
}
