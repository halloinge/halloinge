import { useState } from "react";
import { Actions, CallButton } from "ui";

export default function IncomingCall() {
  const [phase, setPhase] = useState<"incoming" | "active" | "ended">("incoming");
  const [muted, setMuted] = useState(false);
  return (
    <div className="grid w-full max-w-lg justify-items-center gap-5 rounded-panel bg-[#111c2c] p-6 text-center text-white">
      <strong role="status" className="text-xl">
        {phase === "incoming"
          ? "Anna ruft an"
          : phase === "active"
            ? "Im Gespräch mit Anna"
            : "Gespräch beendet"}
      </strong>
      <Actions className="justify-center">
        {phase === "incoming" && (
          <CallButton intent="accept" onClick={() => setPhase("active")}>
            Annehmen
          </CallButton>
        )}
        {phase === "active" && (
          <CallButton intent="tool" aria-pressed={muted} onClick={() => setMuted(!muted)}>
            {muted ? "Mikrofon aus" : "Mikrofon an"}
          </CallButton>
        )}
        {phase !== "ended" ? (
          <CallButton intent="end" onClick={() => setPhase("ended")}>
            {phase === "incoming" ? "Ablehnen" : "Auflegen"}
          </CallButton>
        ) : (
          <CallButton
            intent="retry"
            onClick={() => {
              setMuted(false);
              setPhase("incoming");
            }}
          >
            Erneut simulieren
          </CallButton>
        )}
      </Actions>
    </div>
  );
}
