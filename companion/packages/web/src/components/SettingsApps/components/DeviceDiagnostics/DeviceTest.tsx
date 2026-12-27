import { Button, Hint, Panel } from "ui";
import { useVideoCall } from "components/VideoCall";
import ModelChecks from "./ModelChecks";
import { capabilityReport } from "./capabilityReport";
import styles from "../../styles.module.scss";

export default function DeviceTest({ id, name, state, online, mobile, profile, model }: {
  profile: string; model?: string | null;
  id: string; name: string; state: unknown; online: boolean; mobile: boolean;
}) {
  const { callState, isSignalingReady, startCall } = useVideoCall();
  const ready = online && isSignalingReady && callState.phase === "idle";
  return <Panel as="section" className={styles.hardwareConfiguration}>
    <h3>{name} · Geräteprüfung</h3>
    <dl>{Object.entries(capabilityReport(state)).map(([label, status]) =>
      <div key={label}><dt>{label}</dt><dd>{online ? status : "Gerät offline"}</dd></div>)}</dl>
    <Hint>Die Angaben zeigen, was das Gerät erkennt. Prüfe Bild und Ton bei einem Anruf und drücke die externen Tasten am Gerät. Ein Ersatzgerät übernimmt die App-Reihenfolge des zugeordneten Profils.</Hint>
    <p>{mobile ? "Die Verbindung läuft über Mobilfunk." : "Für einen Mobilfunktest zuerst „Nur SIM“ wählen und den Empfang prüfen."} Der Anruf klingelt am ausgewählten Gerät.</p>
    <Button type="button" disabled={!ready}
      onClick={() => void startCall({ id: "device." + id, name })}>Gerät zum Test anrufen</Button>
    <ModelChecks profile={profile} deviceId={id} model={model} />
  </Panel>;
}
