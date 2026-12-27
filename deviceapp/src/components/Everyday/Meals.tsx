import { useGetMealsQuery } from "@/store/everydayApi";
import { Board, State } from "./Shared";
import { clock, day, useNow, weekday } from "./time";
import styles from "./everyday.module.scss";

export default function Meals({ onReturn }: { onReturn: () => void }) {
  const result = useGetMealsQuery(undefined, { pollingInterval: 300000 });
  const today = day.format(useNow(60000));
  const data = result.currentData;
  const meals = data?.meals.filter((meal) => meal.date >= today);
  if (!data?.facility || !meals?.length || result.isError) {
    return (
      <State
        query={result}
        onReturn={onReturn}
        empty={data?.facility ? "Noch keine Mahlzeiten angekündigt." : "Noch kein Speiseplan verbunden."}
        hint={data?.facility || "Ihre Einrichtung lässt sich in der Companion App verbinden."}
      />
    );
  }
  return (
    <Board
      id="meal_plan"
      title={data.facility}
      onReturn={onReturn}
      contentKey={today + data.facility}
      caption={"Speiseplan · Stand " + clock.format(result.fulfilledTimeStamp)}
    >
      {meals.map((meal, index) => (
        <li key={meal.date + index} className={styles.meal}>
          <div className={styles.time}>
            {meal.date === today ? "Heute" : weekday.format(Date.parse(meal.date))}
            {meal.time && <small>{clock.format(meal.time)} Uhr</small>}
          </div>
          <div>
            <strong>{meal.title}</strong>
            {meal.location && <small>{meal.location}</small>}
          </div>
        </li>
      ))}
    </Board>
  );
}
