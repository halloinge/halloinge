import React from "react";
import { useForm } from "react-hook-form";
import { useHistory, useLocation } from "react-router-dom";
import { Trans, useTranslation } from "react-i18next";
import { AppIcon } from "ui/AppIcon";
import { IconChevronRight } from "@tabler/icons-react";
import SetupLayout from "../SetupLayout";
import { LoginWrapperTitle } from "components/AuthWrapper";
import SubmitWrapper from "components/SubmitWrapper";
import { Button, TextInput, Form } from "ui";
import type { GroupDraft } from "../Organization";

type Names = { firstName: string; lastName: string };
export type PatientDraft = GroupDraft & Partial<Names> & { self?: boolean };

export default function Patient() {
  const history = useHistory();
  const { state } = useLocation<PatientDraft>();
  const { t } = useTranslation();
  const group: GroupDraft = {
    action: state?.action || "private",
    name: state?.name,
    first: state?.first,
  };
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Names>({
    defaultValues: {
      firstName: state?.firstName || "",
      lastName: state?.lastName || "",
    },
  });
  const required = (value: string) => !!value.trim() || t("Required");

  function next({ firstName, lastName }: Names) {
    history.replace("/onboarding/device", {
      ...group,
      firstName: firstName.trim(),
      lastName: lastName.trim(),
    });
  }

  return (
    <SetupLayout
      step={2}
      showBackLink
      backLinkText={<Trans>Back</Trans>}
      backLink={{ pathname: "/onboarding", state: group }}
    >
      <LoginWrapperTitle kind="small">
        <Trans>What is the patients name?</Trans>
      </LoginWrapperTitle>
      <Form onSubmit={handleSubmit(next)}>
        <TextInput
          labelText={<Trans>First name</Trans>}
          {...register("firstName", { validate: required })}
          invalid={errors.firstName}
          invalidText={errors.firstName?.message}
        />
        <TextInput
          labelText={<Trans>Last name</Trans>}
          {...register("lastName", { validate: required })}
          invalid={errors.lastName}
          invalidText={errors.lastName?.message}
        />
        <SubmitWrapper>
          <Button
            kind="tertiary"
            onClick={() =>
              history.replace("/onboarding/device", { ...group, self: true })
            }
          >
            <Trans>I`m the patient</Trans>
          </Button>
          <Button
            type="submit"
            large
            data-testid="crud-submit-button"
            icon={<AppIcon icon={IconChevronRight} />}
          >
            <Trans>Continue</Trans>
          </Button>
        </SubmitWrapper>
      </Form>
    </SetupLayout>
  );
}
