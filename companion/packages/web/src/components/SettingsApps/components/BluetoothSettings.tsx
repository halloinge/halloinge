import DeviceAvailability from "components/SettingsApps/DeviceAvailability";
import React from "react";
import { ConnectionStatus } from "ui";
import { useSelector } from "react-redux";
import { useLocation, useParams } from "react-router-dom";
import { devicesApi } from "ducks/devices";
import type { LiveDeviceState } from "ducks/deviceLive";
import AppSettingsPanel from "../AppSettingsPanel";
import BluetoothPanel from "./DevicesSettings/BluetoothPanel";
export default function BluetoothSettings({ patient }: { patient: any }) {
  const { organization } = useParams<{ organization: string }>();
  const location = useLocation();
  const deviceQuery = devicesApi.useSearchDevicesQuery({ patient: patient.id });
  const devices = deviceQuery.currentData || [];
  const device = devices.find((d: any) => d.kind === "avatarmediki");
  const live = useSelector((state: any) =>
    device?.id
      ? (state.deviceLive?.[device.id] as LiveDeviceState | undefined)
      : undefined
  );
  return (
    <AppSettingsPanel title="Bluetooth">
      {!device ? (
        <DeviceAvailability query={deviceQuery} />
      ) : (
        <>
          <ConnectionStatus name={device.meta?.name || "Hallo Inge"} online={live?.online} onlineLabel="Online" />
          <BluetoothPanel
            key={device.id}
            deviceId={device.id}
            online={Boolean(live?.online)}
            bluetooth={live?.state?.bluetooth}
            audio={live?.state?.audioOutput}
            intakeUrl={`/${organization}/apps/medication-intake${location.search}`}
          />
        </>
      )}
    </AppSettingsPanel>
  );
}
