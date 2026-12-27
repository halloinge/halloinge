import {
  PageLoading,
  Button,
  TextInput,
  Callout,
  DateTimeField,
  TextArea,
  Checkbox,
  // TextArea,
  // Checkbox,
} from "ui";
import useSettingsForm from "helpers/useSettingsFormNew";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import { Trans, useTranslation } from "react-i18next";
import { AppIcon } from "ui/AppIcon";
import {
  IconChevronRight,
  IconCircleCheck,
  IconCircleX,
  IconNurse,
  IconReportMedical,
  IconStethoscope,
  IconUserCircle,
  IconUserHeart,
  IconUserSearch,
} from "@tabler/icons-react";
import { useDispatch } from "react-redux";
import AdressInput from "components/inputs/AddressInputs";
import { Col } from "react-flexbox-grid";
import MultiCheckbox from "components/MultiCheckbox";
import styles from "./styles.module.scss";
import React, { useEffect } from "react";
import { useHistory, useParams } from "react-router-dom";
import Avatar from "components/Avatar";
import useCurrentUser from "helpers/useCurrentUser";
import {
  useActiveUserDevice,
  useUsersWithCurrentOrganization,
} from "helpers/useUsers";
import ButtonRouter from "components/ButtonRouter";
import DeviceIcon from "components/DeviceIcon";
import FormRow from "components/FormRow";
import DeleteModal from "components/DeleteModal";
import { usersApi } from "ducks/usersApi";
import MultiCheckboxWrapper from "components/MultiCheckbox/MultiCheckboxWrapper";
import useCurrentOrganization from "helpers/organizations/useCurrentOrganization";
import { UserName, UserNameNew, userNameString } from "components/UserName";
import TimezoneSelect from "components/inputs/TimezoneSelect";
import { Controller } from "react-hook-form";

import globalState from "ducks/globalState";
import GenderPicker from "components/inputs/GenderPicker";
import AddIcon from "components/Settings/components/AddIcon";
import { DeleteQuestionTitle as DeleteQuestionTitleOriginal } from "components/DeleteModal";
import { generateUserName } from "components/UserName/generateUserName";
import TextInputWithCopy from "components/inputs/TextInputWithCopy";

function EntryName({ entry }: any) {
  return <UserName id={entry?.id} />;
}

function NewEntrySuccess(props: any) {
  const { entryData, defaultComponents } = props;
  if (entryData?.role === "patient")
    return <defaultComponents.NewEntrySuccess {...props} />;
  return <div>Die Einladung wurde versendet.</div>;
}

function DeleteQuestion(props: any) {
  const { entryData, urlId } = props;
  const activeUserDevice = useActiveUserDevice();
  const adminUsers = useUsersWithCurrentOrganization({ role: "admin" });
  const currentUser = useCurrentUser();

  const USERNAME = generateUserName(entryData);

  return activeUserDevice.data && activeUserDevice.data.length !== 0 ? (
    <Trans>Please remove the connected device first.</Trans>
  ) : adminUsers.length < 2 && entryData && entryData.role === "admin" ? (
    <Trans>You need to add another admin first.</Trans>
  ) : currentUser.data?.id === urlId ? (
    <Trans>Do you want to leave the organization?</Trans>
  ) : entryData?.status === "invited" ? (
    <Trans>Are you sure that you want to remove the invitation?</Trans>
  ) : (
    <Trans i18nKey="deleteQuestionRemove" values={{ USERNAME: USERNAME }}>
      Are you sure that you want to remove <b>{USERNAME}</b> from the
      organization?
    </Trans>
  );
}

function DeleteQuestionTitle(props: any) {
  const { entryData, urlId } = props;
  const activeUserDevice = useActiveUserDevice();
  const adminUsers = useUsersWithCurrentOrganization({ role: "admin" });
  const currentUser = useCurrentUser();

  return activeUserDevice.data && activeUserDevice.data.length !== 0 ? (
    <Trans>User still has connected devices</Trans>
  ) : adminUsers.length < 2 && entryData && entryData.role === "admin" ? (
    <Trans>Last Admin can not be removed</Trans>
  ) : currentUser.data?.id === urlId ? (
    <Trans>Exit organization</Trans>
  ) : (
    <DeleteQuestionTitleOriginal {...props} />
  );
}

