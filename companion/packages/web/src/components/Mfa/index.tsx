import React from "react";
import { useTranslation } from "react-i18next";
import { Button, Callout, Modal, TextInput } from "ui";
import { AppIcon } from "ui/AppIcon";
import { IconFingerprint } from "@tabler/icons-react";
import useAccount, { identityRequest } from "helpers/useAccount";
import styles from "./styles.module.scss";

export default function EnableMfaButton() {
  const { t } = useTranslation();
  const { user, getToken, localAccount } = useAccount();
  const [open, setOpen] = React.useState(false);
  const [input, setInput] = React.useState("");
  const [enrollment, setEnrollment] = React.useState<{
    secret: string;
    codes: string[];
  }>();
  const [error, setError] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  if (!localAccount) return null;
  const enabled = user?.twoFactorEnabled;
  const close = () => {
    setOpen(false);
    setEnrollment(undefined);
    setInput("");
    setError(false);
  };
  const submit = async () => {
    if (busy) return;
    setError(false);
    setBusy(true);
    try {
      if (!enabled && !enrollment) {
        const { totpURI, backupCodes } = await identityRequest(
          "auth/two-factor/enable",
          { password: input },
        );
        const secret = new URL(totpURI).searchParams.get("secret");
        if (!secret) throw new Error("Missing authenticator key");
        setEnrollment({ secret, codes: backupCodes });
        setInput("");
        return;
      }
      if (enabled)
        await identityRequest("auth/two-factor/disable", { password: input });
      else
        await identityRequest("auth/two-factor/verify-totp", { code: input });
      await getToken();
      close();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  const title = enabled
    ? t("Disable two-factor authentication")
    : t("Two-factor Authentication");
  return (
    <>
      <Button
        type="button"
        onClick={() => setOpen(true)}
        icon={<AppIcon icon={IconFingerprint} />}
      >
        {title}
      </Button>
      {open && (
        <Modal
          open
          modalHeading={title}
          primaryButtonText={t("Continue")}
          primaryButtonDisabled={!input || busy}
          onRequestClose={close}
          onRequestSubmit={submit}
        >
          {enrollment && (
            <div className={styles.text}>
              <p>{t("Enter this key in your authenticator app.")}</p>
              <code>{enrollment.secret}</code>
              <p>{t("Save these recovery codes in a safe place.")}</p>
              <code>{enrollment.codes.join(" ")}</code>
            </div>
          )}
          <TextInput
            labelText={enrollment ? t("Authenticator code") : t("Password")}
            type={enrollment ? "text" : "password"}
            autoComplete={enrollment ? "one-time-code" : "current-password"}
            value={input}
            onChange={(event) => setInput(event.target.value)}
          />
          {error && (
            <Callout kind="error">{t("Please check your details and try again.")}</Callout>
          )}
        </Modal>
      )}
    </>
  );
}
