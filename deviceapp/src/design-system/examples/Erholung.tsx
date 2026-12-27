import { useEffect, useState } from "react";
import { AccessibleButton, ScreenState } from "@/components/DeviceUI";

export default function Connection() {
  const [state, setState] = useState<"offline" | "loading" | "success">("offline");
  useEffect(() => {
    if (state !== "loading") return;
    const timer = setTimeout(() => setState("success"), 1500);
    return () => clearTimeout(timer);
  }, [state]);
  if (state === "loading")
    return <ScreenState kind="loading" title="Radio verbindet sich …" />;
  if (state === "success")
    return (
      <ScreenState
        kind="success"
        title="Radio verbunden"
        action={
          <AccessibleButton type="button" onClick={() => setState("offline")}>
            Trennen
          </AccessibleButton>
        }
      />
    );
  return (
    <ScreenState
      kind="offline"
      title="Radio ist offline"
      description="Der Sender bleibt ausgewählt."
      action={
        <AccessibleButton type="button" intent="primary" onClick={() => setState("loading")}>
          Neu verbinden
        </AccessibleButton>
      }
    />
  );
}
