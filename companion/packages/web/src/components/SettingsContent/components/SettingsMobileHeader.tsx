import React from "react";
import { SidebarContentHeader, Pressable } from "ui";
import SidebarBackButton from "components/SidebarBackButton";
import { Trans } from "react-i18next";
import styles from "./settingsMobileHeader.module.scss";
import { NavLink, useHistory, useLocation } from "react-router-dom";
import { useIsDesktop } from "ui/platform";
import { useSettingsContent } from "../SettingsContentContext";

export default function SettingsMobileHeader({ components }: any) {
  const {
    customMobileHeader,
    nameCapitalized,
    overviewUrl,
    name,
    sidebarBackButtonTitle,
    mobileSubmitButtonTitle,
    title,
    urlId,
  } = useSettingsContent();

  const history = useHistory();
  const location = useLocation();

  const isDesktop = useIsDesktop();
  if (isDesktop) return null;

  const backLabel =
    sidebarBackButtonTitle ||
    (name === "users"
      ? "People"
      : name === "devices"
      ? "Devices"
      : name
      ? name + "-SINGULAR"
      : "Back");
  const backButton = <SidebarBackButton title={backLabel} />;
  return (
    <SidebarContentHeader>
      {location.backOption === "detailPage" ? (
        <Pressable
          type="button"
          onClick={() => history.goBack()}
          className={styles.backButton}
        >
          {backButton}
        </Pressable>
      ) : (
        <NavLink to={overviewUrl} className={styles.backButton}>
          {backButton}
        </NavLink>
      )}
      <div role="heading" aria-level={2} className={styles.mobileName}>
        {customMobileHeader ? (
          customMobileHeader
        ) : title ? (
          title
        ) : (
          <Trans>{nameCapitalized}</Trans>
        )}
      </div>

      <components.SettingsSubmitButton
        title={
          mobileSubmitButtonTitle ? (
            mobileSubmitButtonTitle
          ) : urlId === "new" ? (
            <Trans>Create</Trans>
          ) : (
            <Trans>Save</Trans>
          )
        }
      />
    </SidebarContentHeader>
  );
}
