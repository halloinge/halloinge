import { Table, Tag } from "ui";

export default function Devices() {
  return (
    <Table>
      <thead>
        <tr>
          <th scope="col">Gerät</th>
          <th scope="col">Verbindung</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">Küche</th>
          <td>
            <Tag type="success">Online</Tag>
          </td>
        </tr>
        <tr>
          <th scope="row">Wohnzimmer</th>
          <td>
            <Tag type="error">Offline</Tag>
          </td>
        </tr>
      </tbody>
    </Table>
  );
}
