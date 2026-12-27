import { Link } from "react-router-dom";
import AppSettingsPanel from "../../AppSettingsPanel";
import type { AppContext } from "../../registry";

/** Device activities with no dedicated settings are managed in the menu editor. */
export default function MenuVisibility({ name, organization, patient }: AppContext & { name: string }) {
  return (
    <AppSettingsPanel title={name}>
      <p>Im Hauptmenü kannst du {name} auf dem Gerät einblenden und die Position festlegen.</p>
      <Link to={`/${organization}/apps/main-menu?patient=${encodeURIComponent(patient.id)}`}>
        Hauptmenü bearbeiten
      </Link>
    </AppSettingsPanel>
  );
}