export default function SettingsUsersDetail() {
  const { entry, organization } = useParams();
  const history = useHistory();
  const { t } = useTranslation();
  const dispatch = useDispatch();

  const activeUserDevice = useActiveUserDevice();
  const currentOrganization = useCurrentOrganization();
  const adminUsers = useUsersWithCurrentOrganization({ role: "admin" });
  const currentUser = useCurrentUser();

  const prepareSubmit = (values, entryData, { urlId }) => {
    if (role !== "patient" && urlId === "new") {
      return { email: values.email, category: "relative", role: "user" };
    }
    delete values.owner;
    delete values.status;
    delete values.auth0User;
    const { ...newValues } = values;
    return newValues;
  };

  const store = useSettingsForm({
    api: usersApi,
    url: `/${organization}/users`,
    prepareSubmit,
    newEntryData: { role: "patient" },

    prepareFormEntry: (values) => {
      const timezone = values?.timezone ? values?.timezone : "Europe/Berlin";
      const role = values?.role ? values?.role : "patient";
      const category = values?.category ? values?.category : "patient";
      return { ...values, timezone, role, category };
    },
    entryName: (entry) => userNameString({ id: entry?.id }),
    customDeleteRedirect: ({ defaultRedirect, urlId }) => {
      if (currentUser.data?.id === urlId) history.push(`/`);
      else history.push(defaultRedirect);
    },
  });

  const {
    urlId,
    entryData,
    organizationId,
    form: {
      setValue,
      control,
      register,
      watch,
      formState: { errors },
    },
  } = store;

  const role = watch("role");
  const categoryWatch = watch("category");

  useEffect(() => {
    if (role === "patient" && urlId === "new") setValue("category", "patient");
  }, [role, setValue, urlId]);

  useEffect(() => {
    if (entry && categoryWatch === "patient")
      dispatch(globalState.actions.setLastUser({ entry, kind: "user" }));
  }, [categoryWatch, dispatch, entry]);

  const [updateSingleUser] = usersApi.useUpdateSingleUsersMutation();

  const acceptOrganizationInvite = () => {
    updateSingleUser({
      values: {
        userId: urlId,
        organizationId: organizationId,
        status: "accept",
      },
    });
  };

  const categories = {
    patient: { icon: IconUserHeart },
    pharmacist: { icon: IconReportMedical },
    doctor: { icon: IconStethoscope },
    nurse: { icon: IconNurse },
    relative: { icon: IconUserSearch },
  };

  const categoryInputs = Object.entries(categories).map(([key, c]) => (
    <MultiCheckbox
      key={key}
      mobile="vertical"
      labelText={<Trans>{key}</Trans>}
      icon={<AppIcon icon={c.icon} />}
      id={key}
      value={key}
      type="radio"
      {...register("category")}
    />
  ));

  const inviteLabel = urlId === "new" && role !== "patient" ? <Trans>Invite</Trans> : undefined;
  const disableDelete =
    (activeUserDevice.data && activeUserDevice.data.length !== 0) ||
    (adminUsers.length < 2 && entryData && entryData.role === "admin")
      ? true
      : false;

  return (
    <SettingsContentWrapper
      {...store}
      disableDelete={disableDelete}
      components={{
        EntryName,
        NewEntrySuccess,
        DeleteQuestion,
        DeleteQuestionTitle,
      }}
      primaryButtonText={<Trans>Remove</Trans>}
      submitButtonTitle={inviteLabel}
      mobileSubmitButtonTitle={inviteLabel}
      customDeleteButtonText={<Trans>Remove user</Trans>}
      title={
        urlId === "new" && role === "patient" ? (
          <Trans>Create patient</Trans>
        ) : urlId === "new" ? (
          <Trans>Invite user</Trans>
        ) : (
          <UserNameNew user={entryData} />
        )
      }
    >
      {!entryData ? (
        <PageLoading />
      ) : (
        <>
          {urlId !== "new" && (
            <>
              {entryData?.role === "onlyself" && (
                <Callout
                  kind="warning"
                  title={
                    <>
                      <Trans>Experimental feature</Trans>:{" "}
                      <Trans>Limited access</Trans>
                    </>
                  }
                  subtitle={
                    <Trans>
                      The user can only view its own data and device.
                    </Trans>
                  }
                />
              )}
              {activeUserDevice.data?.id ? (
                <Callout
                  actions={
                    <ButtonRouter
                      withOrganization
                      isLink
                      icon={<AppIcon icon={IconChevronRight} />}
                      to={`/devices/${activeUserDevice.data.id}`}
                    >
                      <Trans>Go to device</Trans>
                    </ButtonRouter>
                  }
                  // advancedActions
                  title={<Trans>Associated device</Trans>}
                  subtitle={
                    <Trans i18nKey="userConnectedDevice">
                      The user has a connected{" "}
                      {{ NAME: t(activeUserDevice.data.kind) }}.
                    </Trans>
                  }
                  kind="info"
                  icon={
                    <DeviceIcon
                      device={activeUserDevice.data.kind}
                      className={styles.deviceIcon}
                    />
                  }
                />
              ) : entryData.category === "patient" ? (
                <Callout
                  kind="info"
                  actions={
                    <ButtonRouter
                      withOrganization
                      isLink
                      to={`/devices/new/?patient=${entryData.id}`}
                      icon={<AddIcon />}
                    >
                      <Trans>Add device</Trans>
                    </ButtonRouter>
                  }
                  // advancedActions
                  title={<Trans>No device setup</Trans>}
                  subtitle={<Trans>Add a device to this patient</Trans>}
                />
              ) : (
                <></>
              )}
            </>
          )}

          {currentUser.data?.id === urlId && (
            <Callout
              title={<Trans>This is your account</Trans>}
              subtitle={
                <Trans>
                  Change your language, etc. in the account settings.
                </Trans>
              }
              kind="info"
              actions={
                <ButtonRouter
                  isLink
                  to={`/account?previousPath=/${currentUser.data.organization}/users/${currentUser.data.id}`}
                  icon={<AppIcon icon={IconUserCircle} />}
                >
                  <Trans>Account settings</Trans>
                </ButtonRouter>
              }
              // advancedActions
            />
          )}
          {currentUser.data?.id === urlId &&
          entryData.status === "invited" &&
          urlId !== "new" ? (
            <Callout
              kind="info"
              actions={
                <>
                  <Button
                    onClick={acceptOrganizationInvite}
                    icon={<AppIcon icon={IconCircleCheck} />}
                  >
                    <Trans>Accept</Trans>
                  </Button>
                  <DeleteModal
                    {...store}
                    customButton={
                      <Button
                        kind="danger--primary"
                        icon={<AppIcon icon={IconCircleX} />}
                      >
                        <Trans>Reject</Trans>
                      </Button>
                    }
                  />
                </>
              }
              title={<Trans>Membership</Trans>}
              subtitle={<Trans>You are invited to join the group.</Trans>}
            />
          ) : entryData.status === "invited" ? (
            <>
              <Callout
                kind="info"
                title={<Trans>Waiting to join the group</Trans>}
                subtitle={
                  <Trans>
                    The user is invited to join the group, but has not yet
                    accepted to join this group.
                  </Trans>
                }
              />

              <TextInputWithCopy
                labelText={<Trans>Invite via link</Trans>}
                helperText={
                  <Trans>
                    The person with the unique link can join your group
                  </Trans>
                }
                copyButtonText={<Trans>Copy invite link</Trans>}
                tooltipContent={(copied) =>
                  copied ? (
                    <Trans>Link copied</Trans>
                  ) : (
                    <Trans>Click to copy link...</Trans>
                  )
                }
                value={`${import.meta.env.REACT_APP_AUTH_REDIRECT_URL}/${
                  entryData.organization
                }/invite/${entryData.inviteCode}`}
              />
            </>
          ) : null}

          {urlId === "new" && (
            <MultiCheckboxWrapper
              labelText={<Trans>What do you want to do?</Trans>}
              mobileVertical
              helperText={
                <Trans>
                  You can invite an existing user or create a patient.
                </Trans>
              }
            >
              <MultiCheckbox
                labelText={<Trans>Invite user</Trans>}
                value="user"
                icon={<AppIcon icon={IconNurse} />}
                type="radio"
                {...register("role")}
              />

              <MultiCheckbox
                labelText={<Trans>Add Patient</Trans>}
                value="patient"
                icon={<AppIcon icon={IconUserHeart} />}
                type="radio"
                {...register("role")}
              />
            </MultiCheckboxWrapper>
          )}
          {((urlId === "new" && role === "patient") || urlId !== "new") &&
          entryData.status !== "invited" ? (
            <>
              {(urlId === "new" || !entryData.owner) && (
                <FormRow>
                  <Col xs={12} md={6}>
                    <TextInput
                      labelText={<Trans>First name</Trans>}
                      {...register("meta.firstName")}
                    />
                  </Col>
                  <Col xs={12} md={6}>
                    <TextInput
                      labelText={<Trans>Last name</Trans>}
                      {...register("meta.lastName")}
                    />
                  </Col>
                </FormRow>
              )}
              {entry !== "new" && role !== "patient" && (
                <MultiCheckboxWrapper labelText={<Trans>Category</Trans>}>
                  {categoryInputs}
                </MultiCheckboxWrapper>
              )}

              {role === "patient" && (
                <>
                  <Controller
                    control={control}
                    name="meta.birthdate"
                    render={({ field }) => (
                      <DateTimeField
                        type="date"
                        label={<Trans>Birthdate</Trans>}
                        value={field.value}
                        initialMonth={new Date(1950, 0, 1)}
                        onChange={field.onChange}
                      />
                    )}
                  />
                  <GenderPicker register={register} name="meta.gender" />
                </>
              )}

              {categoryWatch === "patient" && (
                <>
                  <Controller
                    control={control}
                    name="timezone"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TimezoneSelect
                        onChange={(e) => onChange(e.utc[0])}
                        onBlur={onBlur}
                        value={value}
                        labelText={<Trans>Timezone</Trans>}
                        helperText={
                          <Trans>
                            Select the timezone where the device is in use
                          </Trans>
                        }
                      />
                    )}
                  />
                </>
              )}
              {currentOrganization.data?.kind === "professional" && (
                <h3>
                  <Trans>Contact information</Trans>
                </h3>
              )}
              <div>
                {urlId !== "new" && (
                  <>
                    {entryData && entryData.avatar ? (
                      <>
                        <Avatar
                          alt="avatar"
                          image={entryData.avatar}
                        />
                      </>
                    ) : (
                      <>
                        {/*<div className={styles.noImage}>
                          <Trans>No photo set</Trans>
                        </div>
                    <br />*/}
                      </>
                    )}
                    {/*<UploadButton
                  userImage={entryData?.avatar}
                  onUpload={(file) => {
                    dispatch(
                      users.actions.updateUserImage({
                        user: urlId,
                        bodyFormData: file,
                      })
                    );
                  }}
                />*/}
                  </>
                )}
              </div>
              {currentOrganization.data?.kind === "professional" && (
                <>
                  <h3>
                    <Trans>Address</Trans>
                  </h3>
                  <AdressInput register={register} />
                  {(categoryWatch === "patient" ||
                    (entry === "new" && categoryWatch === "patient")) && (
                    <>
                      <h3>
                        <Trans>Additional information</Trans>
                      </h3>
                      <TextArea
                        {...register("meta.contactPersons")}
                        labelText={<Trans>Contact persons</Trans>}
                      />
                      <TextArea
                        {...register("meta.treatingDoctor")}
                        labelText={<Trans>Treating doctor</Trans>}
                      />
                      <FormRow>
                        <Col xs={12} md={4}>
                          <TextInput
                            {...register("meta.insurance")}
                            labelText={<Trans>Insurance</Trans>}
                          />
                        </Col>
                        <Col xs={12} md={4}>
                          <TextInput
                            {...register("meta.insuranceNumber")}
                            labelText={<Trans>Insurance number</Trans>}
                          />
                        </Col>
                        <Col xs={12} md={4} className={styles.checkbox}>
                          <Checkbox
                            labelText={<Trans>Co-payment exemption</Trans>}
                            id="co-payment-payment"
                            {...register("meta.coPaymentExemption")}
                            value="true"
                          />
                        </Col>
                      </FormRow>

                      {/*<h3>
                        <Trans>Retirement home</Trans>
                      </h3>
                      <Checkbox
                        labelText={<Trans>Retirement home residents</Trans>}
                        id="retirement-home"
                        {...register("meta.retirementHomeResident")}
                        value="true"
                      />
                      <TextArea
                        {...register("meta.retirementHomeAddress")}
                        labelText={<Trans>Address</Trans>}
                      />
                      <TextArea
                        {...register("meta.incompatibilities")}
                        labelText={<Trans>Incompatibilities</Trans>}
                      />
                      <TextArea
                        {...register("meta.notes")}
                        labelText={<Trans>Notes</Trans>}
                    />*/}
                    </>
                  )}
                </>
              )}
            </>
          ) : (
            <div>
              <TextInput
                labelText={<Trans>email</Trans>}
                helperText={
                  <Trans>Enter the email of an user you want to invite.</Trans>
                }
                {...register("email", {
                  required: true,
                  // Invitation-only data must not be submitted for a patient.
                  shouldUnregister: true,
                })}
                invalid={errors?.email}
                placeholder={t("placeholder@placeholder.de")}
                invalidText={t("Please enter an email address")}
              />
            </div>
          )}
          {/* <SettingsSubmitButton
            {...store}
            title={
              urlId === "new" && role === "patient" ? (
                <Trans>Create patient</Trans>
              ) : urlId === "new" ? (
                <Trans>Invite user</Trans>
              ) : entryData?.status === "invited" ? (
                <Trans>Send again</Trans>
              ) : undefined
            }
          /> */}
        </>
      )}
    </SettingsContentWrapper>
  );
}
