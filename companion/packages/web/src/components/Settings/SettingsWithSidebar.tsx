import React from "react";
import styles from "./settingsSidebar.module.scss";
import { Empty, PageLoading, Search, SidebarScroll, Sidebar } from "ui";
import { useParams } from "react-router-dom";
import { AppIcon } from "ui/AppIcon";
import { IconStackPlus } from "@tabler/icons-react";
import Repeater from "components/Repeater";
import { Trans, useTranslation } from "react-i18next";
import HelmetTitle from "components/HelmetMeta/HelmetTitle";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import Status from "components/Status";

import { SettingsHeader } from "./SettingsHeader";
import { useIsDesktop } from "ui/platform";
import ContentNewButton from "./components/ContentNewButton";
import SidebarHeaderButton from "./components/SidebarHeaderButton";
import SidebarSearch from "./components/SidebarSearch";
import { ItemSwipe } from "components/ItemSwipe";

const SettingsWithSidebar = ({
  actions,
  active,
  afterSidebar,
  className,
  components: customComponents,
  search,
  contentNewText,
  hideCreate = false,
  customButtons,
  customDetailsOnClick,
  customDetailLink,
  details,
  emptyTitle,
  intro,
  backLink,
  item,
  sidebarList,
  sortData,
  settingsOverview,
}: any) => {
  const params = useParams();
  const { t } = useTranslation();
  const isDesktop = useIsDesktop();

  const defaultComponents = {
    SidebarHeaderButton,
    SidebarSearch,
    SettingsHeader,
  };

  const components = { ...defaultComponents, ...customComponents };

  const newLink = `/${settingsOverview.organizationId}/${
    settingsOverview.duckName || settingsOverview.name
  }/new`;

  const newButton = !hideCreate && (
    <ContentNewButton
      newLink={newLink}
      contentNewText={contentNewText}
      name={settingsOverview.name}
    />
  );
  const loading = (
    <PageLoading description={<><Trans>Loading</Trans>{" "}<Trans>{settingsOverview.name}</Trans>…</>} />
  );

  const filteredDataArray =
    sortData && settingsOverview.filteredDataArray
      ? sortData(settingsOverview.filteredDataArray)
      : settingsOverview.filteredDataArray;

  const Item = item;

  return (
    <>
      <HelmetTitle>
        {settingsOverview.name === "users" ? "People" : settingsOverview.name}
      </HelmetTitle>
      <div className={`${styles.sidebarWrapper} ${className || ""}`}>
        <Sidebar
          active={active !== undefined ? active : params.entry}
          sidebar={
            <>
              <components.SettingsHeader
                {...settingsOverview}
                actions={actions}
                backLink={backLink}
                components={components}
                customButtons={customButtons}
                isDesktopOrLaptop={isDesktop}
                contentNewText={contentNewText}
                search={
                  search || (
                    <Search
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          settingsOverview.updateSearch(e, true);
                        }
                      }}
                      onChange={(e, value) => {
                        // Search passes a click event when cleared; its target
                        // is the button or SVG, not the search input.
                        settingsOverview.updateSearch(
                          { target: { value: value ?? "" } },
                          e?.type !== "change"
                        );
                      }}
                      value={settingsOverview.searchObject?.search}
                      placeholder={t("Search...")}
                    />
                  )
                }
              />
              <SidebarScroll>
                {settingsOverview?.getSaved && settingsOverview.getSaved()}
                {intro && intro}

                <Status
                  query={settingsOverview.allQuery}
                  fetching={null}
                  loading={
                    filteredDataArray &&
                    filteredDataArray.length !== 0 ? null : (
                      loading
                    )
                  }
                >
                  {filteredDataArray &&
                  filteredDataArray.length === 0 &&
                  settingsOverview.allQuery.isSuccess === true ? (
                    <Empty
                      icon={
                        !isDesktop ? (
                          <AppIcon
                            icon={IconStackPlus}
                            size="5em"
                            className={styles.emptyIcon}
                          />
                        ) : undefined
                      }
                      title={
                        emptyTitle || (
                          <Trans i18nKey="NONAMEFOUND">
                            No{" "}
                            {{ NAME: t(`${settingsOverview.name}-SINGULAR`) }}{" "}
                            found
                          </Trans>
                        )
                      }
                      button={!isDesktop && newButton}
                    />
                  ) : (
                    sidebarList ?? (
                      <Repeater
                        addButton={newButton}
                        hideAddButton
                        className={styles.repeater}
                      >
                        <ItemSwipe
                          items={filteredDataArray}
                          settingsOverview={settingsOverview}
                          customDetailsOnClick={customDetailsOnClick}
                          customDetailLink={customDetailLink}
                          Item={Item}
                        ></ItemSwipe>
                      </Repeater>
                    )
                  )}
                </Status>
                {afterSidebar && afterSidebar}
              </SidebarScroll>
            </>
          }
        >
          {!settingsOverview.entry && settingsOverview.allQuery.isLoading ? (
            loading
          ) : !settingsOverview.entry &&
            settingsOverview.allQuery.isSuccess &&
            !settingsOverview.allowEmptyDetails ? (
            <>
              <Empty
                icon={
                  <AppIcon
                    icon={IconStackPlus}
                    size="5em"
                    className={styles.emptyIcon}
                  />
                }
                title={
                  filteredDataArray && filteredDataArray.length === 0 ? (
                    <Trans i18nKey="NONAMEFOUND">
                      No {{ NAME: t(`${settingsOverview.name}-SINGULAR`) }}{" "}
                      found
                    </Trans>
                  ) : (
                    <Trans i18nKey="SELECTNAME">
                      Select {{ NAME: t(`${settingsOverview.name}-SINGULAR`) }}
                    </Trans>
                  )
                }
                button={newButton}
              />
            </>
          ) : (
            details
          )}
        </Sidebar>
      </div>
    </>
  );
};

export default SettingsWithSidebar;

/* Settings form with no sidebar */
export function SettingsSidebarNoSidebar(props: any) {
  const params = useParams();

  return (
    <div id="no-sidebar-scroll" className={styles.noSidebar}>
      <HelmetTitle>{`${props?.name}-SINGULAR`}</HelmetTitle>
      <SettingsContentWrapper
        showReturnDesktop
        overviewUrl={`/${params.organization}/advanced`}
        {...props}
      />
    </div>
  );
}

/* Settings form with global image */
export function SettingsGlobal(props) {
  const params = useParams();
  return (
    <div className={styles.settingsGlobal}>
      <SettingsContentWrapper
        //showMobile
        allowScroll
        showReturnDesktop
        overviewUrl={`/${params.organization}/advanced`}
        {...props}
      />
    </div>
  );
}
