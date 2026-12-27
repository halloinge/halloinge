import { useState } from "react";
import {
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
} from "@tabler/icons-react";
import { AppIcon, AccessibleButton, ActionGroup } from "@/components/DeviceUI";

export default function Exercise() {
  const [state, setState] = useState<"ready" | "active" | "paused">("ready");
  const active = state === "active";
  return (
    <>
      <ActionGroup ariaLabel="Übung">
        <AccessibleButton
          type="button"
          intent="primary"
          iconReverse
          icon={<AppIcon icon={active ? IconPlayerPauseFilled : IconPlayerPlayFilled} />}
          onClick={() => setState(active ? "paused" : "active")}
        >
          {active ? "Pause" : state === "paused" ? "Weiter" : "Starten"}
        </AccessibleButton>
        <AccessibleButton
          type="button"
          intent="danger"
          iconReverse
          icon={<AppIcon icon={IconPlayerStopFilled} />}
          disabled={state === "ready"}
          onClick={() => setState("ready")}
        >
          Beenden
        </AccessibleButton>
      </ActionGroup>
      <p role="status">
        {active ? "Übung läuft" : state === "paused" ? "Übung pausiert" : "Bereit zum Start"}
      </p>
    </>
  );
}
