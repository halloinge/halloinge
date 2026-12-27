import React, { useEffect, useState } from "react";
import { NavLink, useLocation, useParams } from "react-router-dom";
import { AppIcon } from "ui/AppIcon";
import {
  IconArrowsExchange,
  IconBuildingHospital,
  IconDeviceTablet,
  IconHome,
  IconLayoutGrid,
  IconSettings,
  IconUsers,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Capacitor } from "@capacitor/core";
import { Keyboard } from "@capacitor/keyboard";
import { useActiveOrganzation } from "helpers/useOrganization";
import useLatestOpenEntry from "helpers/useLatestOpenEntry";
import { useIsDesktop } from "ui/platform";
import { Brand } from "ui";
import styles from "./navigation.module.scss";

export default function Navigation() {
  const { organization } = useParams<{ organization: string }>();
  const { pathname, search } = useLocation();
  const { t } = useTranslation();
  const group = useActiveOrganzation();
  const last = useLatestOpenEntry();
  const desktop = useIsDesktop();
  const [keyboard, setKeyboard] = useState(false);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const show = Keyboard.addListener("keyboardWillShow", () =>
      setKeyboard(true)
    );
    const hide = Keyboard.addListener("keyboardWillHide", () =>
      setKeyboard(false)
    );
    return () => {
      void show.then((listener) => listener.remove());
      void hide.then((listener) => listener.remove());
    };
  }, []);
  if (keyboard) return null;

  const patient = new URLSearchParams(search).get("patient");
  const context = patient ? "?patient=" + encodeURIComponent(patient) : "";
  const section = pathname.split("/")[2];
  const professional = desktop && group?.kind === "professional";
  const items = [
    {
      id: "Dashboard",
      path: "dashboard",
      label: t("Today"),
      icon: IconHome,
      suffix: context,
    },
    {
      id: "Users",
      path: "users",
      label: t("People"),
      icon: IconUsers,
      suffix:
        desktop && last.exists && last.kind === "user" ? "/" + last.entry : "/",
    },
    {
      id: "Apps",
      path: "apps",
      label: t("Apps"),
      icon: IconLayoutGrid,
      suffix: (desktop ? "/main-menu" : "") + context,
    },
    { id: "Devices", path: "devices", label: t("Devices"), icon: IconDeviceTablet },
    ...(professional
      ? [
          {
            id: "Organization",
            path: "organization",
            label: t("Organization"),
            icon: IconBuildingHospital,
          },
        ]
      : []),
    {
      id: "Settings",
      path: "advanced",
      label: t(desktop ? "Settings" : "More"),
      icon: IconSettings,
    },
  ];
  return (
    <nav className={styles.navigation} aria-label={t("Main navigation")}>
      <div className={styles.brand}>
        <Brand />
      </div>
      <div className={styles.items}>
        {items.map(({ id, path, label, icon, suffix }) => (
          <NavLink
            key={path}
            id={"navigation" + id}
            to={"/" + organization + "/" + path + (suffix || "")}
            isActive={() =>
              section === path ||
              (path === "advanced" &&
                (section === "docs" ||
                  (!professional && section === "organization")))
            }
            activeClassName={styles.active}
          >
            <AppIcon icon={icon} />
            <span>{label}</span>
          </NavLink>
        ))}
      </div>
      <NavLink className={styles.switcher} exact to="/?show=always">
        <AppIcon icon={IconArrowsExchange} />
        <span>
          {group?.name && <strong>{group.name}</strong>}
          {t("Switch group")}
        </span>
      </NavLink>
    </nav>
  );
}
