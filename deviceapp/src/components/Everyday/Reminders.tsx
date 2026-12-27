import { useEffect } from "react";
import { useGlobal } from "../Wrapper/GlobalProvider";
import { notificationBusy, useReminders } from "./useReminders";

// Keep timers alive across menu changes, without preempting an intake or another notice.
export default function EverydayReminders() {
  const { scope, items, update } = useReminders();
  const { activeIntakeTime, globalInfo, setGlobalInfo } = useGlobal();
  useEffect(() => {
    if (globalInfo?.everydayScope && (globalInfo.everydayScope !== scope || activeIntakeTime !== null)) {
      setGlobalInfo((current) => (current === globalInfo ? undefined : current));
      return;
    }
    if (!scope || notificationBusy(globalInfo) || activeIntakeTime !== null || !items.length) return;
    const next = items.slice().sort((a, b) => a.at - b.at)[0];
    const timeout = setTimeout(
      () => {
        if (next.expires <= Date.now()) {
          update(next.key);
          return;
        }
        const dismiss = () => {
          update(next.key);
          setGlobalInfo((current) =>
            current?.everydayScope === scope && current.everydayKey === next.key ? undefined : current,
          );
        };
        setGlobalInfo((current) =>
          notificationBusy(current)
            ? current
            : {
                status: "reminder",
                everydayScope: scope,
                everydayKey: next.key,
                title: next.title,
                sound: "notification.mp3",
                actionLabel: "Verstanden",
                onAction: dismiss,
                onDismiss: dismiss,
              },
        );
      },
      Math.max(0, next.at - Date.now()),
    );
    return () => clearTimeout(timeout);
  }, [scope, items, activeIntakeTime, globalInfo, setGlobalInfo, update]);
  return null;
}
