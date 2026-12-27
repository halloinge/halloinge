import { useEffect, useState } from "react";
import { AccessibleButton, StatusIndicator } from "@/components/DeviceUI";

export default function Favorite() {
  const [state, setState] = useState<"ready" | "saving" | "saved">("ready");
  useEffect(() => {
    if (state !== "saving") return;
    const timer = setTimeout(() => setState("saved"), 1500);
    return () => clearTimeout(timer);
  }, [state]);
  if (state === "saved")
    return (
      <>
        <StatusIndicator announce kind="success">
          Foto gemerkt
        </StatusIndicator>
        <AccessibleButton type="button" onClick={() => setState("ready")}>
          Rückgängig
        </AccessibleButton>
      </>
    );
  return (
    <AccessibleButton
      type="button"
      intent="confirm"
      busy={state === "saving"}
      busyLabel="Speichere …"
      onClick={() => setState("saving")}
    >
      Foto merken
    </AccessibleButton>
  );
}
