import React from "react";
import { useForm } from "react-hook-form";
import { useHistory, useLocation } from "react-router-dom";
import { Trans, useTranslation } from "react-i18next";
import { AppIcon } from "ui/AppIcon";
import { IconChevronRight, IconHome, IconUserHeart } from "@tabler/icons-react";
import SetupLayout from "../SetupLayout";
import { LoginWrapperTitle } from "components/AuthWrapper";
import MultiCheckbox from "components/MultiCheckbox";
import { organizationsApi } from "ducks/organizationsApi";
import useAccount from "helpers/useAccount";
import { Button, InputGroup, TextInput, Form } from "ui";
import styles from "./createOrganization.module.scss";

export type GroupDraft = {
  action: "private" | "professional";
  name?: string;
  first?: boolean;
};

export default function CreateOrganization() {
  const { t } = useTranslation();
  const history = useHistory();
  const { deviceOrigin, user } = useAccount();
  const { state, search } = useLocation<GroupDraft>();
  const first =
    state?.first || new URLSearchParams(search).get("detail") === "first";
  const groups = organizationsApi.useGetAllOrganizationsQuery();
  const hasOverview = groups.data?.length > 0;
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<GroupDraft>({
    defaultValues: {
      action: state?.action || "private",
      name: state?.name || "",
    },
  });
  const professional = watch("action") === "professional";

  function next({ action, name }: GroupDraft) {
    // Replace each step so names never travel in URLs or linger in earlier steps.
    history.replace("/onboarding/patient", {
      first,
      action,
      name: action === "professional" ? name?.trim() : undefined,
    });
  }

  return (
    <SetupLayout
      step={1}
      showBackLink
      backLink={
        hasOverview
          ? { pathname: "/", search: "?show=always" }
          : { pathname: "/account" }
      }
      backLinkText={
        hasOverview ? <Trans>Overview</Trans> : <Trans>Account</Trans>
      }
    >
      <LoginWrapperTitle kind="small">
        {first ? <Trans>Welcome!</Trans> : <Trans>Create new group</Trans>}
      </LoginWrapperTitle>

      {first && (
        <p>
          <Trans>Set up a profile, then connect a device now or later.</Trans>
        </p>
      )}
      {first && deviceOrigin && (
        <p>
          {t("Your group will be created with the first profile.")}
          {user?.["https://halloinge.com/roles"]?.includes("runner-admin") &&
            " " + t("You can approve Docker images in the app store.")}
        </p>
      )}
      <Form onSubmit={handleSubmit(next)}>
        {!first && (
          <InputGroup className={styles.usageKind}>
            <MultiCheckbox
              labelText={<Trans>Private Usage</Trans>}
              id="private"
              value="private"
              icon={<AppIcon icon={IconHome} />}
              type="radio"
              className={styles.usageEntry}
              {...register("action")}
            />
            <MultiCheckbox
              labelText={<Trans>Professional Usage</Trans>}
              id="professional"
              value="professional"
              icon={<AppIcon icon={IconUserHeart} />}
              type="radio"
              className={styles.usageEntry}
              {...register("action")}
            />
          </InputGroup>
        )}
        {professional && (
          <TextInput
            invalid={errors.name}
            invalidText={errors.name?.message}
            labelText={<Trans>Name of the organization</Trans>}
            helperText={
              <Trans>This feature is currently a beta test only.</Trans>
            }
            {...register("name", {
              validate: (value) => !!value?.trim() || t("Please enter a name"),
            })}
          />
        )}
        <Button
          type="submit"
          large
          data-testid="crud-submit-button"
          icon={<AppIcon icon={IconChevronRight} />}
        >
          <Trans>Continue</Trans>
        </Button>
      </Form>
    </SetupLayout>
  );
}
