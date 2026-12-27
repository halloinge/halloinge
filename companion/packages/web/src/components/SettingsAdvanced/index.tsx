import React, { type ReactNode } from "react";
import { PageLoading, Anchor, Button, Panel } from "ui";
import { AppIcon } from "ui/AppIcon";
import {
  IconArrowsExchange,
  IconChevronRight,
  IconExternalLink,
  IconHelpSquare,
  IconLogout,
  IconKey,
  IconRubberStamp,
  IconUser,
  IconUsersGroup,
  type TablerIcon,
} from "@tabler/icons-react";
import { Link, useParams } from "react-router-dom";
import { Trans } from "react-i18next";

import HelmetTitle from "components/HelmetMeta/HelmetTitle";
import useAccount from "helpers/useAccount";
import useCurrentOrganization from "helpers/organizations/useCurrentOrganization";
import styles from "./styles.module.scss";

type SettingsLinkProps = {
  icon: TablerIcon;
  title: ReactNode;
  to: string;
};

function SettingsLink({ icon, title, to }: SettingsLinkProps) {
  return (
    <Link to={to}>
      <span className={styles.icon} aria-hidden="true">
        <AppIcon icon={icon} />
      </span>
      <span>{title}</span>
      <AppIcon
        className={styles.externalLink}
        icon={IconChevronRight}
      />
    </Link>
  );
}

type ExternalSettingsLinkProps = Omit<SettingsLinkProps, "to"> & {
  href: string;
};

function ExternalSettingsLink({
  href,
  icon,
  title,
}: ExternalSettingsLinkProps) {
  return (
    <Anchor href={href} target="_blank" rel="noreferrer">
      <span className={styles.icon} aria-hidden="true">
        <AppIcon icon={icon} />
      </span>
      <span>{title}</span>
      <AppIcon
        className={styles.externalLink}
        icon={IconExternalLink}
      />
    </Anchor>
  );
}

export default function SettingsAdvanced() {
  const { organization } = useParams<{ organization: string }>();
  const currentOrganization = useCurrentOrganization();
  const account = useAccount();

  if (currentOrganization.isLoading) {
    return (
      <PageLoading description={<Trans>Settings loading...</Trans>} />
    );
  }

  const organizationName = currentOrganization.data?.name;
  const organizationKind = currentOrganization.data?.kind;

  return (
    <main className={styles.wrapper}>
      <HelmetTitle>Settings</HelmetTitle>
      <div className={styles.inner}>
        <header className={styles.title}>
          <h1>
            <Trans>Settings</Trans>
          </h1>
          <p>{organizationName}</p>
        </header>

        <Panel as="nav" className={styles.settingsAdvancedLinks} aria-label="Settings">
          <SettingsLink
            icon={IconUser}
            title={<Trans>Manage account</Trans>}
            to={`/account?organization=${organization}`}
          />
          <SettingsLink
            icon={IconUsersGroup}
            title={
              organizationKind === "professional" ? (
                <Trans>Organization settings</Trans>
              ) : (
                <Trans>Manage group</Trans>
              )
            }
            to={`/${organization}/organization`}
          />
          {account.manageProviderKeys && (
            <SettingsLink
              icon={IconKey}
              title="Externe Dienste"
              to={`/${organization}/advanced/services`}
            />
          )}
          <SettingsLink
            icon={IconArrowsExchange}
            title={<Trans>Switch group</Trans>}
            to="/?show=always"
          />
          <SettingsLink icon={IconHelpSquare} title="Fehler melden oder Idee vorschlagen" to={`/${organization}/docs/support`} />
          <ExternalSettingsLink
            icon={IconHelpSquare}
            title={<Trans>Help & Support</Trans>}
            href={`${import.meta.env.REACT_APP_SERVER_WEBSITE_URL}/posts`}
          />
          <SettingsLink
            icon={IconRubberStamp}
            title={<Trans>Imprint / terms of service</Trans>}
            to={`/${organization}/docs/imprint`}
          />
        </Panel>

        <Button
          className={styles.logout}
          icon={<AppIcon icon={IconLogout} />}
          kind="danger--secondary"
          onClick={() => void account.logout()}
        >
          <Trans>Logout</Trans>
        </Button>
      </div>
    </main>
  );
}
