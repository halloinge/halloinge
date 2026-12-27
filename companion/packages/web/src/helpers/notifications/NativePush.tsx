import { type ReactNode } from "react";
import { Capacitor } from "@capacitor/core";
import { useHistory } from "react-router-dom";
import { useTranslation } from "react-i18next";
import useAccount from "helpers/useAccount";
import { Button, Callout, Hint } from "ui";
import usePushNotifications, { MobilePushContext, usePushContext } from "./usePush";

export function NativePush({ children }: { children: ReactNode }) {
  const { user, isAuthenticated } = useAccount();
  if (!Capacitor.isNativePlatform() || !isAuthenticated || !user?.sub) return <>{children}</>;
  return <Connected key={user.sub}>{children}</Connected>;
}

function Connected({ children }: { children: ReactNode }) {
  const history = useHistory();
  const push = usePushNotifications(history);
  const { t } = useTranslation();
  return <MobilePushContext.Provider value={push}>
    {push.notice && <Callout kind="info" role="status">
      {t("A new request is waiting in the app.")}
      <Button type="button" kind="secondary" onClick={push.dismiss}>{t("Close")}</Button>
    </Callout>}
    {children}
  </MobilePushContext.Provider>;
}

export function MobilePushSettings() {
  const push = usePushContext();
  const { t } = useTranslation();
  if (!push) return null;
  const { status, toggle } = push;
  return <section data-sentry-block="">
    <h3>{t("Notifications on this device")}</h3>
    <Hint>{t("Receive a neutral alert for new requests during this session. Names and details stay in the app.")}</Hint>
    <p role="status">{
      status === "checking" ? t("Checking notifications…") :
      status === "unavailable" ? t("Push notifications are not configured on this server.") :
      status === "pending" ? t("Updating notifications…") :
      status === "denied" ? t("Allow notifications in system settings, then try again.") :
      status === "error" ? t("Could not confirm notification settings. Please try again.") :
      status === "on" ? t("Notifications are on.") : t("Notifications are off.")
    }</p>
    {!["checking", "pending", "unavailable", "on"].includes(status) &&
      <Button type="button" onClick={() => toggle(true)}>{t("Enable notifications")}</Button>}
    {(status === "on" || status === "error") &&
      <Button type="button" kind="secondary" onClick={() => toggle(false)}>{t("Disable notifications")}</Button>}
  </section>;
}
