import React from "react";
import type { UseFormRegisterReturn } from "react-hook-form";
import { IconSunWind } from "@tabler/icons-react";
import MultiCheckbox from "components/MultiCheckbox";
import MultiCheckboxWrapper from "components/MultiCheckbox/MultiCheckboxWrapper";
import MainMenuIcon from "./MainMenuIcon";
import styles from "../../styles.module.scss";

export default function IconStylePicker({
  registration,
}: {
  registration: UseFormRegisterReturn;
}) {
  return (
    <MultiCheckboxWrapper
      className={styles.mainMenuIconChoices}
      labelText="Symbole auf dem Gerät"
      helperText="Der gewählte Stil gilt für alle Apps im Hauptmenü. Die Beschriftungen bleiben erhalten."
    >
      {(
        [
          {
            value: "standard",
            label: "Standard",
            description: "Klare, schlichte Symbole",
          },
          {
            value: "familiar",
            label: "Vertraut und farbig",
            description: "Bildhafte, farbige Symbole",
          },
        ] as const
      ).map(({ value, label, description }) => (
        <MultiCheckbox
          key={value}
          {...registration}
          id={`main-menu-icon-style-${value}`}
          value={value}
          type="radio"
          kind="vertical"
          className={styles.mainMenuIconChoice}
          labelText={label}
          description={description}
          icon={
            <MainMenuIcon
              appId="weather"
              iconStyle={value}
              fallback={IconSunWind}
              className={styles.mainMenuStylePreviewIcon}
              standardClassName={styles.weatherIcon}
            />
          }
        />
      ))}
    </MultiCheckboxWrapper>
  );
}
