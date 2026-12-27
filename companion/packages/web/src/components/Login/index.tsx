import { invitationText, type Invitation } from "helpers/invitationText";
import { TextInput } from "ui/Fields";
import { Button, Callout, InlineLoading } from "ui/Primitives";
import { Anchor, Form, NativeSelect, Disclosure, DisclosureTrigger } from "ui/Controls";
import React from "react";
import { Redirect, useLocation } from "react-router-dom";
import { Trans, useTranslation } from "react-i18next";
import { IconArrowRight, IconCircleCheck, IconUserPlus, IconWorld } from "@tabler/icons-react";
import { AppIcon } from "ui/AppIcon";
import useAccount, { identityRequest } from "helpers/useAccount";
import { requiresHttps } from "helpers/backendBaseUrl";
import languages from "translation/languages";
import i18n from "translation/i18n";
import styles from "./login.module.scss";

export default function Login() {
  const { t } = useTranslation();
  const { isAuthenticated, isLoading, getToken } = useAccount();
  const query = new URLSearchParams(useLocation().search);
  const paths = query.getAll("pathname");
  const [pasted, setPasted] = React.useState<Invitation | null>(null);
  const [invalidInvite, setInvalidInvite] = React.useState(false);
  const pathname = pasted?.path ?? (paths.length === 1 && /^\/(?![/\\])/.test(paths[0]) ? paths[0] : "/");
  const invite = pasted?.token || pathname.match(/\/invite\/([\w-]{64})/)?.[1];
  const [signup, setSignup] = React.useState(false);
  const [factor, setFactor] = React.useState(false);
  const [backup, setBackup] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(Boolean(query.get("error")));
  const [logins, setLogins] = React.useState<string[]>([]);
  const [provider, setProvider] = React.useState<string>();
  const [firstRun, setFirstRun] = React.useState(false);
  const [checking, setChecking] = React.useState(true);
  React.useEffect(() => {
    let active = true;
    void identityRequest("session/config")
      .then((config) => {
        if (!active) return;
        setProvider(config.provider);
        setLogins(["apple", "google"].filter(name => Array.isArray(config.logins) && config.logins.includes(name)));
        if (!invite && config.setup === true) {
          setFirstRun(true);
          setSignup(true);
        }
      })
      .catch(() => {})
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [invite]);

  const run = async (action: () => Promise<void>) => {
    setError(false);
    setBusy(true);
    try {
      await action();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) || "");
    void run(async () => {
      const result = factor
        ? await identityRequest(
            "auth/two-factor/verify-" + (backup ? "backup-code" : "totp"),
            { code: field("code") },
          )
        : await identityRequest(
            signup ? "auth/sign-up/email" : "auth/sign-in/email",
            {
              email: field("email"),
              password: field("password"),
              ...(signup && { name: field("name") }),
            },
            signup ? invite || field("setup").trim() : undefined,
          );
      if (result.twoFactorRedirect) return setFactor(true);
      if (!(await getToken())) {
        setFirstRun(false);
        setSignup(false);
        throw new Error("Session unavailable");
      }
    });
  };
  const externalLogin = (name: string) =>
    run(async () => {
      const callback = new URL("/login", window.location.origin);
      callback.searchParams.set("pathname", pathname);
      const { url } = await identityRequest("auth/sign-in/social", {
        provider: name,
        ...(invite && logins.includes(name) && { requestSignUp: true, additionalData: { invitationCode: invite } }),
        callbackURL: callback.href,
        disableRedirect: true,
      });
      if (new URL(url).protocol !== "https:")
        throw new Error("Invalid authorization URL");
      window.location.assign(url);
    });
  if (isLoading || checking) return <InlineLoading />;
  if (isAuthenticated) return <Redirect to={firstRun ? "/onboarding/?detail=first" : pathname} />;
  if (requiresHttps()) return (
    <main className={styles.sheet}>
      <div className={styles.form}>
        <h1>{t("Secure connection required")}</h1>
        <p>{t("Enable HTTPS for both domains in Dokploy before signing in.")}</p>
        <Anchor href={"https://" + window.location.host}>{t("Open secure site")}</Anchor>
      </div>
    </main>
  );
  return (
    <main className={styles.page}>
      <div className={styles.landscape} />
      <label className={styles.language}>
        <AppIcon icon={IconWorld} />
        <NativeSelect
          aria-label={t("Language")}
          value={i18n.language in languages ? i18n.language : "en"}
          onChange={(event) => void i18n.changeLanguage(event.target.value)}
        >
          {Object.entries(languages).map(([code, value]) => (
            <option key={code} value={code}>
              {value.original}
            </option>
          ))}
        </NativeSelect>
      </label>
      <section className={styles.sheet}>
        <div className={styles.form}>
          <img className={styles.logo} src="/icon-192.png" alt="" />
          {firstRun ? (
            <>
              <div className={styles.ready}>
                <AppIcon icon={IconCircleCheck} />
                {t("Server and database connected")}
              </div>
              <h1>{t("Set up Hallo Inge")}</h1>
              <p>{t("Create your first account. Next, set up a profile and connect a device.")}</p>
            </>
          ) : (
            <h1>{t("Welcome to")}<br /><span>Hallo Inge</span></h1>
          )}
          {!firstRun && !factor && !invite && <Disclosure>
            <DisclosureTrigger>{t("Open an invitation from a message")}</DisclosureTrigger>
            <Form data-sentry-block="" onSubmit={event => {
              event.preventDefault();
              const text = String(new FormData(event.currentTarget).get("message") || "");
              const found = invitationText(text, import.meta.env.REACT_APP_AUTH_REDIRECT_URL || location.origin);
              setInvalidInvite(!found);
              if (!found) return;
              event.currentTarget.reset();
              setPasted(found);
              setSignup(true);
              setError(false);
            }}>
              <TextInput name="message" labelText={t("Invitation link, message or invitation code")} autoComplete="off" maxLength={4096} required />
              {invalidInvite && <Callout kind="warning">{t("Paste one invitation for this companion app.")}</Callout>}
              <Button type="submit" kind="secondary" disabled={busy}>{t("Use invitation")}</Button>
            </Form>
          </Disclosure>}
          {pasted && !factor && <Button type="button" kind="secondary" disabled={busy}
            onClick={() => { setPasted(null); setSignup(false); }}>{t("Remove invitation")}</Button>}
          {firstRun ? null : pasted && !pasted.path ? (
            <Callout kind="warning">{t("Code recognised. Use the email address that received the invitation. Then open the full invitation link to join the group.")}</Callout>
          ) : pathname.includes("invite") ? (
            <Callout kind="warning">
              <Trans>Please register first to accept the invitation.</Trans>
            </Callout>
          ) : (
            <p>
              {t("Stay in touch, share photos and plan appointments together.")}
            </p>
          )}
          <Form key={firstRun ? "first" : "login"} className={styles.actions} onSubmit={submit}>
            {factor ? (
              <TextInput
                labelText={backup ? t("Recovery code") : t("Authenticator code")}
                name="code"
                autoComplete="one-time-code"
                required
              />
            ) : (
              <>
                {signup && (
                  <TextInput labelText={t("Name")} name="name" autoComplete="name" pattern=".*\S.*" required />
                )}
                <TextInput
                  labelText={t("Email")}
                  name="email"
                  type="email"
                  autoComplete="username"
                  required
                />
                <TextInput
                  labelText={t("Password")}
                  name="password"
                  type="password"
                  minLength={12}
                  maxLength={128}
                  autoComplete={signup ? "new-password" : "current-password"}
                  helperText={firstRun && t("At least 12 characters")}
                  required
                />
                {signup && !invite && (
                  <TextInput
                    labelText={t("Setup code")}
                    name="setup"
                    type="password"
                    autoComplete="off"
                    helperText={firstRun && t("On Hallo Inge Home, tap Show setup code on the device. In Dokploy, copy BETTER_AUTH_SETUP_TOKEN from Environment.")}
                    required
                  />
                )}
              </>
            )}
            {error && (
              <Callout kind="error">
                {t("Please check your details and try again.")}
              </Callout>
            )}
            <Button
              large
              type="submit"
              id="loginButton"
              disabled={busy}
              icon={<AppIcon icon={IconArrowRight} />}
            >
              {firstRun ? t("Create account and continue") : signup ? t("Create account") : t("Login")}
            </Button>
            {!factor && !firstRun && logins.map(name => <Button key={name}
              type="button" kind="secondary" disabled={busy} onClick={() => externalLogin(name)}>
              {name === "apple" ? t("Sign in with Apple") : t("Sign in with Google")}
            </Button>)}
            {provider && !factor && !firstRun && (
              <Button
                type="button"
                kind="secondary"
                disabled={busy}
                onClick={() => externalLogin(provider)}
              >
                {t("Sign in with OIDC")}
              </Button>
            )}
            {factor && (
              <Button
                type="button"
                kind="secondary"
                onClick={() => setBackup(!backup)}
              >
                {backup ? t("Authenticator code") : t("Recovery code")}
              </Button>
            )}
            <Button
              type="button"
              id="signupButton"
              kind="secondary"
              disabled={busy}
              icon={<AppIcon icon={IconUserPlus} />}
              onClick={() => {
                setFirstRun(false);
                setSignup(!factor && !signup);
                setFactor(false);
                setError(false);
              }}
            >
              {firstRun ? t("I already have an account") : signup || factor ? t("Back") : t("New Account")}
            </Button>
          </Form>
        </div>
      </section>
    </main>
  );
}
