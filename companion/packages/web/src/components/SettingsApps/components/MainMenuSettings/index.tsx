import { NativeInput } from "ui";
import React from "react";
import IconStylePicker from "./IconStylePicker";
import { configuredIconStyle } from "./MainMenuIcon";
import MainMenuEditor from "./MainMenuEditor";
import {
  IconDeviceTv,
  IconChefHat,
  IconShirt,
  IconBus,
  IconListDetails,
  IconToolsKitchen2,
  IconBook,
  IconBrandYoutube,
  IconCalendarWeek,
  IconCapsule,
  IconCapture,
  IconClipboardList,
  IconClock,
  IconFall,
  IconFileSearch,
  createReactComponent,
  IconInfoCircle,
  IconLibraryPhoto,
  IconMessages,
  IconMusic,
  IconNews,
  IconPalette,
  IconPhone,
  IconPhotoQuestion,
  IconPills,
  IconPuzzle,
  IconRadio,
  IconSearch,
  IconShoe,
  IconSmartHome,
  IconSunHigh,
  IconSunWind,
  IconTable,
  IconTypography,
  IconUserHeart,
  IconWalk,
  IconZoomIn,
} from "@tabler/icons-react";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import { appsApi } from "ducks/appsApi";
import useSettingsForm from "helpers/useSettingsFormNew";
import { useLocation } from "react-router-dom";
import styles from "../../styles.module.scss";

import {
  MAIN_MENU_APP_LABELS,
  DEFAULT_ENABLED_MAIN_MENU_APP_IDS,
  type MainMenuAppId,
} from "../../builtins.generated";

export { DEFAULT_ENABLED_MAIN_MENU_APP_IDS, type MainMenuAppId };

const IconEighthNote = createReactComponent("outline", "eighth-note", "EighthNote", [
  ["path", { d: "M12 17.5a4 3.5 0 1 1-8 0a4 3.5 0 1 1 8 0V3c3 2 7 2 7 7", key: "note" }],
]);

const artwork = {
  "tv-guide": { icon: IconDeviceTv, iconClassName: styles.newsIcon },
  "kitchen": { icon: IconChefHat, iconClassName: styles.radioIcon },
  "outfit": { icon: IconShirt, iconClassName: styles.weatherIcon },
  "departures": { icon: IconBus, iconClassName: styles.calendarIcon },
  "instructions": { icon: IconListDetails, iconClassName: styles.biographyIcon },
  "meal-plan": { icon: IconToolsKitchen2, iconClassName: styles.providersIcon },

  "reader": { icon: IconZoomIn, iconClassName: styles.biographyIcon },
  "scanner": { icon: IconFileSearch, iconClassName: styles.photosIcon },
  "assistant": { icon: IconCapture, iconClassName: styles.assistantIcon },
  "medication-plan": { icon: IconClipboardList, iconClassName: styles.medicationPlanIcon },
  "medication-station": { icon: IconPills, iconClassName: styles.medicationPlanIcon },
  "weather": { icon: IconSunWind, iconClassName: styles.weatherIcon },
  "home-assistant": { icon: IconSmartHome, iconClassName: styles.homeAssistantIcon },
  "radio": { icon: IconRadio, iconClassName: styles.radioIcon },
  "news": { icon: IconNews, iconClassName: styles.newsIcon },
  "spotify": { icon: IconEighthNote, iconClassName: styles.spotifyIcon },
  "music-making": { icon: IconMusic, iconClassName: styles.musicMakingIcon },
  "youtube": { icon: IconBrandYoutube, iconClassName: styles.youtubeIcon },
  "calendar": { icon: IconCalendarWeek, iconClassName: styles.calendarIcon },
  "providers": { icon: IconUserHeart, iconClassName: styles.providersIcon },
  "activation": { icon: IconPuzzle, iconClassName: styles.activationIcon },
  "movement": { icon: IconWalk, iconClassName: styles.movementIcon },
  "gait": { icon: IconShoe, iconClassName: styles.gaitIcon },
  "biography": { icon: IconBook, iconClassName: styles.biographyIcon },
  "painting": { icon: IconPalette, iconClassName: styles.paintingIcon },
  "photos": { icon: IconLibraryPhoto, iconClassName: styles.photosIcon },
  "picture-quiz": { icon: IconPhotoQuestion, iconClassName: styles.pictureQuizIcon },
  "word-guess": { icon: IconTypography, iconClassName: styles.wordGuessIcon },
  "sudoku": { icon: IconTable, iconClassName: styles.sudokuIcon },
  "photo-hunt": { icon: IconSearch, iconClassName: styles.huntIcon },
  "call": { icon: IconPhone, iconClassName: styles.callIcon },
  "clock": { icon: IconClock, iconClassName: styles.clockIcon },
  "brightness": { icon: IconSunHigh, iconClassName: styles.brightnessIcon },
  "medication-intake": { icon: IconCapsule, iconClassName: styles.mainMenuIntakeIcon },
  "fall-detection": { icon: IconFall, iconClassName: styles.mainMenuFallIcon },
  "whatsapp": { icon: IconMessages, iconClassName: styles.callIcon },
  "guide": { icon: IconInfoCircle, iconClassName: styles.biographyIcon },
} satisfies Record<MainMenuAppId, { icon: typeof IconBook; iconClassName: string }>;

