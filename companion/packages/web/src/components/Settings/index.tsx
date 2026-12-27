import React, { useEffect } from "react";
import { Switch, Route, Redirect, useParams } from "react-router-dom";
import styles from "./styles.module.scss";
import SettingsList from "../Navigation/Navigation";
import useCurrentUser from "helpers/useCurrentUser";
import { PageLoading, Empty } from "ui";
import { Trans } from "react-i18next";
import ButtonRouter from "components/ButtonRouter";
import { AppIcon } from "ui/AppIcon";
import { IconHelpCircle } from "@tabler/icons-react";
import Dashboard from "components/Dashboard";

const SettingsApps = React.lazy(() => import("components/SettingsApps"));
const SettingsDevices = React.lazy(() => import("components/SettingsDevices"));
const SettingsUsers = React.lazy(() => import("components/SettingsUsers"));
const ExternalServices = React.lazy(() => import("components/SettingsAdvanced/ExternalServices"));
const SettingsAdvanced = React.lazy(
  () => import("components/SettingsAdvanced")
);
const SettingsHelp = React.lazy(() => import("components/SettingsHelp"));
const OrganizationPage = React.lazy(() => import("../SettingsOrganization"));

export default function Settings() {
  const params = useParams();
  const { organization } = params;

  const currentUser = useCurrentUser();
  const { error } = currentUser;

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [params]);

  if (error?.status === 400 || error?.status === 404) {
    return (
      <Empty
        title={<Trans>Organization not found</Trans>}
        icon={<AppIcon icon={IconHelpCircle} />}
        button={
          <ButtonRouter to="/">
            <Trans>Home</Trans>
          </ButtonRouter>
        }
      >
        <Trans>
          The selected organization or group was not found. Please go back to
          the home page.
        </Trans>
      </Empty>
    );
  }

  return (
    <div className={styles.wrapper}>
      <SettingsList />
      <div className={styles.content}>
        <React.Suspense fallback={<PageLoading />}>
          <Switch>
            <Route path="/:organization/dashboard" component={Dashboard} />
            <Route
              path="/:organization/organization"
              component={OrganizationPage}
            />
            <Route
              path="/:organization/devices/:entry?"
              component={SettingsDevices}
            />
            <Route
              path="/:organization/users/:entry?"
              component={SettingsUsers}
            />
            <Route
              path="/:organization/apps/:entry?"
              component={SettingsApps}
            />
            <Route
              path="/:organization/docs/:entry?"
              component={SettingsHelp}
            />
            <Route path="/:organization/advanced/services" component={ExternalServices} />
            <Route
              path="/:organization/advanced"
              component={SettingsAdvanced}
            />
            <Route>
              <Redirect
                from="/:organization/"
                to={`/${organization}/dashboard`}
              />
            </Route>
          </Switch>
        </React.Suspense>
      </div>
    </div>
  );
}
