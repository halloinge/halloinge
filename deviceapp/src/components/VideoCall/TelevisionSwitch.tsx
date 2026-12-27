import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Button, SettingsGroup } from "@/components/DeviceUI";

const TvTrial = createContext<{ busy: boolean; change: (active: boolean) => void } | null>(null);

// Calls and the installation test share one owner. A test ending during an
// incoming call must never tell the TV to switch away from that call.
export function TelevisionSwitch({ calling, busy, children }: {
  calling: boolean; busy: boolean; children: ReactNode;
}) {
  const [testing, change] = useState(false);
  const show = calling || (!busy && testing);
  useEffect(() => {
    const tv = window.avatarmedikiShell?.tv;
    if (!tv || !show) return;
    void tv.setCallActive(true).catch(() => console.warn("TV-Umschaltung fehlgeschlagen."));
    return () => {
      void tv.setCallActive(false).catch(() => console.warn("TV-Rückkehr fehlgeschlagen."));
    };
  }, [show]);
  return <TvTrial.Provider value={{ busy, change }}>{children}</TvTrial.Provider>;
}

export function TelevisionSetup() {
  const trial = useContext(TvTrial);
  const change = trial?.change;
  const [remaining, setRemaining] = useState<number | null>(null);
  const stop = useCallback(() => {
    change?.(false);
    setRemaining(null);
  }, [change]);
  const busy = trial?.busy;
  useEffect(() => {
    if (busy) stop();
    return () => change?.(false);
  }, [busy, change, stop]);
  useEffect(() => {
    if (remaining === null || busy) return;
    if (remaining === 15) change?.(true);
    if (!remaining) { change?.(false); return; }
    const timer = window.setTimeout(() => setRemaining(remaining - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [remaining, busy, change]);
  if (!trial || !window.avatarmedikiShell?.tv) return null;
  return <SettingsGroup title="Hallo Inge TV einrichten">
    <ol>
      <li>Den Raspberry Pi per HDMI mit dem Fernseher verbinden. HDMI-CEC am Fernseher einschalten.</li>
      <li>Den Test starten und in den ersten 15 Sekunden einen anderen HDMI-Eingang wählen.</li>
      <li>Hallo Inge sollte für 15 Sekunden erscheinen. Dann sollte der Fernseher zur vorherigen Quelle zurückkehren.</li>
    </ol>
    {busy ? <p>Der Test ist nach dem Anruf verfügbar.</p>
      : remaining ? <>
        <p role="status">{remaining > 15 ? "Eingang wechseln. Test in " + (remaining - 15) + " Sekunden."
          : "TV-Test läuft. Rückkehr in " + remaining + " Sekunden."}</p>
        <Button type="button" kind="secondary" onClick={stop}>Test abbrechen</Button>
      </> : <>
        {remaining === 0 && <p role="status">Test beendet. Falls das Bild nicht gewechselt hat, bitte HDMI-Kabel, Anschluss und CEC-Einstellung prüfen.</p>}
        <Button type="button" onClick={() => setRemaining(30)}>Umschalten testen</Button>
      </>}
  </SettingsGroup>;
}