// Keep the editor's original order for disabled apps in older profiles.
const MAIN_MENU_APPS = (Object.keys(artwork) as MainMenuAppId[]).map(appId => ({
  appId,
  name: MAIN_MENU_APP_LABELS[appId],
  ...artwork[appId],
}));
export type MainMenuItem = { appId: MainMenuAppId; enabled: boolean };
export type MainMenuApp = (typeof MAIN_MENU_APPS)[number];

const MAIN_MENU_APP_IDS = new Set<string>(
  MAIN_MENU_APPS.map(({ appId }) => appId)
);

function normalizedItems(value: unknown): MainMenuItem[] {
  const items: MainMenuItem[] = [];
  const seen = new Set<MainMenuAppId>();

  if (Array.isArray(value)) {
    value.forEach((item) => {
      const appId = item?.appId;
      if (
        typeof appId !== "string" ||
        !MAIN_MENU_APP_IDS.has(appId) ||
        seen.has(appId as MainMenuAppId)
      ) {
        return;
      }
      seen.add(appId as MainMenuAppId);
      items.push({
        appId: appId as MainMenuAppId,
        enabled: typeof item.enabled === "boolean" ? item.enabled : true,
      });
    });
  }

  [...DEFAULT_ENABLED_MAIN_MENU_APP_IDS, ...MAIN_MENU_APPS.map(app => app.appId).filter(appId => !DEFAULT_ENABLED_MAIN_MENU_APP_IDS.includes(appId))].forEach((appId) => {
    if (!seen.has(appId)) {
      items.push({ appId, enabled: appId === "guide" && seen.size > 0 ? false : DEFAULT_ENABLED_MAIN_MENU_APP_IDS.includes(appId) });
    }
  });
  return items;
}

type MainMenuSettingsProps = {
  patient: any;
  organization: string;
};

export default function MainMenuSettings({
  patient,
  organization,
}: MainMenuSettingsProps) {
  const routeLocation = useLocation();
  const store = useSettingsForm({
    api: appsApi,
    id: patient.id,
    customOverviewUrl: `/${organization}/apps${routeLocation.search}`,
    prepareFormEntry: (entryData) => ({
      items: normalizedItems(entryData?.mainMenu?.items),
      iconStyle: configuredIconStyle(entryData?.mainMenu?.iconStyle),
    }),
    prepareSubmit: (values) => ({
      mainMenu: {
        items: normalizedItems(values.items),
        iconStyle: configuredIconStyle(values.iconStyle),
      },
    }),
  });
  const { register, setValue, watch } = store.form;
  const items = normalizedItems(watch("items"));
  const iconStyle = configuredIconStyle(watch("iconStyle"));
  const updateItems = (next: MainMenuItem[]) => {
    setValue("items", next, {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  return (
    <SettingsContentWrapper
      {...store}
      allowScroll
      fullWidth
      hideDelete
      sidebarBackButtonTitle="Apps"
      submitButtonTitle="Änderungen speichern"
      title="Hauptmenü"
    >
      <NativeInput type="hidden" {...register("items")} />
      <section className={styles.mainMenuIconPreference}>
        <IconStylePicker registration={register("iconStyle", { required: true })} />
      </section>
      <MainMenuEditor
        items={items}
        apps={MAIN_MENU_APPS}
        iconStyle={iconStyle}
        onChange={updateItems}
      />
    </SettingsContentWrapper>
  );
}
