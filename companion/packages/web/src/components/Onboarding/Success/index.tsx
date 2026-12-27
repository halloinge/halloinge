import React from "react";
import { Redirect, useLocation } from "react-router-dom";
import SetupLayout from "../SetupLayout";
import { LoginWrapperTitle } from "components/AuthWrapper";
import { AppIcon } from "ui/AppIcon";
import { IconChevronRight } from "@tabler/icons-react";
import { Trans } from "react-i18next";
import ButtonRouter from "components/ButtonRouter";
import SubmitWrapper from "components/SubmitWrapper";

export default function Success() {
  const { state, search } = useLocation<{
    organization: string;
    skip: boolean;
  }>();
  const query = new URLSearchParams(search);
  const organization = state?.organization || query.get("organization");
  const skip = state?.skip ?? query.has("skip");

  if (!organization) return <Redirect to="/?show=always" />;

  return (
    <SetupLayout>
      <LoginWrapperTitle kind="small">
        <Trans>Setup complete</Trans>
      </LoginWrapperTitle>
      <p>
        {skip ? (
          <Trans>You can connect a device later under Devices.</Trans>
        ) : (
          <Trans>
            Open the device details to check who the device is assigned to.
          </Trans>
        )}
      </p>
      {!skip && <>
        <p><Trans>Choose a contact and add a photo. On the tablet, open the guide to practise answering and ending a call.</Trans></p>
        <ButtonRouter to={`/${organization}/apps/call`} icon={<AppIcon icon={IconChevronRight} />}>
          <Trans>Choose first contact photo</Trans>
        </ButtonRouter>
      </>}
      <SubmitWrapper>
        <ButtonRouter
          large
          replace
          id="continueSuccessButton"
          to={`/${organization}/dashboard`}
          icon={<AppIcon icon={IconChevronRight} />}
        >
          <Trans>Go to overview</Trans>
        </ButtonRouter>
      </SubmitWrapper>
    </SetupLayout>
  );
}
