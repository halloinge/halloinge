import { AppIcon, Button } from "@/components/DeviceUI";
import React from "react";
import {
  IconAlertTriangle,
  IconBellOff,
  IconBrain,
  IconCheck,
  IconClock,
  IconDoorExit,
  IconLoader2,
  IconMessages,
  IconMicrophone,
  IconStopwatch,
} from "@tabler/icons-react";
import styles from "./scenarioStatusList.module.scss";

type Props = {
  items: string[];
  onSkipStatus?: (item: string) => void;
};

type StatusVisual = {
  icon: any;
  color: string;
  isRunning: boolean;
};

function isWaitingForIntakeTime(item: string) {
  return item.toLowerCase().includes("waiting for intake time");
}

function isWaitingForDispenserOpening(item: string) {
  return item.toLowerCase().includes("waiting for dispenser opening");
}

function isDelayedScenarioStart(item: string) {
  return item.toLowerCase().startsWith("scenario starts in ");
}

function isSkippableStatus(item: string) {
  return (
    isWaitingForIntakeTime(item) ||
    isWaitingForDispenserOpening(item) ||
    isDelayedScenarioStart(item)
  );
}

function getStatusVisual(item: string, isLatest: boolean): StatusVisual {
  const lower = item.toLowerCase();

  if (isDelayedScenarioStart(item)) {
    return { icon: IconStopwatch, color: "#f2994a", isRunning: isLatest };
  }
  if (lower.includes("update intake time")) {
    return { icon: IconClock, color: "#2f80ed", isRunning: false };
  }
  if (isWaitingForIntakeTime(item)) {
    return { icon: IconStopwatch, color: "#f2994a", isRunning: false };
  }
  if (lower.includes("waiting for dispenser opening")) {
    return { icon: IconDoorExit, color: "#f2c94c", isRunning: false };
  }
  if (lower.includes("recording")) {
    return { icon: IconMicrophone, color: "#eb5757", isRunning: isLatest };
  }
  if (lower.includes("yolo")) {
    return { icon: IconLoader2, color: "#56ccf2", isRunning: isLatest };
  }
  if (lower.includes("deep ai")) {
    return { icon: IconBrain, color: "#6fcf97", isRunning: isLatest };
  }
  if (lower.includes("chat running")) {
    return { icon: IconMessages, color: "#bb6bd9", isRunning: isLatest };
  }
  if (lower.includes("chat finished")) {
    return { icon: IconCheck, color: "#27ae60", isRunning: false };
  }
  if (lower.includes("no fall detected")) {
    return { icon: IconCheck, color: "#27ae60", isRunning: false };
  }
  if (lower.includes("fall detected")) {
    return { icon: IconAlertTriangle, color: "#eb5757", isRunning: false };
  }
  if (lower.includes("above 50%") || lower.includes("finish")) {
    return { icon: IconCheck, color: "#27ae60", isRunning: false };
  }
  if (lower.includes("below 50%")) {
    return { icon: IconBellOff, color: "#f2994a", isRunning: false };
  }

  return { icon: IconClock, color: "#4f4f4f", isRunning: false };
}

export default function ScenarioStatusList({ items, onSkipStatus }: Props) {
  if (!items.length) {
    return (
      <div className={styles.emptyState}>
        Noch keine Szenario-Statusmeldungen.
      </div>
    );
  }

  return (
    <ol className={styles.list}>
      {items.map((item, idx) => {
        const isLatest = idx === items.length - 1;
        const visual = getStatusVisual(item, isLatest);
        const displayIcon = visual.isRunning ? IconLoader2 : visual.icon;
        const showSkipButton =
          isLatest && isSkippableStatus(item) && onSkipStatus;

        return (
          <li
            key={`${item}-${idx}`}
            className={`${styles.item} ${isLatest ? styles.latest : ""}`}
          >
            <span className={styles.index}>{idx + 1}</span>
            <span className={styles.icon} style={{ color: visual.color }}>
              <AppIcon icon={displayIcon} spin={visual.isRunning} />
            </span>
            <div className={styles.content}>
              <span className={styles.text}>{item}</span>
              {showSkipButton ? (
                <Button kind="secondary"
                  type="button"
                  className={styles.skipButton}
                  onClick={() => onSkipStatus(item)}
                >
                  Wartezeit überspringen
                </Button>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
