import React, { useEffect } from "react";
import { Redirect, useHistory, useLocation } from "react-router-dom";
import { Trans } from "react-i18next";
import SetupLayout from "../SetupLayout";
import { LoginWrapperTitle } from "components/AuthWrapper";
import { DevicePairing } from "components/SettingsDevices/SettingsDevicesNew";

export default function DeviceCreate() {
  const history = useHistory();
  const { pathname, search, state } = useLocation<{ organization?: string }>();
  const organization =
    state?.organization || new URLSearchParams(search).get("organization");

  // Keep the pairing context on reload, including links from older clients.
  useEffect(() => {
    if (search && organization) history.replace(pathname, { organization });
  }, [history, organization, pathname, search]);

  if (!organization) return <Redirect to="/?show=always" />;

  return (
    <SetupLayout step={3}>
      <LoginWrapperTitle kind="small">
        <Trans>Connect Hallo Inge</Trans>
      </LoginWrapperTitle>
      <DevicePairing onboardingOrganization={organization} />
    </SetupLayout>
  );
}
