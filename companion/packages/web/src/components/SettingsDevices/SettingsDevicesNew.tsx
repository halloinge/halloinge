import React, { useRef, useState } from "react";
import { Button, Callout, InlineLoading, Link, LoadError, Panel, Stack, TextInput, Form } from "ui";
import { AppIcon } from "ui/AppIcon";
import { IconExternalLink } from "@tabler/icons-react";
import { Trans } from "react-i18next";
import { useParams } from "react-router-dom";
import classnames from "classnames";

import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import ScanButton from "components/Scanner/ScanButton";
import ButtonRouter from "components/ButtonRouter";
import useSettingsForm from "helpers/useSettingsFormNew";
import { devicesApi } from "ducks/devices";
import avatarMediKi from "helpers/devices/AvatarMediKi.png";
import styles from "./settingsDevicesDetail.module.scss";

import { parseDevicePairingCode } from "./pairingCode";
export { parseDevicePairingCode } from "./pairingCode";

type PairingStep = "start" | "claiming" | "success" | "error";

interface ClaimedDevice {
  id: string;
  deviceId: string;
  kind: string;
  name?: string;
  organization: string;
  patient: string | null;
}

const apiErrorMessage = (error: any): string =>
  error?.data?.message ||
  error?.error ||
  error?.message ||
  "Gerät konnte nicht hinzugefügt werden.";

export function HelpLink({ href, className }: any) {
  return (
    <Link
      className={classnames(styles.helpLink, className)}
      href={href || `${import.meta.env.REACT_APP_SERVER_WEBSITE_URL}/posts/aktivierung#error`}
      target="_blank"
      rel="noreferrer"
    >
      <Trans>Help for Activation</Trans> <AppIcon icon={IconExternalLink} />
    </Link>
  );
}

export default function SettingsDevicesNew() {
  const store = useSettingsForm({ api: devicesApi });
  return (
    <SettingsContentWrapper
      {...store}
      hideMessages
      fullHeight
      disableClosePrompt
      wrapperClasses={styles.wrapper}
      handleSubmit={undefined}
      hideSubmitButton
      title="Gerät hinzufügen"
    >
      <DevicePairing />
    </SettingsContentWrapper>
  );
}

// Pairing has its own form. Never submit the generic device creation form as well.
export function DevicePairing({ onboardingOrganization }: { onboardingOrganization?: string }) {
  const params = useParams<{ organization?: string }>();
  const organization = params.organization || onboardingOrganization;
  const claiming = useRef(false);
  const [step, setStep] = useState<PairingStep>("start");
  const [manualCode, setManualCode] = useState("");
  const [showManualCode, setShowManualCode] = useState(false);
  const [error, setError] = useState("");
  const [claimedDevice, setClaimedDevice] = useState<ClaimedDevice | null>(null);
  const [claimDevicePairing] = devicesApi.useClaimDevicePairingMutation();

  const claimPairing = async (rawCode: unknown) => {
    if (claiming.current) return;
    claiming.current = true;
    setError("");
    setStep("claiming");
    try {
      if (!organization) throw new Error("Es wurde keine Organisation ausgewählt.");
      const pairing = parseDevicePairingCode(rawCode);
      const response = await claimDevicePairing({
        ...pairing,
        organization,
        name: "Hallo Inge",
      }).unwrap();
      setClaimedDevice(response.device);
      setManualCode("");
      setStep("success");
    } catch (claimError) {
      setError(apiErrorMessage(claimError));
      setStep("error");
    }
  };

  const reset = () => {
    claiming.current = false;
    setStep("start");
    setManualCode("");
    setShowManualCode(false);
    setError("");
    setClaimedDevice(null);
  };

  const success = onboardingOrganization && {
    pathname: "/onboarding/success",
    state: { organization: onboardingOrganization },
  };

  return (
    <Stack className={styles.pairing}>
      {step === "start" && (
        <>
          {!success && (
            <Panel>
              <img alt="" className={styles.pairingDeviceImage} src={avatarMediKi} />
            </Panel>
          )}
          <strong>QR-Code auf dem Gerät öffnen.</strong>
          <ScanButton
            autoSubmit
            type="button"
            buttonText="QR-Code scannen"
            dataTestId="scan-pairing-code-button"
            description="QR-Code auf dem Gerät scannen."
            scanType="qr_code"
            setValue={claimPairing}
          />
          {!showManualCode ? (
            <Button kind="tertiary" type="button" onClick={() => setShowManualCode(true)}>
              Code eingeben
            </Button>
          ) : (
            <Form
              className={styles.pairingManualWrapper}
              onSubmit={(event) => {
                event.preventDefault();
                if (manualCode.trim()) void claimPairing(manualCode);
              }}
            >
              <TextInput
                autoComplete="off"
                labelText="Verbindungscode"
                onChange={(event) => setManualCode(event.target.value)}
                placeholder="https://…?pairingId=…&pairingSecret=…"
                value={manualCode}
              />
              <Button disabled={!manualCode.trim()} type="submit">
                Hinzufügen
              </Button>
            </Form>
          )}
        </>
      )}
      {step === "claiming" && <InlineLoading description="Gerät wird hinzugefügt …" />}
      {step === "error" && (
        <LoadError title="Verbindung fehlgeschlagen" onReload={reset} retryLabel="Erneut versuchen">
          {error}
        </LoadError>
      )}
      {step === "success" && claimedDevice && (
        <>
          <Callout kind="success" title="Gerät verbunden">
            {!claimedDevice.patient && "Jetzt einem Patienten zuordnen."}
          </Callout>
          {success && !claimedDevice.patient && (
            <ButtonRouter replace to={`/${organization}/devices/${claimedDevice.id}`}>
              Patient zuordnen
            </ButtonRouter>
          )}
          <ButtonRouter
            withOrganization={!success}
            replace={Boolean(success)}
            kind={success && !claimedDevice.patient ? "tertiary" : "primary"}
            id="devicesNewSuccessButton"
            to={success || `/devices/${claimedDevice.id}`}
          >
            {success ? <Trans>Continue</Trans> : "Patient zuordnen"}
          </ButtonRouter>
        </>
      )}
      {success && (step === "start" || step === "error") && (
        <ButtonRouter
          replace
          kind="tertiary"
          to={{ ...success, state: { ...success.state, skip: true } }}
        >
          <Trans>Skip for now</Trans>
        </ButtonRouter>
      )}
    </Stack>
  );
}
