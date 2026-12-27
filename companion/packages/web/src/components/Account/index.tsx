import { MobilePushSettings } from "helpers/notifications/NativePush";
import React, { useEffect } from "react";
import {
  Callout,
  Button,
  Checkbox,
  Tag,
  TextInput,
  InputGroup,
  Link,
  Story,
  useTheme,
  Select,
  SelectItem,
} from "ui";
import MultiCheckbox from "components/MultiCheckbox";
import { accountsApi } from "ducks/accounts";
import { Trans, useTranslation } from "react-i18next";
import useQs from "helpers/useQs";
import useSettingsForm from "helpers/useSettingsFormNew";
import { SettingsGlobal } from "components/Settings/SettingsWithSidebar";
import styles from "./styles.module.scss";
import { useHistory } from "react-router";
// import SettingsSubmitButton from "components/SettingsContent/SettingsSubmitButton";
import { AppIcon } from "ui/AppIcon";
import { IconCpu, IconLogout, IconMoon, IconRefresh, IconSunHigh, IconTools } from "@tabler/icons-react";

import FormRow from "components/FormRow";
import { Col } from "react-flexbox-grid";
//import GenderPicker from "components/GenderPicker";
import { notificationsApi } from "ducks/notificationsApi";
import Status from "components/Status";
import ButtonRouter from "components/ButtonRouter";
import DeleteModal from "components/DeleteModal";
import { useCurrentAccount, useDebug, useDemo } from "helpers/useCurrentUser";
import NotificationCheckbox from "./NotificationCheckbox";
import { providerList } from "helpers/providerLookup";
import useAccount from "helpers/useAccount";
import { devicesNotificationsApi } from "ducks/devicesNotificationsApi";
import HelmetTitle from "components/HelmetMeta/HelmetTitle";
// import LoginImage from "components/Login/LoginImage";
import JsonViewer from "components/JsonViewer";
// import ReactJson from "react-json-view";
import languages from "translation/languages";
import EnableMfaButton from "components/Mfa";
import ApiManager from "./ApiManager";
// import MultiCheckboxWrapper from "components/MultiCheckbox/MultiCheckboxWrapper";

