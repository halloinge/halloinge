import DeviceTest from "./DeviceTest";
import DeviceAvailability from "components/SettingsApps/DeviceAvailability";
import SmsInbox from "./SmsInboxPanel";
import MobileHardwareDiagnostics from "./MobileHardwareDiagnostics";
import RemoteWifi from "./RemoteWifi";
import MemoryDiagnostics from "./MemoryDiagnostics";
import HardwareConfiguration from "./HardwareConfiguration";
import React, { useState } from "react";
import AppSettingsPanel from "components/SettingsApps/AppSettingsPanel";

import { AppIcon } from "ui/AppIcon";
import {
  IconAntennaBars5,
  IconBattery2,
  IconDashboard,
  IconDeviceSim,
  IconWifi,
} from "@tabler/icons-react";
import { ConnectionStatus, Hint, Panel, Select, SelectItem, UsageMeter } from "ui";
import { useSelector } from "react-redux";
import { devicesApi } from "ducks/devices";
import type { LiveDeviceState } from "ducks/deviceLive";
import styles from "../../styles.module.scss";
import { normalizePerformance } from "./devicePerformance";
import { remoteDeviceDiagnostics, cellularDisplay } from "./deviceDiagnostics";

type DeviceDiagnosticsProps = {
  patient: any;
  section?: "network" | "status";
};

const networkTypeLabels = {
  wifi: "WLAN",
  cellular: "Mobilfunk",
  ethernet: "Ethernet",
  vpn: "VPN",
  unknown: "Unbekannt",
  offline: "Offline",
} as const;

