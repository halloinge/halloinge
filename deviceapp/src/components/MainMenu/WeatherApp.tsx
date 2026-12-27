import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  IconDroplet,
  IconEye,
  IconGauge,
  IconMapPin,
  IconRotateClockwise,
  IconSunHigh,
  IconTemperature,
  IconWind,
} from "@tabler/icons-react";
import { AppIcon, AccessibleButton, ContentNavigation } from "@/components/DeviceUI";
import { useRegisterActiveAppControls } from "../DeviceControl";
import { runtimeConfig } from "@/lib/runtimeConfig";
import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";
import styles from "./weatherApp.module.scss";

type WeatherCondition = {
  id?: number;
  main?: string;
  description?: string;
  icon?: string;
};

type WeatherEntry = {
  dt: number;
  main: {
    temp: number;
    temp_min?: number;
    temp_max?: number;
    feels_like?: number;
    humidity?: number;
    pressure?: number;
  };
  weather?: WeatherCondition[];
  wind?: { speed?: number; gust?: number; deg?: number };
  pop?: number;
  rain?: { "3h"?: number };
  snow?: { "3h"?: number };
  visibility?: number;
};

type CurrentWeather = WeatherEntry & {
  name?: string;
  timezone?: number;
  sys?: { country?: string; sunrise?: number; sunset?: number };
};

type ForecastWeather = {
  list?: WeatherEntry[];
  city?: { name?: string; country?: string; timezone?: number };
};

type DailyForecast = {
  key: string;
  dt: number;
  min: number;
  max: number;
  condition?: WeatherCondition;
  entries: WeatherEntry[];
  precipitation: number;
};

const DEFAULT_LOCATION = runtimeConfig.weatherLocation.trim() || "Leipzig";
const LOCATION_STORAGE_KEY = "avatarmediki.weather.location";
const WEATHER_SLIDE_COUNT = 4;
const WEATHER_SLIDE_TITLES = ["Aktuell", "Stunden", "Tage", "Details"];

function meteoconName(condition: WeatherCondition | undefined) {
  const id = Number(condition?.id || 0);
  const isNight = condition?.icon?.endsWith("n") ?? false;

  if (id >= 200 && id < 300) return "thunderstorms";
  if ((id >= 300 && id < 600) || condition?.main === "Rain") return "rain";
  if (id >= 600 && id < 700) return "snow";
  if (id >= 700 && id < 800) return "fog";
  if (id === 800 || condition?.main === "Clear") {
    return isNight ? "clear-night" : "clear-day";
  }
  if (id === 801 || id === 802) {
    return isNight ? "partly-cloudy-night" : "partly-cloudy-day";
  }
  if (id === 804) return "overcast";
  return "cloudy";
}

function WeatherIllustration({
  condition,
  name,
  className,
}: {
  condition?: WeatherCondition;
  name?: string;
  className?: string;
}) {
  return (
    <img
      src={`/weather-illustrations/v1/${(
        name || meteoconName(condition)
      ).replace("overcast", "cloudy")}.png`}
      alt={condition?.description || ""}
      width={160}
      height={160}
      className={className}
    />
  );
}

function locationDate(unixSeconds: number, timezoneOffset: number) {
  return new Date((unixSeconds + timezoneOffset) * 1000);
}

function formatAtLocation(
  unixSeconds: number,
  timezoneOffset: number,
  options: Intl.DateTimeFormatOptions
) {
  return new Intl.DateTimeFormat("de-DE", {
    ...options,
    timeZone: "UTC",
  }).format(locationDate(unixSeconds, timezoneOffset));
}

function localDayKey(unixSeconds: number, timezoneOffset: number) {
  return locationDate(unixSeconds, timezoneOffset).toISOString().slice(0, 10);
}