export default function AccountPage() {
  const history = useHistory();
  const account = useAccount();
  const { refetch } = useCurrentAccount();
  const { getToken, logout, user } = account;


  const settings = useTheme();

  const store = useSettingsForm({
    api: accountsApi,
    id: user.sub,
    //preventReset: true,
    prepareFormEntry: (values) => {
      return {
        ...values?.app_metadata,
        colorscheme: settings.theme,
        family_name:
          values?.app_metadata?.last_name ||
          values?.family_name ||
          values?.last_name,
        given_name:
          values?.app_metadata?.first_name ||
          values?.given_name ||
          values?.first_name,
        email: values?.email,
        notification: values?.notification,
      };
    },
    idElement: (entry) => entry?.user_id,
    prepareSubmit: (values, entryData) => {
      settings.setTheme(values?.colorscheme);
      return {
        // gender: values.gender,
        language: values.language,
        family_name: values.family_name,
        given_name: values.given_name,
        debug: values.debug,
        email: values.email,
        demo: values.demo,
        id: entryData.user_id,
        notification: values?.notification,
      };
    },
    customDeleteRedirect: () => {
      history.push("/?show=always&action=userDeleted");
    },
    customOverviewUrl: `/`,
  });

  const {
    singleQuery,
    resultUpdateSingle,
    form: {
      register,
      watch,
      formState: { errors },
    },
  } = store;

  useEffect(() => {
    let active = true;
    void getToken().then((authenticated) => {
      if (active && authenticated) refetch();
    });
    return () => { active = false; };
  }, [getToken, refetch, resultUpdateSingle.data?.app_metadata?.language]);

  const provider = singleQuery.data?.identities?.[0]?.provider;

  const { previousPath, organization } = useQs();
  const debug = watch("debug");
  const theme = watch("colorscheme");
  const language = watch("language");
  const { t, i18n } = useTranslation();
  const { setTheme } = settings;
  useEffect(() => {
    setTheme(theme);
  }, [setTheme, theme]);

  useEffect(() => {
    if (
      resultUpdateSingle.isSuccess &&
      language &&
      i18n.language !== language
    ) {
      i18n.changeLanguage(language);
    }
  }, [i18n, language, resultUpdateSingle.isSuccess]);

  const [sendDefaultNotification, sendDefaultNotificationResult] =
    notificationsApi.useSendDefaultNotificationMutation();

  const [deleteUser, deleteUserResult] =
    accountsApi.useDeleteCurrentUserMutation();

  const notifications =
    devicesNotificationsApi.useGetAllDevicesNotificationsQuery(undefined, { skip: !debug });

  const isDebug = useDebug();
  const isDemo = useDemo();

  useEffect(() => {
    if (deleteUserResult.isSuccess === true) {
      logout();
    }
  }, [deleteUserResult.isSuccess, logout]);

  const backLink = previousPath
    ? (previousPath as string)
    : organization
      ? `${organization}/advanced`
      : "/";
  /*  showBackLink
      // hideImageMobile

      backLinkIconReverse={true}
      // rightSide={<LoginImage />}
      rightSide={false} */
  return (
    <>
      <HelmetTitle>
        Account Settings
      </HelmetTitle>
      <SettingsGlobal
        {...store}
        overviewUrl={backLink}
        sidebarBackButtonTitle={
          <Trans>{previousPath || organization ? `Back` : "Overview"}</Trans>
        }
        title={
          <Trans>
            Account Settings
          </Trans>
        }
        customDelete={
          <div>
            <Button
              kind="tertiary"
              icon={<AppIcon icon={IconLogout} />}
              onClick={() => logout()}
            >
              <Trans>Logout</Trans>
            </Button>
          </div>
        }
      >
        <>
          {isDebug && (
            <Callout
              kind="info"
              title={<Trans>Debug mode enabled</Trans>}
            ></Callout>
          )}
          {isDemo && <div>Demo mode enabled</div>}

          <FormRow>
            <Col xs={12} md={6}>
              <TextInput
                labelText={<Trans>First name</Trans>}
                {...register("given_name", {
                  //  required: t("Enter a first name"),
                })}
                invalid={errors?.given_name}
              />
            </Col>
            <Col xs={12} md={6}>
              <TextInput
                labelText={<Trans>Last name</Trans>}
                {...register("family_name", {
                  // required: t("Enter a last name"),
                })}
                invalid={errors?.family_name}
              />
            </Col>
          </FormRow>

          {provider === "apple" ||
          provider === "google" ||
          provider === "google-oauth2" ? (
            <div className={styles.loginProvider}>
              <AppIcon
                icon={providerList[provider]?.icon}
                className={styles.loginProviderIcon}
              />
              <span>
                Angemeldet mit <Trans>{providerList[provider]?.name}</Trans>
                <br />
                <Link
                  href={providerList[provider]?.manageLink}
                  target="_blank"
                  className={styles.manageLink}
                >
                  <Trans>Manage account</Trans>
                </Link>
              </span>
            </div>
          ) : (
            <TextInput
              labelText={<Trans>Email</Trans>}
              readOnly {...register("email")}
            />
          )}
          {/* } <GenderPicker
            register={register}
            options={
              {
                //required: "Please enter a name",
              }
            }
          /> */}

          <InputGroup
            labelText={<Trans>Appearance</Trans>}
            className={styles.colorscheme + ` ui-input-group`}
          >
            <MultiCheckbox
              labelText={<Trans>Light</Trans>}
              value="light"
              type="radio"
              icon={<AppIcon icon={IconSunHigh} />}
              {...register("colorscheme")}
            />
            <MultiCheckbox
              labelText={<Trans>Dark</Trans>}
              value="dark"
              type="radio"
              icon={<AppIcon icon={IconMoon} />}
              {...register("colorscheme")}
            />
            <MultiCheckbox
              labelText={<Trans>Auto</Trans>}
              value="auto"
              type="radio"
              icon={<AppIcon icon={IconRefresh} />}
              {...register("colorscheme")}
            />
          </InputGroup>

          <Select
            labelText={
              <>
                <Trans>Language</Trans>
                {i18n.language !== "en" && " (language)"}
              </>
            }
            {...register("language")}
          >
            {Object.entries(languages).map(([key, language]: any) => (
              <SelectItem
                text={`${language.original} (${t(language.name)})${
                  language.experimental ? ` [experimental]` : ""
                }`}
                key={key}
                value={key}
              />
            ))}
          </Select>

          {/*<InputGroup
            kind="vertical"
            labelText={<Trans>Benachrichtigungen</Trans>}
            helperText={
              <>
                <Trans>
                  Wählen Sie welche Benachrichtigungen Sie erhalten möchten
                </Trans>{" "}
              </>
            }
          >*/}

          <MobilePushSettings />
              <h3>
                <Trans>Notifications</Trans>
              </h3>
              <NotificationCheckbox
                register={register}
                labelText={<Trans>Intake too late</Trans>}
                description={
                  <Trans>Get notified if an intake was forgotten</Trans>
                }
                name="intake-reminder"
              />

              <NotificationCheckbox
                labelText={<Trans>Pending intake</Trans>}
                description={<Trans>Notification for each intake time</Trans>}
                register={register}
                name="intake"
              />
              <NotificationCheckbox
                labelText={<Trans>Battery low</Trans>}
                description={<Trans>Warning when the battery is low</Trans>}
                register={register}
                name="battery"
              />
          {(import.meta.env.MODE === "development" || account.isDebug) && (
            <>
              <h3>Developers</h3>
              <Checkbox
                labelText={<Trans>Enable debug and developer settings</Trans>}
                type="checkbox"
                id="debug"
                placeholder="debug"
                {...register("debug", {})}
              />
            </>
          )}
          {/*<Checkbox
            labelText={<Trans>Demo mode</Trans>}
            type="checkbox"
            id="demo"
            placeholder="demo"
            {...register("demo", {})}
          />*/}
          <Callout
            kind="error"
            title={<Trans>Delete Account</Trans>}
            icon={false}
            // advancedActions
            actions={
              <DeleteModal
                customDeleteQuestionTitle={<Trans>Delete Account</Trans>}
                customDeleteQuestion={
                  <Trans>
                    This will delete your user account and will remove the
                    connection to all the data inside your groups/organizations.
                  </Trans>
                }
                deleteValidationQuestionValue={t("Delete Account")}
                customButton={
                  <Button
                    kind="danger--primary"
                    type="button"
                  >
                    <Trans>Delete Account</Trans>
                  </Button>
                }
                deleteEntry={deleteUser}
              />
            }
            subtitle={
              <>
                <Trans>
                  Deleting your account will delete this user and removes all
                  access.
                </Trans>
              </>
            }
          />
          <h3>
            <Trans>Advanced Settings</Trans>
          </h3>

          <EnableMfaButton />
          {account.user["https://halloinge.com/roles"] &&
            account.user["https://halloinge.com/roles"].includes(
              "admin",
            ) && (
              <div>
                <ButtonRouter
                  to="/admin"
                  icon={<AppIcon icon={IconTools} />}
                >
                  Admin
                </ButtonRouter>
              </div>
            )}

          <ApiManager />

          {account.user["https://halloinge.com/roles"] &&
            account.user["https://halloinge.com/roles"].includes(
              "admin",
            ) && (
              <div>
                <ButtonRouter
                  to="/ai"
                  icon={<AppIcon icon={IconCpu} />}
                >
                  AI
                </ButtonRouter>
              </div>
            )}
          {import.meta.env.DEV && import.meta.env.MODE !== "playwright" && debug && (
            <Story className={styles.developer}>
              <h2>
                <Trans>Developer Settings</Trans>
              </h2>
              {user["https://halloinge.com/roles"] && (
                <>
                  {user["https://halloinge.com/roles"].map((e, i) => (
                    <Tag key={i}>{e}</Tag>
                  ))}
                </>
              )}
              <h3>
                <Trans>Notifications</Trans>
              </h3>
              <JsonViewer src={notifications} collapsed />
              <h3>
                <Trans>Current User</Trans>
              </h3>
              <JsonViewer src={user} collapsed />
              <h3>
                <Trans>Management</Trans>
              </h3>

              <Button onClick={sendDefaultNotification}>
                <Trans>sendPushNotification</Trans>
              </Button>
              <JsonViewer src={sendDefaultNotificationResult?.data} />
              <Status
                fetching={
                  <div>
                    <Trans>Loading...</Trans>
                  </div>
                }
                query={sendDefaultNotificationResult}
                showContent
              ></Status>
              <br />
              <br />
              <h3>
                <Trans>Release version:</Trans> {import.meta.env.REACT_APP_NAME}{" "}
                {import.meta.env.REACT_APP_VERSION}
              </h3>
            </Story>
          )}
          {/* <SettingsSubmitButton
            {...store}
            title={<Trans>Update Account</Trans>}
          /> */}
        </>
      </SettingsGlobal>
    </>
  );
}
