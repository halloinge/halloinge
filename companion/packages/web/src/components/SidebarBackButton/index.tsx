import { AppIcon } from "ui/AppIcon";
import { IconChevronLeft } from "@tabler/icons-react";
import { useIsDesktop } from "ui/platform";
import React from "react";
import { Trans } from "react-i18next";
import { NavLink } from "react-router-dom";

import styles from "./styles.module.scss";

type BackProps = { title?: string };

function BackLabel({ title = "Back" }: BackProps) {
  return (
    <>
      <AppIcon icon={IconChevronLeft} className={styles.icon} />
      <Trans>{title}</Trans>
    </>
  );
}

export default function SidebarBackButton(props: BackProps) {
  return <span className={styles.backButton}><BackLabel {...props} /></span>;
}

export function SidebarBackButtonWithLink({
  showOnDesktop = false,
  to = "/",
  title,
  ...props
}: BackProps & Partial<React.ComponentProps<typeof NavLink>> & { showOnDesktop?: boolean }) {
  const isDesktop = useIsDesktop();
  if (isDesktop && !showOnDesktop) return null;
  return (
    <NavLink {...props} className={styles.backButton} to={to}>
      <BackLabel title={title} />
    </NavLink>
  );
}
