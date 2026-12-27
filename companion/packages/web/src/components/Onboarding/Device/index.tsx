import React, { useRef, useState } from "react";
import { Redirect, useHistory, useLocation } from "react-router-dom";
import { Trans } from "react-i18next";
import SetupLayout from "../SetupLayout";
import { LoginWrapperTitle } from "components/AuthWrapper";
import ButtonRouter from "components/ButtonRouter";
import SubmitWrapper from "components/SubmitWrapper";
import { Callout, Button, InlineLoading, Anchor } from "ui";
import { organizationsApi } from "ducks/organizationsApi";
import { usersApi } from "ducks/usersApi";
import type { PatientDraft } from "../Patient";
import useAccount from "helpers/useAccount";

type Setup = PatientDraft & {
  organization?: string;
  pending?: "group" | "patient";
};

export default function Device() {
  const history = useHistory();
  const { deviceOrigin } = useAccount();
  const { pathname, state } = useLocation<Setup>();
  const [createGroup] = organizationsApi.useCreateSingleOrganizationsMutation();
  const [updateGroup] = organizationsApi.useUpdateSingleOrganizationsMutation();
  const [createPatient] = usersApi.useCreateSingleUsersMutation();
  const [updateUser] = usersApi.useUpdateSingleUsersMutation();
  const [fetchCurrentUser] = usersApi.useLazyGetCurrentUserQuery();
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (!state?.action || (!state.self && !(state.firstName && state.lastName))) {
    return <Redirect to="/onboarding" />;
  }

  async function save(skip: boolean) {
    if (submitting.current || state.pending) return;
    submitting.current = true;
    setBusy(true);
    setFailed(false);
    let organization = state.organization;

    // The creation endpoints are not idempotent. Persist progress in this
    // history entry before each POST so a reload cannot submit it twice.
    function checkpoint(pending?: Setup["pending"]) {
      history.replace(pathname, { ...state, organization, pending });
    }

    try {
      if (!organization) {
        checkpoint("group");
        const group = await createGroup({
          values: { kind: state.action },
        }).unwrap();
        if (!group?.id) throw new Error("Missing organization ID");
        if (history.location.pathname !== pathname) return;
        organization = group.id;
        checkpoint();
      }

      // Organization creation accepts only kind. The update endpoint takes name.
      if (state.action === "professional" && state.name) {
        await updateGroup({
          id: organization,
          values: { organization, name: state.name },
        }).unwrap();
        if (history.location.pathname !== pathname) return;
      }

      if (state.self) {
        const owner = await fetchCurrentUser(organization).unwrap();
        if (!owner?.id) throw new Error("Missing group owner");
        if (history.location.pathname !== pathname) return;
        await updateUser({
          id: owner.id,
          values: { category: "patient" },
        }).unwrap();
      } else {
        checkpoint("patient");
        await createPatient({
          values: {
            organization,
            meta: { firstName: state.firstName, lastName: state.lastName },
            role: "patient",
            category: "patient",
          },
        }).unwrap();
      }
      if (history.location.pathname !== pathname) return;
      history.replace(
        skip ? "/onboarding/success" : "/onboarding/device-create",
        {
          organization,
          skip,
        }
      );
    } catch (error) {
      if (history.location.pathname !== pathname) return;
      const status = (error as { status?: number })?.status;
      // Only a definitive rejection is safe to retry after an attempted create.
      if (
        typeof status === "number" &&
        status >= 400 &&
        status < 500 &&
        status !== 408
      ) {
        checkpoint();
      }
      setFailed(true);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <SetupLayout
      step={3}
      showBackLink={!busy && !state.organization && !state.pending}
      backLinkText={<Trans>Back</Trans>}
      backLink={{ pathname: "/onboarding/patient", state }}
    >
      <LoginWrapperTitle kind="small">
        <Trans>Connect Hallo Inge</Trans>
      </LoginWrapperTitle>
      {deviceOrigin?.startsWith("http://127.0.0.1:") ? (
        <p><Trans>Scan the pairing code shown on the device screen.</Trans></p>
      ) : deviceOrigin ? (
        <p>
          <Trans>Open this address on the device and have its pairing code ready.</Trans>
          <br />
          <Anchor href={deviceOrigin} target="_blank" rel="noopener noreferrer">{deviceOrigin}</Anchor>
        </p>
      ) : <p>
        <Trans>
          If you already have a Hallo Inge device, it can be linked directly here.
        </Trans>
      </p>}
      {busy ? (
        <InlineLoading description={<Trans>Saving...</Trans>} />
      ) : state.pending ? (
        <Callout
          kind="error"
          title={<Trans>Creating failed</Trans>}
          actions={
            <ButtonRouter
              replace
              to={
                state.organization
                  ? `/${state.organization}/users`
                  : "/?show=always"
              }
            >
              <Trans>Overview</Trans>
            </ButtonRouter>
          }
        >
          {state.pending === "group"
            ? "Bitte prüfe in der Übersicht, ob die Gruppe bereits angelegt wurde."
            : "Die Gruppe wurde erstellt. Bitte prüfe unter Personen, ob der Patient bereits angelegt wurde."}
        </Callout>
      ) : (
        <>
          {failed && (
            <Callout
              kind="error"
              title={<Trans>Error occured</Trans>}
            >
              {state.organization
                ? "Die Gruppe wurde erstellt. Versuche erneut, die Einrichtung abzuschließen."
                : "Die Gruppe konnte nicht erstellt werden. Bitte versuche es erneut."}
            </Callout>
          )}
          <SubmitWrapper>
            <Button onClick={() => save(true)} large kind="tertiary">
              <Trans>Skip step</Trans>
            </Button>
            <Button
              onClick={() => save(false)}
              large
              data-testid="connect-device-button"
            >
              <Trans>Connect device</Trans>
            </Button>
          </SubmitWrapper>
        </>
      )}
    </SetupLayout>
  );
}
