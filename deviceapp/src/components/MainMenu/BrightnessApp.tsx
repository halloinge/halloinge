import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { IconMinus, IconPlus } from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import { AccessibleButton, StatusIndicator, NativeInput } from "@/components/DeviceUI";
import {
  getScreenBrightness,
  setScreenBrightness,
  subscribeToScreenBrightness,
  type BrightnessResult,
} from "@/lib/brightnessControl";
import { useRegisterActiveAppControls } from "../DeviceControl";
import styles from "./brightnessApp.module.scss";

const DEFAULT_BRIGHTNESS = 70;
const MIN_VISIBLE_BRIGHTNESS = 5;

export default function BrightnessApp() {
  const [brightness, setBrightness] = useState<BrightnessResult | null>(null);
  const [draftPercent, setDraftPercent] = useState(DEFAULT_BRIGHTNESS);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeToScreenBrightness((result) => {
      setBrightness(result);
      if (result.percent !== null) setDraftPercent(result.percent);
      setError("");
    });
    void getScreenBrightness().then((result) => {
      if (!active) return;
      setBrightness(result);
      if (result.percent !== null) setDraftPercent(result.percent);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const applyBrightness = useCallback(async (value: number) => {
    const percent = Math.min(100, Math.max(MIN_VISIBLE_BRIGHTNESS, Math.round(value)));
    setDraftPercent(percent);
    setPending(true);
    setError("");
    try {
      const result = await setScreenBrightness(percent);
      setBrightness(result);
      setDraftPercent(result.percent ?? percent);
      return result;
    } catch (applyError) {
      const message =
        applyError instanceof Error
          ? applyError.message
          : "Die Bildschirmhelligkeit konnte nicht geändert werden.";
      setError(message);
      throw applyError;
    } finally {
      setPending(false);
    }
  }, []);

  const changeBrightness = (delta: number) => {
    void applyBrightness(draftPercent + delta).catch(() => undefined);
  };

  useRegisterActiveAppControls({
    id: "brightness",
    label: "Bildschirmhelligkeit",
    next: async () => {
      const result = await applyBrightness(draftPercent + 10);
      return {
        message: `Die Bildschirmhelligkeit beträgt jetzt ${result.percent} Prozent.`,
        state: { percent: result.percent },
      };
    },
    previous: async () => {
      const result = await applyBrightness(draftPercent - 10);
      return {
        message: `Die Bildschirmhelligkeit beträgt jetzt ${result.percent} Prozent.`,
        state: { percent: result.percent },
      };
    },
    actions: [
      {
        id: "set_brightness",
        description:
          "Stellt die Bildschirmhelligkeit auf einen ausdrücklich genannten Wert zwischen 5 und 100 Prozent.",
        parameters: {
          type: "object",
          properties: {
            percent: {
              type: "integer",
              minimum: MIN_VISIBLE_BRIGHTNESS,
              maximum: 100,
            },
          },
          required: ["percent"],
          additionalProperties: false,
        },
        parseArguments: (args) => {
          if (
            typeof args.percent !== "number" ||
            !Number.isInteger(args.percent) ||
            args.percent < MIN_VISIBLE_BRIGHTNESS ||
            args.percent > 100
          ) {
            throw new Error(
              "Die Bildschirmhelligkeit muss zwischen 5 und 100 Prozent liegen.",
            );
          }
          return { percent: args.percent };
        },
        execute: async ({ percent }) => {
          const result = await applyBrightness(Number(percent));
          if (!result.available || result.percent === null) {
            return {
              ok: false as const,
              error: {
                code: "unavailable",
                message:
                  result.message ||
                  "Die Bildschirmhelligkeit ist auf diesem Gerät nicht verfügbar.",
              },
            };
          }
          return {
            message: `Die Bildschirmhelligkeit beträgt jetzt ${result.percent} Prozent.`,
            state: { percent: result.percent },
          };
        },
      },
    ],
    getState: () => ({
      available: brightness?.available === true,
      percent: brightness?.percent ?? null,
      controller: brightness?.controller ?? null,
    }),
  });

  const unavailable = brightness !== null && !brightness.available;
  const atMinimum = brightness?.percent !== null && brightness?.percent !== undefined
    && brightness.percent <= MIN_VISIBLE_BRIGHTNESS;
  const atMaximum = brightness?.percent === 100;

  return (
    <main className={styles.brightnessApp} aria-label="Bildschirmhelligkeit">
      <section className={styles.panel}>
        {unavailable ? (
          <p className={styles.unavailable} role="status">
            Hier nicht einstellbar.
          </p>
        ) : brightness === null ? (
          <StatusIndicator kind="loading" announce>Wird geladen …</StatusIndicator>
        ) : (
          <div className={styles.rangeRow}>
              <div className={styles.endpoint}>
                <img className={styles.illustration} src="/brightness-illustrations/moon.png" alt="" draggable={false} />
                <AccessibleButton
                  className={styles.adjustButton}
                  type="button"
                  aria-label={atMinimum ? "Dunkler geht nicht" : "Bildschirm dunkler"}
                  busy={pending}
                  disabled={brightness === null || atMinimum}
                  role="previous"
                  onClick={() => changeBrightness(-10)}
                  icon={atMinimum ? undefined : <AppIcon icon={IconMinus} />}
                  iconReverse
                >
                  {atMinimum ? <span>Dunkler<br />geht nicht</span> : "Dunkler"}
                </AccessibleButton>
              </div>
              <label className={styles.slider} style={{
                "--brightness-fill": `${((draftPercent - MIN_VISIBLE_BRIGHTNESS) / (100 - MIN_VISIBLE_BRIGHTNESS)) * 100}%`,
              } as CSSProperties}>
                <span className={styles.sliderLabel}>Helligkeit</span>
                <NativeInput
                  type="range"
                  aria-label="Helligkeit"
                  min={MIN_VISIBLE_BRIGHTNESS}
                  max="100"
                  step="1"
                  value={draftPercent}
                  disabled={pending || brightness === null}
                  onChange={(event) => {
                    setDraftPercent(Number(event.currentTarget.value));
                    setError("");
                  }}
                  onPointerUp={(event) =>
                    void applyBrightness(Number(event.currentTarget.value)).catch(() => undefined)
                  }
                  onKeyUp={(event) => {
                    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(event.key)) {
                      void applyBrightness(Number(event.currentTarget.value)).catch(() => undefined);
                    }
                  }}
                />
              </label>
              <div className={styles.endpoint}>
                <img className={styles.illustration} src="/brightness-illustrations/sun.png" alt="" draggable={false} />
                <AccessibleButton
                  className={styles.adjustButton}
                  type="button"
                  aria-label={atMaximum ? "Heller geht nicht" : "Bildschirm heller"}
                  busy={pending}
                  disabled={brightness === null || atMaximum}
                  role="next"
                  onClick={() => changeBrightness(10)}
                  icon={atMaximum ? undefined : <AppIcon icon={IconPlus} />}
                  iconReverse
                >
                  {atMaximum ? <span>Heller<br />geht nicht</span> : "Heller"}
                </AccessibleButton>
              </div>
          </div>
        )}

        {error ? (
          <StatusIndicator kind="error" announce className={styles.error}>
            {error}
          </StatusIndicator>
        ) : null}
      </section>
    </main>
  );
}