function timeLabel(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleTimeString("de-DE", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function bytesLabel(value: number): string {
  return `${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 }).format(
    value / 1024 ** 3
  )} GiB`;
}

function speedLabel(value: number | null): string {
  if (value === null) return "Nicht verfügbar";
  return `${new Intl.NumberFormat("de-DE", {
    maximumFractionDigits: value < 10 ? 1 : 0,
  }).format(value)} Mbit/s`;
}

export default function DeviceDiagnostics({ patient, section = "status" }: DeviceDiagnosticsProps) {
  const title = section === "network" ? "Internet & Verbindungen" : "Status & Wartung";
  const deviceQuery = devicesApi.useSearchDevicesQuery({ patient: patient.id });
  const patientDevices = deviceQuery.currentData || [];
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const availableDevices = patientDevices.filter((candidate: any) => candidate?.kind === "avatarmediki");
  const device = availableDevices.find((candidate: any) => candidate.id === selectedDeviceId) || availableDevices[0];
  const deviceId = device?.id as string | undefined;
  const liveDevice = useSelector((state: any) =>
    deviceId
      ? (state.deviceLive?.[deviceId] as LiveDeviceState | undefined)
      : undefined
  );
  const diagnostics = remoteDeviceDiagnostics(liveDevice?.state);
  const { battery, network } = diagnostics;
  const cellular = cellularDisplay(network, liveDevice?.online === true);
  const performance = normalizePerformance(liveDevice?.state?.performance);

  if (!deviceId) {
    return (
      <AppSettingsPanel title={title}>
        <DeviceAvailability query={deviceQuery} />
      </AppSettingsPanel>
    );
  }

  return (
    <AppSettingsPanel title={title}>
      <p>
        {section === "network"
          ? "WLAN und Mobilfunk am Gerät einrichten. Die angezeigte Geschwindigkeit ist eine Schätzung des Betriebssystems und kein aktiver Speedtest."
          : "Gerätekonfiguration, Akku, Speicher und Leistung des Geräts prüfen. Diagnosewerte werden etwa alle 30 Sekunden aktualisiert."}
      </p>

      {availableDevices.length > 1 && <Select id="diagnostics-device" labelText="Gerät auswählen"
        value={deviceId} onChange={event => setSelectedDeviceId(event.target.value)}>
        {availableDevices.map((entry: any) => <SelectItem key={entry.id} value={entry.id}
          text={`${entry.meta?.name || entry.name || "Hallo Inge"} · ${entry.id}`} />)}
      </Select>}
      <ConnectionStatus name={device?.meta?.name || device?.name || "Hallo Inge"} online={liveDevice?.online} updated={liveDevice?.changedAt ? timeLabel(liveDevice.changedAt) : undefined} />

      {!liveDevice?.online && liveDevice?.state ? (
        <Hint>
          Gerät offline – angezeigt werden die zuletzt empfangenen Werte.
        </Hint>
      ) : null}

      {section === "network" && <RemoteWifi key={deviceId} deviceId={deviceId} online={liveDevice?.online === true} state={liveDevice?.state?.wifi} connectedSsid={network.wifiSsid} />}

      {section === "status" && liveDevice?.state && (
        <HardwareConfiguration performance={performance} network={network} />
      )}

      <DeviceTest key={patient.id + ":" + deviceId} profile={patient.id} model={network.mobileHardware?.product}
        id={deviceId} name={device?.meta?.name || device?.name || "Hallo Inge"}
        state={liveDevice?.state} online={liveDevice?.online === true}
        mobile={network.simInUse === true || network.type === "cellular"} />
      {section === "network" && <SmsInbox value={network.sms} online={liveDevice?.online === true} />}

      <MobileHardwareDiagnostics value={network.mobileHardware} online={liveDevice?.online === true} cellular={network.cellular} />

      {!liveDevice?.state ? (
        <Hint>
          Sobald die Device-App verbunden ist, erscheinen hier ihre aktuellen
          Diagnosewerte.
        </Hint>
      ) : (
        <div className={styles.diagnosticsGrid}>
          {section === "status" && <>
          <Panel as="article" className={styles.diagnosticsCard}>
            <header>
              <span>CPU</span>
            </header>
            <strong>
              {performance?.cpuUsagePercent == null
                ? "Nicht verfügbar"
                : `${performance.cpuUsagePercent.toFixed(1)} %`}
            </strong>
            <small>
              {performance?.cpuCores ? `${performance.cpuCores} Kerne · ` : ""}
              Auslastung seit der letzten Messung
            </small>
          </Panel>
          {(
            [
              [
                "Arbeitsspeicher",
                performance?.memoryTotalBytes,
                performance?.memoryAvailableBytes,
              ],
              [
                "Festplatte",
                performance?.diskTotalBytes,
                performance?.diskAvailableBytes,
              ],
            ] as const
          ).map(([label, total, available]) => {
            const usage =
              total && available != null ? (1 - available / total) * 100 : null;
            return (
              <Panel as="article" className={styles.diagnosticsCard} key={label}>
                <header>
                  <span>{label}</span>
                </header>
                <strong>
                  {usage === null
                    ? "Nicht verfügbar"
                    : `${usage.toFixed(1)} % belegt`}
                </strong>
                {usage !== null ? (
                  <UsageMeter label={`${label} belegt`} percent={usage} />
                ) : null}
                <small>
                  {total && available != null
                    ? `${bytesLabel(available)} von ${bytesLabel(
                        total
                      )} verfügbar`
                    : "Das Gerät meldet noch keine Speicherwerte."}
                </small>
                {label === "Festplatte" && performance?.diskPath ? (
                  <small>
                    {performance.source === "balena"
                      ? "Balena-Datenpartition"
                      : "Dateisystem"}{" "}
                    ({performance.diskPath})
                  </small>
                ) : null}
              </Panel>
            );
          })}
          <Panel as="article" className={styles.diagnosticsCard}>
            <header>
              <span>Temperatur & Laufzeit</span>
            </header>
            <strong>
              {performance?.temperatureCelsius == null
                ? "Nicht verfügbar"
                : `${performance.temperatureCelsius.toFixed(1)} °C`}
            </strong>
            <small>CPU / SoC</small>
            <small>
              {performance?.uptimeSeconds == null
                ? "Laufzeit nicht verfügbar"
                : `Seit Neustart: ${Math.floor(
                    performance.uptimeSeconds / 86400
                  )} Tage, ${
                    Math.floor(performance.uptimeSeconds / 3600) % 24
                  } Std., ${
                    Math.floor(performance.uptimeSeconds / 60) % 60
                  } Min.`}
            </small>
            {performance?.sampledAt ? (
              <small>
                Messung {timeLabel(performance.sampledAt)}
                {!liveDevice?.online ? " · letzter bekannter Wert" : ""}
              </small>
            ) : (
              <small>
                Erfordert eine Device-App mit nativer Leistungsdiagnose.
              </small>
            )}
          </Panel>
          <Panel as="article" className={styles.diagnosticsCard}>
            <header>
              <span>Akku</span>
              <AppIcon icon={IconBattery2} />
            </header>
            <strong>
              {battery.percent === null
                ? "Nicht verfügbar"
                : `${battery.percent} %`}
            </strong>
            {battery.percent !== null ? (
              <UsageMeter label="Batterieladestand" percent={battery.percent} danger={battery.percent <= 15} />
            ) : null}
            <small>
              {battery.charging === true
                ? "Wird geladen"
                : battery.charging === false
                ? "Akkubetrieb"
                : "Ladezustand unbekannt"}
            </small>
          </Panel>

          </>}
          {section === "network" && <>
          <Panel as="article" className={styles.diagnosticsCard}>
            <header>
              <span>Netzwerk</span>
              <AppIcon icon={IconWifi} />
            </header>
            <strong>
              {!network.available
                ? "Nicht verfügbar"
                : network.type === "wifi"
                ? network.wifiSsid || "WLAN verbunden"
                : networkTypeLabels[network.type]}
            </strong>
            <small>
              {!network.available
                ? "Die Device-App meldet noch keine Netzwerkdaten."
                : network.wifiSignalPercent !== null
                ? `Signal ${Math.round(network.wifiSignalPercent)} %`
                : network.online
                ? `${networkTypeLabels[network.type]} · online`
                : "Keine Internetverbindung"}
            </small>
          </Panel>

          <Panel as="article" className={styles.diagnosticsCard}>
            <header>
              <span>Geschwindigkeit</span>
              <AppIcon icon={IconDashboard} />
            </header>
            <strong>
              {network.available
                ? speedLabel(network.estimatedDownlinkMbps)
                : "Nicht verfügbar"}
            </strong>
            <small>
              Download geschätzt
              {network.estimatedUplinkMbps !== null
                ? ` · Upload ${speedLabel(network.estimatedUplinkMbps)}`
                : ""}
              {network.rttMs !== null
                ? ` · Latenz ${Math.round(network.rttMs)} ms`
                : ""}
            </small>
          </Panel>

          <Panel as="article" className={styles.diagnosticsCard}>
            <header>
              <span>Mobilfunk / SIM</span>
              <span className={styles.diagnosticsDualIcon}>
                <AppIcon icon={IconAntennaBars5} />
                <AppIcon icon={IconDeviceSim} />
              </span>
            </header>
            <strong>{cellular.title}</strong>
            <small>{cellular.detail}</small>
            {network.cellular?.checkedAt && <small>
              Letzte Prüfung: {timeLabel(network.cellular.checkedAt)} · Prüfung alle 5 Minuten
            </small>}
          </Panel>
          </>}
        </div>
      )}
      {section === "status" && <MemoryDiagnostics value={liveDevice?.state?.memoryHistory} online={liveDevice?.online === true} />}
    </AppSettingsPanel>
  );
}
