import React from "react";
import { Stack } from "ui";
import { useLocation, useParams } from "react-router-dom";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";

/** Shared layout for app pages whose actions take effect immediately. */
export default function AppSettingsPanel({
  title,
  children,
  embedded = false,
}: {
  title: React.ReactNode;
  children: React.ReactNode;
  embedded?: boolean;
}) {
  const { organization } = useParams<{ organization: string }>();
  const location = useLocation();

  if (embedded)
    return (
      <Stack as="section" aria-label={typeof title === "string" ? title : undefined}>
        {children}
      </Stack>
    );

  return (
    <SettingsContentWrapper
      allowScroll
      hideDelete
      hideSubmitButton
      sidebarBackButtonTitle="Apps"
      overviewUrl={`/${organization}/apps${location.search}`}
      title={title}
    >
      <Stack>{children}</Stack>
    </SettingsContentWrapper>
  );
}
