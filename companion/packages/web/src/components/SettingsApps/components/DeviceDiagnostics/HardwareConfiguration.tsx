import { Panel } from "ui";
import React from "react";
import type { DevicePerformanceDiagnostics } from "./devicePerformance";
import { modemDisplay, type RemoteNetworkDiagnostics } from "./deviceDiagnostics";
import styles from "../../styles.module.scss";

export default function HardwareConfiguration({ performance, network }: {
  performance: DevicePerformanceDiagnostics | null;
  network: RemoteNetworkDiagnostics;
}) {
  const modem = modemDisplay(network);
  const cpuDetails = [
    performance?.cpuCores ? `${performance.cpuCores} logische Kerne` : null,
    performance?.cpuArchitecture,
  ].filter(Boolean).join(" · ");
  return (
    <Panel as="section" className={styles.hardwareConfiguration} aria-label="Gerätekonfiguration">
      <h3>Gerätekonfiguration</h3>
      <dl>
        <div>
          <dt>CPU</dt>
          <dd><strong>{performance?.cpuModel || "Modell unbekannt"}</strong>
            {cpuDetails && <small>{cpuDetails}</small>}
          </dd>
        </div>
        <div>
          <dt>Arbeitsspeicher (RAM)</dt>
          <dd><strong>{performance?.memoryTotalBytes
            ? `${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 }).format(performance.memoryTotalBytes / 1024 ** 3)} GiB`
            : "Unbekannt"}</strong>
            <small>Vom Betriebssystem gemeldeter Gesamtspeicher</small>
          </dd>
        </div>
        <div>
          <dt>SIM-/Mobilfunkmodem</dt>
          <dd><strong>{modem.title}</strong><small>{modem.detail}</small></dd>
        </div>
      </dl>
    </Panel>
  );
}
