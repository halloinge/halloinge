import { SettingsSidebarNoSidebar } from "components/Settings/SettingsWithSidebar";
import React from "react";
import styles from "./styles.module.scss";
import { Trans } from "react-i18next";

const Content = ({ className }: { className?: string }) => {
  return (
    <article className={`${styles.imprint} ${className || ""}`} lang="de">
      <h1>Impressum &amp; Hinweise</h1>
      <p>
        Basissoftware: © Polyxo Studios GmbH
        <br />
        Medikationserkennung: © wirewire GmbH
      </p>
      <p>
        Gemeinsame Anschrift:
        <br />
        Reudnitzer Straße 1
        <br />
        04103 Leipzig, Deutschland
      </p>
      <p>
        Diese experimentelle Software dient ausschließlich Forschungszwecken und
        ist nicht für den produktiven Einsatz vorgesehen.
      </p>
    </article>
  );
};

export default function Imprint() {
  return (
    <SettingsSidebarNoSidebar
      fullHeight
      fullWidth
      title={<Trans>Imprint</Trans>}
      hideTitle
      hideHeaderRight
      hideDelete
      hideSubmitButton
      components={{ Content }}
    ></SettingsSidebarNoSidebar>
  );
}
