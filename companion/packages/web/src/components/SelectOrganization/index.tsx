import Repeater from "components/Repeater";
import React from "react";
import { NavLink, Redirect, useLocation } from "react-router-dom";
import LoginWrapper, { LoginWrapperTitle } from "components/AuthWrapper";
import styles from "./styles.module.scss";
import {
  Callout,
  InlineLoading,
  Item,
  PageLoading,
} from "ui";
import { AppIcon } from "ui/AppIcon";
import {
  IconBuildingHospital,
  IconChevronRight,
  IconUser,
  IconUsers,
  IconUsersGroup,
} from "@tabler/icons-react";
import ButtonRouter from "components/ButtonRouter";
import qs from "qs";
import { Trans } from "react-i18next";
import OrganizationName from "components/OrganizationName";
import { organizationsApi } from "ducks/organizationsApi";
import Status from "components/Status";
import HelmetTitle from "components/HelmetMeta/HelmetTitle";
import LoginImage from "components/Login/LoginImage";

export default function SelectOrganization() {
  const location = useLocation();
  const { show, action } = qs.parse(location.search, {
    ignoreQueryPrefix: true,
  });

  const allQuery = organizationsApi.useGetAllOrganizationsQuery();
  const { data = [] } = allQuery;

  if (data.length === 1 && show !== "always") {
    return <Redirect to={`/${data[0].id}`} />;
  }

  if (data.length === 0 && allQuery.isSuccess === true && show !== "always") {
    return <Redirect to="/onboarding/?detail=first" />;
  }

  const dataFiltered = data;

  return (
    <LoginWrapper
      showBackLink
      // hideImageMobile
      customBack={(props) => (
        <ButtonRouter
          {...props}
          icon={<AppIcon icon={IconUser} />}
          iconReverse={false}
          to="/account"
        >
          <Trans>Account</Trans>
        </ButtonRouter>
      )}
      rightSide={<LoginImage />}
    >
      <HelmetTitle>Select group</HelmetTitle>
      <Status query={allQuery} forceDebug components={{ Loading: PageLoading }}>
        {data.length === 0 ? (
          <>
            <Callout
              title={<Trans>Get started</Trans>}
              kind="info"
              className={styles.getStarted}
              subtitle={
                <Trans>Create a group or get invited by another user.</Trans>
              }
            ></Callout>
            <ButtonRouter
              to="/onboarding"
              icon={<AppIcon icon={IconChevronRight} />}
              large
            >
              <Trans>Create group</Trans>
            </ButtonRouter>
          </>
        ) : (
          <>
            <LoginWrapperTitle id="select-organization-title">
              <Trans>Your groups</Trans>
            </LoginWrapperTitle>

            {action === "orgDeleted" && (
              <Callout
                className={styles.deleteOrg}
                title={<Trans>Group deleted</Trans>}
                kind="info"
                subtitle={<Trans>The group was successfully deleted</Trans>}
              ></Callout>
            )}
            {data && (
              <Repeater
                addButtonText={<Trans>Create new group</Trans>}
                addButtonTo="/onboarding"
                addButtonAddition={
                  allQuery.isLoading ? (
                    <InlineLoading description="Loading..." />
                  ) : undefined
                }
              >
                {dataFiltered.map((e) => (
                  <NavLink to={`${e.id}`} key={e.id}>
                    <Item
                      image={
                        <AppIcon
                          icon={
                            e.kind === "private"
                              ? IconUsers
                              : e.kind === "professional"
                                ? IconBuildingHospital
                                : IconUsersGroup
                          }
                          className={styles.icon}
                        />
                      }
                      title={<OrganizationName organization={e} />}
                      kind="horizontal"
                      wrapper="repeater"
                    >
                      {e.meta?.description ? (
                        e.meta.description
                      ) : e.kind === "private" ? (
                        <Trans>Private Group</Trans>
                      ) : e.kind === "professional" ? (
                        <Trans>Professional Organization</Trans>
                      ) : null}
                    </Item>
                  </NavLink>
                ))}
              </Repeater>
            )}
          </>
        )}
      </Status>
      <br />
    </LoginWrapper>
  );
}
