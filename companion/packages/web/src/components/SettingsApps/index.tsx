import React, { useEffect, useMemo, useState } from "react";
import { NavLink, useHistory, useLocation, useParams } from "react-router-dom";
import { AppIcon } from "ui/AppIcon";
import { useIsDesktop } from "ui/platform";
import { PageLoading, ComboBox, Empty, InlineLoading, Item, LoadError } from "ui";
import Avatar from "components/Avatar";
import SettingsSidebar from "components/Settings/SettingsWithSidebar";
import { UserNameNew } from "components/UserName";
import { marketplaceApi } from "ducks/marketplace";
import { useUsersRequest } from "helpers/useUsers";
import { Trans, useTranslation } from "react-i18next";
import { canonicalSettingsEntry } from "./settingsRoutes";
import { createAppSearchIndex, searchApps } from "./appSearch";
import { apps, appGroups } from "./registry";
import styles from "./styles.module.scss";

export type { AppId } from "./registry";

// Observe the store cache without subscribing to requests. Keep only app names
// when returning to the mobile sidebar, never list entries or card text.
function useImportedAppNames(patientId?: string) {
  const { currentData, isError } = marketplaceApi.endpoints.getMarketplace.useQueryState(
    patientId, { skip: !patientId }
  );
  const [index, setIndex] = useState<{ patientId: string; names: string[] }>();
  useEffect(() => {
    if (!patientId || isError) setIndex(undefined);
    else if (currentData) {
      const names = currentData.installations
        .filter(app => app.source !== "catalog")
        .map(app => app.package.manifest.name);
      setIndex({ patientId, names });
    } else {
      setIndex(previous => previous?.patientId === patientId ? previous : undefined);
    }
  }, [patientId, currentData, isError]);
  return !isError && patientId && index?.patientId === patientId ? index.names : undefined;
}

