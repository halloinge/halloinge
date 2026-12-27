import { StatusIndicator } from "@/components/DeviceUI";

export default function States() {
  return (
    <>
      <StatusIndicator kind="loading">Verbinde …</StatusIndicator>
      <StatusIndicator kind="success">Verbunden</StatusIndicator>
      <StatusIndicator kind="warning">Akku fast leer</StatusIndicator>
      <StatusIndicator kind="error">Verbindung unterbrochen</StatusIndicator>
    </>
  );
}
