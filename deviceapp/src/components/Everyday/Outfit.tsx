import { useEffect, useState } from "react";
import { z } from "zod";
import { runtimeConfig } from "@/lib/runtimeConfig";
import { pairedDeviceHeaders } from "@/lib/devicePairing";
import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";
import { PatientScreen, ScreenTitle } from "@/components/DeviceUI";
import { State } from "./Shared";
import { outfitAdvice, reading } from "./outfitAdvice";
import styles from "./everyday.module.scss";

type Suggestion = ReturnType<typeof outfitAdvice> & {
  place: string;
  temperature: number;
  forecast: boolean;
  sky?: string;
};

export default function Outfit({ onReturn }: { onReturn: () => void }) {
  const settings = useGetDeviceSettingsQuery();
  const location = settings.data?.weather.location?.trim() || runtimeConfig.weatherLocation.trim() || "Leipzig";
  const [suggestion, setSuggestion] = useState<Suggestion>();
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (settings.isLoading) return;
    const controller = new AbortController();
    const load = async (forecast = false) => {
      const params = new URLSearchParams({ location, language: "de" });
      if (forecast) params.set("kind", "forecast");
      const response = await fetch("/api/weather?" + params, {
        headers: pairedDeviceHeaders(),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Weather unavailable");
      return response.json();
    };
    setFailed(false);
    setSuggestion(undefined);
    Promise.all([
      load().then((data) => reading.parse(data)),
      load(true)
        .then((data) => z.array(reading).parse(data.list))
        .catch(() => []),
    ])
      .then(([current, next]) => {
        if (!controller.signal.aborted)
          setSuggestion({
            ...outfitAdvice(current, next),
            temperature: Math.round(current.main.temp),
            place: current.name || location,
            forecast: next.length > 0,
            sky: current.weather?.[0]?.description,
          });
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    const timer = setTimeout(() => setReload((value) => value + 1), 900000);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [location, settings.isLoading, reload]);

  if (!suggestion)
    return (
      <State
        onReturn={onReturn}
        empty="Kein Wetter verfügbar."
        query={{ isError: failed, isFetching: !failed, refetch: () => setReload((value) => value + 1) }}
      />
    );
  const { place, temperature, sky, forecast, clothes, extra, wet, feels } = suggestion;
  return (
    <PatientScreen ariaLabel="Kleidung für draußen" onReturn={onReturn} centered>
      <div className={styles.detail}>
        <img
          alt=""
          src={
            wet
              ? "/weather-illustrations/v1/rain.png"
              : feels < 13
                ? "/everyday/jacket.svg"
                : "/menu-icons/familiar-v1/outfit.png"
          }
        />
        <div>
          <p className={styles.accent}>
            {place} · {temperature} °C{sky && " · " + sky}
          </p>
          <ScreenTitle>{clothes}</ScreenTitle>
          <p>{extra}</p>
          <small>
            {forecast ? "In den nächsten Stunden gefühlt mindestens " : "Jetzt gefühlt "}
            {feels} °C
          </small>
        </div>
      </div>
    </PatientScreen>
  );
}