function dailyForecasts(entries: WeatherEntry[], timezoneOffset: number) {
  const groups = new Map<string, WeatherEntry[]>();

  entries.forEach((entry) => {
    const key = localDayKey(entry.dt, timezoneOffset);
    groups.set(key, [...(groups.get(key) || []), entry]);
  });

  return Array.from(groups.entries())
    .slice(0, 5)
    .map(([key, values]): DailyForecast => {
      const temperatures = values.flatMap((entry) => [
        entry.main.temp_min ?? entry.main.temp,
        entry.main.temp_max ?? entry.main.temp,
      ]);
      const representative = values.reduce((closest, entry) => {
        const hour = locationDate(entry.dt, timezoneOffset).getUTCHours();
        const closestHour = locationDate(
          closest.dt,
          timezoneOffset
        ).getUTCHours();
        return Math.abs(hour - 12) < Math.abs(closestHour - 12)
          ? entry
          : closest;
      }, values[0]);

      return {
        key,
        dt: representative.dt,
        min: Math.min(...temperatures),
        max: Math.max(...temperatures),
        condition: representative.weather?.[0],
        entries: values,
        precipitation: Math.max(...values.map((entry) => entry.pop || 0)),
      };
    });
}

function precipitationPercent(entry: WeatherEntry | undefined) {
  return Math.round((entry?.pop || 0) * 100);
}

function weatherSummary(entries: WeatherEntry[], condition?: WeatherCondition) {
  const nextEntries = entries.slice(0, 4);
  const peakRain = Math.max(0, ...nextEntries.map((entry) => entry.pop || 0));
  const temperatures = nextEntries.map((entry) => entry.main.temp);
  const trend =
    temperatures.length > 1
      ? temperatures[temperatures.length - 1] - temperatures[0]
      : 0;

  if (peakRain >= 0.7)
    return "In den nächsten Stunden ist Regen wahrscheinlich.";
  if (peakRain >= 0.3) return "Später sind einzelne Schauer möglich.";
  if (trend >= 3) return "Im Tagesverlauf wird es deutlich wärmer.";
  if (trend <= -3) return "Im Tagesverlauf wird es spürbar kühler.";
  return `${
    condition?.description || "Ruhiges Wetter"
  } in den nächsten Stunden.`;
}

function hasWeatherReading(entry: WeatherEntry) {
  return Number.isFinite(entry?.main?.temp) && Number.isFinite(entry?.dt) &&
    Number.isFinite(new Date(entry.dt * 1000).getTime());
}

async function responseJson<T>(response: Response): Promise<T> {
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(
      data.error || `Wetterdienst antwortet mit ${response.status}`
    );
  }
  return data;
}

