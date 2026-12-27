import { z } from "zod";

export const reading = z.object({
  name: z.string().optional(),
  main: z.object({ temp: z.number(), feels_like: z.number().optional() }),
  weather: z.array(z.object({ id: z.number(), description: z.string().optional() })).optional(),
  wind: z.object({ speed: z.number() }).optional(),
  pop: z.number().optional(),
});
export function outfitAdvice(current: z.infer<typeof reading>, next: z.infer<typeof reading>[] = []) {
  const hours = [current, ...next.slice(0, 2)];
  const feels = Math.round(Math.min(...hours.map((hour) => hour.main.feels_like ?? hour.main.temp)));
  const wet = hours.some(
    (hour) => (hour.pop ?? 0) >= 0.4 || hour.weather?.some(({ id }) => id >= 200 && id < 700),
  );
  const wind = hours.some((hour) => (hour.wind?.speed ?? 0) >= 7);
  const clothes =
    feels < 5
      ? "Warme Jacke, Pullover und Schal"
      : feels < 13
        ? "Jacke und Pullover"
        : feels < 20
          ? "Langarmshirt und leichte Jacke"
          : feels < 26
            ? "T-Shirt und leichte Hose"
            : "Luftige Kleidung und Sonnenhut";
  const extra = wet
    ? "Eine Regenjacke und wasserfeste Schuhe mitnehmen."
    : wind
      ? "Draußen ist es windig. Eine winddichte Jacke mitnehmen."
      : feels < 5
        ? "Mütze und Handschuhe einpacken."
        : "Bequeme Schuhe dazu anziehen.";
  return { clothes, extra, wet, wind, feels };
}
