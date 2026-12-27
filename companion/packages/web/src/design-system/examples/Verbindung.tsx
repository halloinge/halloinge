import { useState } from "react";
import {
  Stack,
  ConnectionStatus,
  Button,
  DataTable,
  Disclosure,
  DisclosureTrigger,
  LoadError,
  Tag,
} from "ui";

export default function ConnectionDetails() {
  const [online, setOnline] = useState(true);
  return (
    <Stack>
      <ConnectionStatus name="Wohnzimmer" online={online} updated="14:35" />
      <Disclosure>
        <DisclosureTrigger>Verbindungsdetails</DisclosureTrigger>
        {online ? (
          <DataTable aria-label="Geräteverbindungen">
            <tbody>
              <tr>
                <th scope="row">WLAN</th>
                <td>
                  <Tag type="success">Verbunden</Tag>
                </td>
              </tr>
              <tr>
                <th scope="row">Bluetooth</th>
                <td>Aus</td>
              </tr>
            </tbody>
          </DataTable>
        ) : (
          <LoadError title="Status nicht verfügbar" onReload={() => setOnline(true)}>
            Prüfe die Verbindung zum Gerät.
          </LoadError>
        )}
      </Disclosure>
      <Button kind="secondary" disabled={!online} onClick={() => setOnline(false)}>
        Verbindung unterbrechen
      </Button>
    </Stack>
  );
}