export default function SettingsApps() {
  const { organization, entry } = useParams<{
    organization: string;
    entry?: string;
  }>();
  const history = useHistory();
  const location = useLocation();
  const isDesktop = useIsDesktop();
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const users = useUsersRequest();
  const peopleLoading = users.isFetching && !users.currentData;
  const patients = useMemo(
    () =>
      (users.currentData || []).filter((user) => user.category === "patient"),
    [users.currentData]
  );
  const requestedPatient =
    new URLSearchParams(location.search).get("patient")?.trim() || null;
  const patient = requestedPatient
    ? patients.find(({ id }) => id === requestedPatient)
    : patients[0];
  const importedNames = useImportedAppNames(patient?.id);
  const appSearchIndex = useMemo(
    () => createAppSearchIndex(apps, { marketplace: importedNames }),
    [importedNames]
  );
  const searchResults = useMemo(
    () => searchApps(appSearchIndex, search),
    [appSearchIndex, search]
  );
  const requestedPatientMissing = Boolean(
    requestedPatient && !peopleLoading && !patient
  );
  const canonicalEntry = canonicalSettingsEntry(entry);
  const activeApp =
    apps.find(({ id }) => id === canonicalEntry) ||
    apps.find(({ id }) => id === "main-menu")!;

  useEffect(() => {
    if (entry && canonicalEntry !== entry) {
      history.replace({
        pathname: `/${organization}/apps/${canonicalEntry}`,
        search: location.search,
        hash: location.hash,
      });
    }
  }, [
    entry,
    canonicalEntry,
    history,
    organization,
    location.search,
    location.hash,
  ]);

  useEffect(() => {
    if (isDesktop && !entry && activeApp) {
      history.replace(
        `/${organization}/apps/${activeApp.id}${location.search}`
      );
    }
  }, [activeApp, entry, history, isDesktop, location.search, organization]);

  const isIntakePage = activeApp.id === "medication-intake";
  const patientOptions = patients.map((user) => ({
    value: user.id,
    label: `${user.meta?.firstName || ""} ${user.meta?.lastName || ""}`.trim(),
    user,
  }));
  const selectedPatient = patientOptions.find(
    ({ value }) => value === patient?.id
  );

  const settingsOverview = {
    name: "Apps",
    organizationId: organization,
    filteredDataArray: searchResults,
    entry: activeApp,
    allowEmptyDetails: true,
    allQuery: {
      isLoading: false,
      isSuccess: true,
    },
    searchObject: { search },
    updateSearch: (event: { target: { value: string } }) =>
      setSearch(event.target.value),
  };

  return (
    <SettingsSidebar
      className={
        isIntakePage
          ? `${styles.wrapper} ${styles.intakeLayout}`
          : styles.wrapper
      }
      active={entry ? activeApp.id : undefined}
      settingsOverview={settingsOverview}
      emptyTitle="Keine Apps gefunden"
      hideCreate
      components={{ SidebarHeaderButton: () => null }}
      sidebarList={
        <nav className={styles.appGroups} aria-label={t("Apps")}>
          {appGroups.map((group) => {
            const groupApps = searchResults.filter(
              (app) => app.group === group.id
            );
            if (groupApps.length === 0) return null;

            return (
              <section key={group.id} aria-labelledby={`app-group-${group.id}`}>
                <h2
                  id={`app-group-${group.id}`}
                  className={styles.appGroupTitle}
                >
                  {t(group.name)}
                </h2>
                <ul className={styles.appGroupList}>
                  {groupApps.map((app) => (
                    <li key={app.id}>
                      <NavLink
                        className={styles.appLink}
                        to={{
                          pathname: `/${organization}/apps/${app.id}`,
                          search: location.search,
                        }}
                      >
                        <Item
                          kind="horizontal"
                          wrapper="sidebar"
                          active={app.id === canonicalEntry}
                          title={app.name}
                          image={
                            <span
                              className={styles.appIcon}
                              data-group={group.id}
                            >
                              <AppIcon icon={app.icon} />
                            </span>
                          }
                        >
                          {app.matchedFeatures || app.description}
                        </Item>
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </nav>
      }
      details={
        <>
          <main
            key={patient?.id}
            className={styles.content}
            id={isIntakePage ? "scroll-container" : undefined}
          >
            <div className={styles.patientPicker}>
              {!patient && !isDesktop && (
                <NavLink to={`/${organization}/apps${location.search}`}>
                  ‹ Apps
                </NavLink>
              )}
              <label htmlFor="apps-patient">
                <Trans>Patient</Trans>
              </label>
              {peopleLoading ? (
                <InlineLoading description={t("Loading patients...")} />
              ) : (
                <ComboBox
                  inputId="apps-patient"
                  people
                  options={patientOptions}
                  value={selectedPatient ?? null}
                  isSearchable={patientOptions.length > 3}
                  placeholder={t("Select patient")}
                  formatOptionLabel={(option: any) => (
                    <span className={styles.patientOption}>
                      <Avatar kind="medium" user={option.user} />
                      <UserNameNew user={option.user} />
                    </span>
                  )}
                  onChange={(option: any) =>
                    history.push(
                      `/${organization}/apps/${activeApp.id}?patient=${option.value}`
                    )
                  }
                />
              )}
            </div>

            <React.Suspense
              fallback={<PageLoading description={t("Loading...")} />}
            >
              {users.isError ? (
                <LoadError title={t("Failed to load people.")} onReload={() => users.refetch()} retryLabel={t("Retry")} />
              ) : requestedPatientMissing ? (
                <Empty title={<Trans>Patient not found</Trans>}>
                  <Trans>Select another patient to configure apps.</Trans>
                </Empty>
              ) : !patient && !peopleLoading ? (
                <Empty title={<Trans>No patient found</Trans>}>
                  <Trans>Create a patient before configuring apps.</Trans>
                </Empty>
              ) : !patient ? null : (
                <activeApp.Panel
                  key={activeApp.id}
                  patient={patient}
                  organization={organization}
                />
              )}
            </React.Suspense>
          </main>
        </>
      }
    />
  );
}