export default function WeatherApp() {
  const { data: deviceSettings } = useGetDeviceSettingsQuery();
  const [current, setCurrent] = useState<CurrentWeather | null>(null);
  const [forecast, setForecast] = useState<ForecastWeather | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [reloadSignal, setReloadSignal] = useState(0);
  const [slideIndex, setSlideIndex] = useState(0);
  const [location, setLocation] = useState(DEFAULT_LOCATION);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const slideIndexRef = useRef(0);

  const weatherPageState = useCallback(
    (index = slideIndexRef.current) => ({
      location,
      status: loading ? "loading" : error ? "error" : "ready",
      error: error || null,
      pageNumber: index + 1,
      pageCount: WEATHER_SLIDE_COUNT,
      pageTitle: WEATHER_SLIDE_TITLES[index],
      temperatureC: current ? Math.round(current.main.temp) : null,
      feelsLikeC:
        typeof current?.main.feels_like === "number"
          ? Math.round(current.main.feels_like)
          : null,
      description: current?.weather?.[0]?.description || null,
      humidityPercent: current?.main.humidity ?? null,
      windKmh:
        typeof current?.wind?.speed === "number"
          ? Math.round(current.wind.speed * 3.6)
          : null,
      hasPrevious: index > 0,
      hasNext: index < WEATHER_SLIDE_COUNT - 1,
    }),
    [current, error, loading, location]
  );

  const showPreviousWeatherPage = useCallback(() => {
    if (!current) {
      return {
        ok: false as const,
        error: {
          code: "unavailable",
          message: loading
            ? "Die Wetterdaten werden noch geladen."
            : error || "Die Wetterdaten sind gerade nicht verfügbar.",
        },
      };
    }
    const previousIndex = slideIndexRef.current;
    const nextIndex = Math.max(0, previousIndex - 1);
    slideIndexRef.current = nextIndex;
    setSlideIndex(nextIndex);

    return {
      message:
        nextIndex === previousIndex
          ? `Die erste Wetterseite „${WEATHER_SLIDE_TITLES[nextIndex]}“ wird bereits angezeigt.`
          : `Die vorherige Wetterseite „${WEATHER_SLIDE_TITLES[nextIndex]}“ wird jetzt angezeigt.`,
      state: weatherPageState(nextIndex),
    };
  }, [current, error, loading, weatherPageState]);

  const showNextWeatherPage = useCallback(() => {
    if (!current) {
      return {
        ok: false as const,
        error: {
          code: "unavailable",
          message: loading
            ? "Die Wetterdaten werden noch geladen."
            : error || "Die Wetterdaten sind gerade nicht verfügbar.",
        },
      };
    }
    const previousIndex = slideIndexRef.current;
    const nextIndex = Math.min(WEATHER_SLIDE_COUNT - 1, previousIndex + 1);
    slideIndexRef.current = nextIndex;
    setSlideIndex(nextIndex);

    return {
      message:
        nextIndex === previousIndex
          ? `Die letzte Wetterseite „${WEATHER_SLIDE_TITLES[nextIndex]}“ wird bereits angezeigt.`
          : `Die nächste Wetterseite „${WEATHER_SLIDE_TITLES[nextIndex]}“ wird jetzt angezeigt.`,
      state: weatherPageState(nextIndex),
    };
  }, [current, error, loading, weatherPageState]);

  const showWeatherSection = useCallback(
    ({ section }: Record<string, unknown>) => {
      const nextIndex = WEATHER_SLIDE_TITLES.findIndex(
        (title) => title === section
      );
      if (nextIndex < 0) {
        return {
          ok: false as const,
          error: {
            code: "not_found",
            message: "Diese Wetterseite ist nicht verfügbar.",
          },
        };
      }
      slideIndexRef.current = nextIndex;
      setSlideIndex(nextIndex);
      return {
        message: `Die Wetterseite „${WEATHER_SLIDE_TITLES[nextIndex]}“ wird jetzt angezeigt.`,
        state: weatherPageState(nextIndex),
      };
    },
    [weatherPageState]
  );

  const refreshWeather = useCallback(() => {
    setLoading(true);
    setError("");
    setReloadSignal((value) => value + 1);
    return {
      message: `Die Wetterdaten für ${location} werden aktualisiert.`,
      state: { ...weatherPageState(), status: "loading", error: null },
    };
  }, [location, weatherPageState]);

  useRegisterActiveAppControls({
    id: "weather",
    label: "Wetter",
    next: showNextWeatherPage,
    previous: showPreviousWeatherPage,
    actions: [
      {
        id: "show_section",
        description:
          "Zeigt eine bestimmte sichtbare Wetterseite: Aktuell, Stunden, Tage oder Details.",
        parameters: {
          type: "object",
          properties: {
            section: {
              type: "string",
              enum: WEATHER_SLIDE_TITLES,
              description: "Name der Wetterseite.",
            },
          },
          required: ["section"],
          additionalProperties: false,
        },
        parseArguments: (args) => {
          if (
            typeof args.section !== "string" ||
            !WEATHER_SLIDE_TITLES.includes(args.section)
          ) {
            throw new Error("Die Wetterseite ist nicht gültig.");
          }
          return { section: args.section };
        },
        execute: showWeatherSection,
      },
      {
        id: "refresh",
        description: "Aktualisiert die Wetterdaten des sichtbaren Ortes.",
        execute: refreshWeather,
      },
    ],
    getState: weatherPageState,
    getNavigation: () => {
      const index = slideIndexRef.current;
      return {
        kind: "page",
        current: index + 1,
        total: WEATHER_SLIDE_COUNT,
        currentLabel: WEATHER_SLIDE_TITLES[index],
        previousLabel: WEATHER_SLIDE_TITLES[index - 1] || null,
        nextLabel: WEATHER_SLIDE_TITLES[index + 1] || null,
        hasPrevious: index > 0,
        hasNext: index < WEATHER_SLIDE_COUNT - 1,
      };
    },
  });

  useEffect(() => {
    try {
      const storedLocation = window.localStorage.getItem(LOCATION_STORAGE_KEY);
      if (storedLocation?.trim()) {
        setLocation(storedLocation.trim());
      }
    } catch {
      // Remote updates still arrive through the device settings API.
    }
  }, []);

  useEffect(() => {
    const configuredLocation = deviceSettings?.weather.location?.trim();
    if (!configuredLocation) return;
    setLocation(configuredLocation);
    try {
      window.localStorage.setItem(LOCATION_STORAGE_KEY, configuredLocation);
    } catch {
      // The in-memory RTK Query snapshot remains available for this session.
    }
  }, [deviceSettings?.weather.location]);

  useEffect(() => {
    const controller = new AbortController();

    const load = async () => {
      try {
        setError("");
        const baseParams = new URLSearchParams({
          location,
          language: "de",
        });
        const forecastParams = new URLSearchParams(baseParams);
        forecastParams.set("kind", "forecast");

        const [currentResponse, forecastResponse] = await Promise.all([
          fetch(`/api/weather?${baseParams}`, {
            cache: "no-store",
            signal: controller.signal,
          }),
          fetch(`/api/weather?${forecastParams}`, {
            cache: "no-store",
            signal: controller.signal,
          }),
        ]);
        const [currentData, forecastData] = await Promise.all([
          responseJson<CurrentWeather>(currentResponse),
          responseJson<ForecastWeather>(forecastResponse),
        ]);
        if (!hasWeatherReading(currentData)) {
          throw new Error("Der Wetterdienst hat keine gültigen Messwerte geliefert.");
        }
        setCurrent(currentData);
        setForecast({
          city: forecastData?.city,
          list: Array.isArray(forecastData?.list) ? forecastData.list.filter(hasWeatherReading) : [],
        });
        const canonicalLocation = currentData.name?.trim() || location;
        try {
          window.localStorage.setItem(LOCATION_STORAGE_KEY, canonicalLocation);
        } catch {
          // Remote updates still arrive through the device settings API.
        }
      } catch (loadError) {
        if (controller.signal.aborted) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Das Wetter konnte nicht geladen werden."
        );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    void load();
    const interval = window.setInterval(load, 30 * 60 * 1000);

    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [location, reloadSignal]);

  const timezoneOffset = current?.timezone ?? forecast?.city?.timezone ?? 0;
  const forecastEntries = useMemo(
    () =>
      (forecast?.list || []).filter((entry) => entry.dt >= (current?.dt || 0)),
    [current?.dt, forecast?.list]
  );
  const forecastDays = useMemo(
    () => (current ? dailyForecasts(forecast?.list || [], timezoneOffset) : []),
    [current, forecast?.list, timezoneOffset]
  );

  if (loading && !current) {
    return (
      <main className={styles.weatherState} aria-live="polite">
        <WeatherIllustration name="partly-cloudy-day" />
        <h1>Wetter wird geladen …</h1>
      </main>
    );
  }

  if (!current) {
    return (
      <main className={styles.weatherState} aria-live="polite">
        <WeatherIllustration name="rain" />
        <h1>Wetter nicht verfügbar</h1>
        <p>{error || "Es wurden keine Wetterdaten empfangen."}</p>
        <AccessibleButton
          type="button"
          onClick={() => setReloadSignal((value) => value + 1)}
        >
          <AppIcon icon={IconRotateClockwise} />
          Erneut versuchen
        </AccessibleButton>
      </main>
    );
  }

  const todayKey = localDayKey(current.dt, timezoneOffset);
  const hourlyEntries = forecastEntries.slice(0, 8);
  const displayedWeather = current;
  const displayedDt = displayedWeather.dt;
  const condition = displayedWeather.weather?.[0];
  const locationName = current.name || forecast?.city?.name || DEFAULT_LOCATION;
  const summary = weatherSummary(forecastEntries, condition);

  const startSwipe = (event: ReactPointerEvent<HTMLElement>) => {
    swipeStart.current = { x: event.clientX, y: event.clientY };
  };

  const finishSwipe = (event: ReactPointerEvent<HTMLElement>) => {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start) return;

    const horizontalDistance = event.clientX - start.x;
    const verticalDistance = event.clientY - start.y;
    if (
      Math.abs(horizontalDistance) < 80 ||
      Math.abs(horizontalDistance) < Math.abs(verticalDistance) * 1.25
    ) {
      return;
    }

    event.preventDefault();
    if (horizontalDistance < 0) {
      showNextWeatherPage();
    } else {
      showPreviousWeatherPage();
    }
  };

  return (
    <main
      className={styles.weatherApp}
      onPointerDown={startSwipe}
      onPointerUp={finishSwipe}
      onPointerCancel={() => {
        swipeStart.current = null;
      }}
      aria-label="Wettervorhersage"
    >
      <div key={slideIndex} className={styles.weatherSlide} aria-live="polite">
        {slideIndex === 0 ? (
          <section className={styles.weatherSlideCurrent}>
            <div className={styles.weatherLocation}>
              <h1 className={styles.locationName}>
                <AppIcon icon={IconMapPin} />
                {locationName}
              </h1>
              <time dateTime={new Date(displayedDt * 1000).toISOString()}>
                {formatAtLocation(displayedDt, timezoneOffset, {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                })}
              </time>
            </div>
            <div className={styles.heroIllustration}>
              <WeatherIllustration condition={condition} />
            </div>
            <div className={styles.currentCondition}>
              <span className={styles.currentLabel}>Jetzt</span>
              <strong>{Math.round(displayedWeather.main.temp)}°</strong>
              <p className={styles.weatherDescription}>
                {condition?.description || "Aktuelles Wetter"}
              </p>
              <p className={styles.feelsLike}>
                Gefühlt{" "}
                {Math.round(
                  displayedWeather.main.feels_like ?? displayedWeather.main.temp
                )}
                °
              </p>
            </div>
            <p className={styles.weatherSummary}>{summary}</p>
          </section>
        ) : null}

        {slideIndex === 1 ? (
          <section className={styles.weatherSlideContent}>
            <header className={styles.slideHeader}>
              <small>{locationName} · alle 3 Stunden</small>
              <h2>Nächste 24 Stunden</h2>
            </header>
            <ol className={styles.hourlyForecast}>
              {hourlyEntries.map((entry) => (
                <li key={entry.dt}>
                  <article className={styles.hourlyItem}>
                    <time dateTime={new Date(entry.dt * 1000).toISOString()}>
                      {formatAtLocation(entry.dt, timezoneOffset, {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </time>
                    <WeatherIllustration condition={entry.weather?.[0]} />
                    <strong>{Math.round(entry.main.temp)}°</strong>
                    <span className={styles.rainChance}>
                      Regenrisiko {precipitationPercent(entry)} %
                    </span>
                  </article>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        {slideIndex === 2 ? (
          <section className={styles.weatherSlideContent}>
            <header className={styles.slideHeader}>
              <small>{locationName}</small>
              <h2>Die nächsten Tage</h2>
            </header>
            <ol className={styles.dailyForecast}>
              {forecastDays.map((day) => (
                <li key={day.key}>
                  <article className={styles.dailyDay}>
                    <time dateTime={day.key}>
                      {day.key === todayKey
                        ? "Heute"
                        : formatAtLocation(day.dt, timezoneOffset, {
                            weekday: "long",
                          })}
                    </time>
                    <WeatherIllustration condition={day.condition} />
                    <span className={styles.dailyRain}>
                      <small>Regenrisiko</small>
                      <strong>{Math.round(day.precipitation * 100)} %</strong>
                    </span>
                    <div className={styles.dailyTemperatures}>
                      <span>
                        <small>Tiefst</small>
                        <strong>{Math.round(day.min)}°</strong>
                      </span>
                      <span>
                        <small>Höchst</small>
                        <strong>{Math.round(day.max)}°</strong>
                      </span>
                    </div>
                  </article>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        {slideIndex === 3 ? (
          <section className={styles.weatherSlideContent}>
            <header className={styles.slideHeader}>
              <small>{locationName} · aktuell</small>
              <h2>Weitere Details</h2>
            </header>
            <div className={styles.weatherDetailGrid}>
              <article>
                <AppIcon icon={IconTemperature} />
                <small>Gefühlt</small>
                <strong>
                  {Math.round(
                    displayedWeather.main.feels_like ??
                      displayedWeather.main.temp
                  )}
                  °
                </strong>
              </article>
              <article>
                <AppIcon icon={IconDroplet} />
                <small>Luftfeuchte</small>
                <strong>
                  {Math.round(displayedWeather.main.humidity || 0)} %
                </strong>
              </article>
              <article>
                <AppIcon icon={IconWind} />
                <small>Wind</small>
                <strong>
                  {Math.round((displayedWeather.wind?.speed || 0) * 3.6)} km/h
                </strong>
              </article>
              <article>
                <AppIcon icon={IconDroplet} />
                <small>Regenmenge · letzte 3 Std.</small>
                <strong>
                  {typeof displayedWeather.rain?.["3h"] === "number"
                    ? `${displayedWeather.rain["3h"].toLocaleString(
                        "de-DE"
                      )} mm`
                    : "–"}
                </strong>
              </article>
              <article>
                <AppIcon icon={IconGauge} />
                <small>Luftdruck</small>
                <strong>
                  {Math.round(displayedWeather.main.pressure || 0)} hPa
                </strong>
              </article>
              <article>
                <AppIcon icon={IconEye} />
                <small>Sichtweite</small>
                <strong>
                  {Math.round((displayedWeather.visibility || 0) / 1000)} km
                </strong>
              </article>
              <article>
                <AppIcon icon={IconWind} />
                <small>Windböen</small>
                <strong>
                  {Math.round((displayedWeather.wind?.gust || 0) * 3.6)} km/h
                </strong>
              </article>
              <article>
                <AppIcon icon={IconSunHigh} />
                <small>Sonnenaufgang · Sonnenuntergang</small>
                <strong>
                  {current.sys?.sunrise
                    ? formatAtLocation(current.sys.sunrise, timezoneOffset, {
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : "–"}
                  {" · "}
                  {current.sys?.sunset
                    ? formatAtLocation(current.sys.sunset, timezoneOffset, {
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : "–"}
                </strong>
              </article>
            </div>
          </section>
        ) : null}
      </div>

      <ContentNavigation
        alwaysVisible
        ariaLabel="Wetterseiten"
        onPrevious={showPreviousWeatherPage}
        onNext={showNextWeatherPage}
        previousDisabled={slideIndex === 0}
        nextDisabled={slideIndex === WEATHER_SLIDE_COUNT - 1}
        status={
          <>
            <strong>{WEATHER_SLIDE_TITLES[slideIndex]}</strong>
            <span>
              {slideIndex + 1} von {WEATHER_SLIDE_COUNT}
            </span>
          </>
        }
        statusAriaLabel={`${WEATHER_SLIDE_TITLES[slideIndex]}, Seite ${
          slideIndex + 1
        } von ${WEATHER_SLIDE_COUNT}`}
      />

      {error ? (
        <div className={styles.weatherInlineError} role="status">
          <span>{error}</span>
          <AccessibleButton
            type="button"
            role="enter"
            onClick={() => setReloadSignal((value) => value + 1)}
          >
            Erneut versuchen
          </AccessibleButton>
        </div>
      ) : null}
    </main>
  );
}
