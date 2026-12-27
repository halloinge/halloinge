import {
  DataTable,
  Disclosure,
  DisclosureTrigger,
  StatusIndicator,
} from "@/components/DeviceUI";

export default function DeviceDiagnostics() {
  return (
    <Disclosure className="w-full max-w-xl rounded-panel bg-surface-raised p-5">
      <DisclosureTrigger>Verbindungen prüfen</DisclosureTrigger>
      <DataTable aria-label="Gerätestatus">
        <thead>
          <tr>
            <th>Verbindung</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">WLAN</th>
            <td>
              <StatusIndicator kind="success">Verbunden</StatusIndicator>
            </td>
          </tr>
          <tr>
            <th scope="row">Bluetooth</th>
            <td>
              <StatusIndicator>Aus</StatusIndicator>
            </td>
          </tr>
        </tbody>
      </DataTable>
    </Disclosure>
  );
}
