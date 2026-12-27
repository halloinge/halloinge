import { useEffect, useRef, useState, type MouseEvent } from "react";
import {
  IconBook,
  IconListCheck,
  IconPuzzle,
  IconSettings,
  type TablerIcon,
} from "@tabler/icons-react";
import { DeviceShortcuts, AccessibleButton, ContentNavigation, ReturnButton } from "@/components/DeviceUI";
import BuiltinScreen from "@/apps/BuiltinScreen";
import MarketplaceScreen from "@/apps/marketplace/MarketplaceScreen";
import { builtinTile } from "@/apps/registry";
import { packageIconId } from "@/apps/builtins.generated";
import { isMarketplaceView, type MainMenuView } from "@/apps/routes";
import { useMarketplaceQuery } from "@/store/marketplaceApi";
import type { PhotoHuntTaskId } from "../PhotoTreasureHunt/tasks";
import { useDeviceControl, useRegisterActiveAppControls } from "../DeviceControl";
import { useVideoCall } from "../VideoCall";
import { useGlobal } from "../Wrapper/GlobalProvider";
import { executePhotoAction, type PhotoButton } from "@/lib/photoButtons";
import { shouldEndAssistantSessionForView } from "../DeviceVoiceAssistant";
import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";
import {
  enabledMainMenuItems,
  configuredMainMenuIconStyle,
  type MainMenuAppId,
} from "./mainMenuApps";
import { useSelectionNavigation } from "@/lib/useExternalControllerEnabled";
import { configuredDeviceUiSettings } from "@/lib/deviceUi";
import styles from "./mainMenu.module.scss";
import MainMenuIcon from "./MainMenuIcon";
import { useMenuSwipe } from "./useMenuSwipe";

const MENU_PAGE_SIZE = 8;
const DOUBLE_TAP_WINDOW_MS = 700;

type MenuAppDefinition = {
  id: MainMenuAppId | "settings" | `apps/${string}`;
  shortcut?: PhotoButton;
  label: string;
  icon: TablerIcon;
  iconClassName: string;
  target: MainMenuView | "settings";
  voiceView?: ReturnType<typeof builtinTile>["voiceView"];
};

// Keep third-party strings out of assistant state and tool responses.
function voiceLabel(app: MenuAppDefinition | undefined) {
  if (!app) return null;
  return isMarketplaceView(app.id) ? "Installierte App" : app.label;
}

const SETTINGS_MENU_APP: MenuAppDefinition = {
  id: "settings",
  label: "Einstellungen",
  icon: IconSettings,
  iconClassName: styles.settingsIcon,
  target: "settings",
};

type MainMenuProps = {
  view: MainMenuView;
  initialAppId?: string;
  onAppOpen: (id: string) => void;
  pathname: string;
  onNavigate: (view: MainMenuView) => void;
  onNavigatePath: (path: string) => void;
  onClose: () => void;
  onOpenSettings: () => void;
  maintenanceModeActive?: boolean;
  localSettings?: boolean;
  nativeContentSuspended?: boolean;
  livePhotoHuntTaskId?: PhotoHuntTaskId | null;
  onPhotoHuntClose: () => void;
};

export default function MainMenu({
  view,
  initialAppId,
  onAppOpen,
  pathname,
  onNavigate,
  onNavigatePath,
  onClose,
  onOpenSettings,
  maintenanceModeActive = false,
  localSettings = false,
  nativeContentSuspended = false,
  livePhotoHuntTaskId,
  onPhotoHuntClose,
}: MainMenuProps) {
  const { data: deviceSettings } = useGetDeviceSettingsQuery();
  const appTileRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const lastTapRef = useRef<{ index: number; timestamp: number } | null>(null);
  const [touchSelectedIndex, setTouchSelectedIndex] = useState<number | null>(
    null,
  );
  const { cardActivation, swipeGestures } = configuredDeviceUiSettings(
    deviceSettings?.deviceUi,
  );
  const selectionNavigation = useSelectionNavigation();
  const mainMenuItems = enabledMainMenuItems(
    deviceSettings?.mainMenu?.items,
    {
      homeAssistant: Boolean(window.avatarmedikiShell?.homeAssistant),
      whatsapp: Boolean(window.avatarmedikiShell?.whatsapp),
    },
  );
  const iconStyle = configuredMainMenuIconStyle(deviceSettings?.mainMenu?.iconStyle);
  const marketplace = useMarketplaceQuery(undefined, {
    skip: view !== "menu" && !isMarketplaceView(view),
    pollingInterval: 15_000,
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
    refetchOnReconnect: true,
  });
  const installations = marketplace.currentData;
  const { callState, startCall, contacts } = useVideoCall();
  const { globalInfo, activeIntakeTime } = useGlobal();
  const { radioStations, startRadio } = useDeviceControl();
  const [shortcut, setShortcut] = useState<PhotoButton>();
  useEffect(() => { if (view === "menu") setShortcut(undefined); }, [view]);
  const [shortcutError, setShortcutError] = useState(false);
  const busy = useRef(false);
  const shortcuts = deviceSettings?.controller?.photoButtons ?? [];
  const menuApps: MenuAppDefinition[] = [
    ...shortcuts.map(shortcut => ({
      ...builtinTile(shortcut.action), shortcut, label: shortcut.name,
    })),
    ...mainMenuItems.map(({ appId }) => builtinTile(appId)),
    ...(installations || []).map(({ appId, package: pkg }): MenuAppDefinition => ({
      id: `apps/${appId}`,
      label: pkg.manifest.name,
      icon: pkg.device.type === "iframe" ? IconPuzzle : pkg.device.type === "cards" ? IconBook : IconListCheck,
      iconClassName: styles.installedIcon,
      target: `apps/${appId}`,
    })),
    ...(maintenanceModeActive ? [SETTINGS_MENU_APP] : []),
  ];
  // Some screens remount the host on refresh. Restore the tile by ID so
  // a changed app order cannot select a different item on return.
  const [selectedAppIndex, setSelectedAppIndex] = useState(() =>
    Math.max(0, menuApps.findIndex((app, index) => (app.shortcut ? "shortcut-" + index : app.id) === initialAppId)),
  );
  const appCount = menuApps.length;
  const pageCount = Math.max(1, Math.ceil(appCount / MENU_PAGE_SIZE));
  const currentPage = Math.min(
    pageCount - 1,
    Math.floor(selectedAppIndex / MENU_PAGE_SIZE),
  );
  const menuPages = Array.from({ length: pageCount }, (_, page) =>
    menuApps.slice(page * MENU_PAGE_SIZE, (page + 1) * MENU_PAGE_SIZE),
  );
  const visibleMenuApps = menuPages[currentPage];
  const menuAppIdsKey = menuApps.map(({ id, shortcut }) =>
    shortcut ? [id, shortcut.target, shortcut.name].join(":") : id).join(",");

  useEffect(() => {
    setSelectedAppIndex((current) =>
      Math.max(0, Math.min(current, appCount - 1)),
    );
  }, [appCount]);

  useEffect(() => {
    setTouchSelectedIndex(null);
    setShortcutError(false);
    lastTapRef.current = null;
  }, [cardActivation, menuAppIdsKey, view]);

  useEffect(() => {
    if (view !== "menu" || !selectionNavigation) return;
    appTileRefs.current[selectedAppIndex]?.focus({ preventScroll: true });
  }, [selectionNavigation, menuAppIdsKey, selectedAppIndex, view]);

  const selectPreviousApp = () => {
    if (appCount === 0) return;
    setSelectedAppIndex((current) => Math.max(0, current - 1));
  };

  const selectNextApp = () => {
    if (appCount === 0) return;
    setSelectedAppIndex((current) => Math.min(appCount - 1, current + 1));
  };

  const openShortcut = async (shortcut: PhotoButton) => {
    if (busy.current) return false;
    busy.current = true;
    setShortcutError(false);
    try {
      const result = await executePhotoAction(shortcut, {
        enabled: mainMenuItems.map(item => item.appId),
        busy: callState.phase !== "idle" || Boolean(activeIntakeTime || globalInfo),
        contacts,
        stations: radioStations,
        startCall,
        startRadio,
        albums: deviceSettings?.photoGallery?.albums,
        navigate: destination => { setShortcut(shortcut); onNavigate(destination); },
      });
      setShortcutError(!result);
      return result;
    } catch {
      setShortcutError(true);
      return false;
    } finally { busy.current = false; }
  };

  const openMenuApp = (app: MenuAppDefinition) => {
    setShortcutError(false);
    if (app.shortcut) {
      onAppOpen("shortcut-" + shortcuts.indexOf(app.shortcut));
      void openShortcut(app.shortcut);
      return;
    }
    onAppOpen(app.id);
    if (app.target === "settings") {
      onOpenSettings();
    } else {
      onNavigate(app.target);
    }
  };

  useEffect(() => {
    if (!shortcuts.length || (view !== "menu" && view !== "tv-guide")) return;
    const onKey = (event: KeyboardEvent) => {
      if (!/^[1-4]$/.test(event.key) || event.repeat || event.defaultPrevented ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          document.querySelector("dialog[open]") ||
          (event.target instanceof Element && event.target.closest("input,textarea,select,[contenteditable]"))) return;
      const index = Number(event.key) - 1;
      const app = menuApps[index];
      if (!app?.shortcut) return;
      if (view === "tv-guide") {
        if (shortcut?.action === view && shortcut.target === app.shortcut.target) {
          event.preventDefault();
          onNavigate("menu");
        }
        return;
      }
      event.preventDefault();
      setSelectedAppIndex(index);
      openMenuApp(app);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const startSelectedApp = () => {
    const app = menuApps[selectedAppIndex];
    if (app) openMenuApp(app);
  };

  const activateMenuAppFromTouch = (
    app: MenuAppDefinition,
    index: number,
    event: MouseEvent<HTMLButtonElement>,
  ) => {
    setSelectedAppIndex(index);

    if (event.detail === 0 || cardActivation === "direct") {
      openMenuApp(app);
      return;
    }

    if (cardActivation === "selectThenOpen") {
      if (touchSelectedIndex === index) {
        openMenuApp(app);
      } else {
        setTouchSelectedIndex(index);
      }
      return;
    }

    const timestamp = Date.now();
    const lastTap = lastTapRef.current;
    if (
      lastTap?.index === index &&
      timestamp - lastTap.timestamp <= DOUBLE_TAP_WINDOW_MS
    ) {
      lastTapRef.current = null;
      openMenuApp(app);
    } else {
      lastTapRef.current = { index, timestamp };
      setTouchSelectedIndex(index);
    }
  };

  const selectPage = (page: number) => {
    const safePage = Math.max(0, Math.min(pageCount - 1, page));
    setTouchSelectedIndex(null);
    lastTapRef.current = null;
    setSelectedAppIndex(safePage * MENU_PAGE_SIZE);
  };

  const menuViewportRef = useMenuSwipe(
    view === "menu" && appCount > 0,
    currentPage,
    pageCount,
    selectPage,
    swipeGestures,
  );

  useRegisterActiveAppControls(
    {
      id: "main_menu",
      label: "Hauptmenü",
      next: () => {
        if (appCount === 0) {
          return {
            message: "Im Hauptmenü sind keine Anwendungen eingerichtet.",
          };
        }
        const nextIndex = Math.min(appCount - 1, selectedAppIndex + 1);
        setSelectedAppIndex(nextIndex);
        return {
          message: `„${voiceLabel(menuApps[nextIndex])}“ ist jetzt ausgewählt.`,
          state: { selectedApplication: voiceLabel(menuApps[nextIndex]) },
        };
      },
      previous: () => {
        if (appCount === 0) {
          return {
            message: "Im Hauptmenü sind keine Anwendungen eingerichtet.",
          };
        }
        const nextIndex = Math.max(0, selectedAppIndex - 1);
        setSelectedAppIndex(nextIndex);
        return {
          message: `„${voiceLabel(menuApps[nextIndex])}“ ist jetzt ausgewählt.`,
          state: { selectedApplication: voiceLabel(menuApps[nextIndex]) },
        };
      },
      next_page: () => {
        const nextPage = Math.min(pageCount - 1, currentPage + 1);
        selectPage(nextPage);
        return {
          message:
            nextPage === currentPage
              ? "Die letzte App-Seite wird bereits angezeigt."
              : `App-Seite ${nextPage + 1} von ${pageCount} wird angezeigt.`,
          state: { page: nextPage + 1, pageCount },
        };
      },
      previous_page: () => {
        const nextPage = Math.max(0, currentPage - 1);
        selectPage(nextPage);
        return {
          message:
            nextPage === currentPage
              ? "Die erste App-Seite wird bereits angezeigt."
              : `App-Seite ${nextPage + 1} von ${pageCount} wird angezeigt.`,
          state: { page: nextPage + 1, pageCount },
        };
      },
      actions: [
        {
          id: "open_selected",
          description: "Öffnet die im Hauptmenü ausgewählte Anwendung.",
          endAssistantSession: (() => {
            const selectedApp = menuApps[selectedAppIndex];
            if (!selectedApp || selectedApp.id === "settings") return false;
            if (selectedApp.shortcut) return selectedApp.shortcut.action !== "photos";
            if (selectedApp.id === "home-assistant" && window.avatarmedikiShell?.homeAssistant) return true;
            return selectedApp.voiceView
              ? shouldEndAssistantSessionForView(selectedApp.voiceView) : false;
          })(),
          execute: async () => {
            const selectedApplication = voiceLabel(menuApps[selectedAppIndex]);
            if (!selectedApplication) {
              return {
                message: "Im Hauptmenü sind keine Anwendungen eingerichtet.",
              };
            }
            const shortcut = menuApps[selectedAppIndex]?.shortcut;
            if (shortcut) {
              if (!(await openShortcut(shortcut))) {
                return { ok: false as const, error: { code: "not_available", message: "Diese Fototaste ist gerade nicht verfügbar." } };
              }
            } else startSelectedApp();
            return {
              message: `„${selectedApplication}“ wird geöffnet.`,
              state: { openedApplication: selectedApplication },
            };
          },
        },
        {
          id: "show_page",
          description: "Zeigt eine bestimmte Seite des Hauptmenüs.",
          parameters: {
            type: "object",
            properties: {
              number: {
                type: "integer",
                minimum: 1,
                description: "Seitennummer, beginnend bei 1.",
              },
            },
            required: ["number"],
            additionalProperties: false,
          },
          parseArguments: (args) => {
            if (typeof args.number !== "number" || !Number.isInteger(args.number)) {
              throw new Error("Die Seitennummer muss eine ganze Zahl sein.");
            }
            return { number: args.number };
          },
          execute: ({ number }) => {
            const page = Number(number) - 1;
            if (page < 0 || page >= pageCount) {
              return {
                ok: false as const,
                error: {
                  code: "not_found",
                  message: `Nenne bitte eine Seite zwischen 1 und ${pageCount}.`,
                },
              };
            }
            selectPage(page);
            return {
              message: `App-Seite ${page + 1} von ${pageCount} wird angezeigt.`,
              state: { page: page + 1, pageCount },
            };
          },
        },
      ],
      getState: () => ({
        selectedApplication: voiceLabel(menuApps[selectedAppIndex]) || null,
        selectedApplicationNumber:
          menuApps[selectedAppIndex] ? selectedAppIndex + 1 : null,
        availableApplications: menuApps.map(voiceLabel),
        visibleApplications: visibleMenuApps.map(voiceLabel),
        page: currentPage + 1,
        pageCount,
      }),
      getNavigation: () => ({
        kind: "item",
        current: menuApps[selectedAppIndex] ? selectedAppIndex + 1 : null,
        total: appCount || null,
        currentLabel: voiceLabel(menuApps[selectedAppIndex]) || null,
        previousLabel: voiceLabel(menuApps[selectedAppIndex - 1]) || null,
        nextLabel: voiceLabel(menuApps[selectedAppIndex + 1]) || null,
        hasPrevious: selectedAppIndex > 0,
        hasNext: selectedAppIndex < appCount - 1,
        pageCurrent: currentPage + 1,
        pageTotal: pageCount,
        hasPreviousPage: currentPage > 0,
        hasNextPage: currentPage < pageCount - 1,
      }),
    },
    view === "menu",
  );

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="Hauptmenü">
      {view === "menu" ? (
        <div className={styles.menuPage}>
          <ReturnButton
            onReturn={onClose}
            ariaLabel="Zurück zur Startseite"
          />
          {localSettings && !maintenanceModeActive && (
            <div className={styles.localSettings}>
              <AccessibleButton type="button" onClick={() => location.assign("/home-start#settings")}>
                Einstellungen
              </AccessibleButton>
            </div>
          )}

          <main className={styles.menuContent}>
            <DeviceShortcuts
              previous={selectPreviousApp}
              next={selectNextApp}
              enter={startSelectedApp}
            />
            {shortcutError && <p role="alert" className={styles.shortcutError}>
              Diese Fototaste ist gerade nicht verfügbar. Bitte eine andere Taste wählen.
            </p>}
            {appCount === 0 ? (
              <div className={styles.emptyMenu} role="status">
                <strong>Keine Anwendungen eingerichtet</strong>
                <span>
                  Eine Betreuungsperson kann das in der Companion App ändern.
                </span>
              </div>
            ) : (
              <div
                className={styles.menuViewport}
                ref={menuViewportRef}
                data-swipe-gestures={swipeGestures}
              >
                <div className={styles.menuTrack}>
                  {menuPages.map((apps, page) => (
                    <nav
                      key={page}
                      className={styles.tileGrid}
                      aria-label={`Apps, Seite ${page + 1} von ${pageCount}`}
                      aria-hidden={page !== currentPage}
                      inert={page !== currentPage}
                    >
                      {apps.map((app, pageIndex) => {
                        const index = page * MENU_PAGE_SIZE + pageIndex;
                        const isSelected = selectionNavigation
                          ? selectedAppIndex === index
                          : touchSelectedIndex === index;
                        const activationLabel =
                          cardActivation === "direct"
                            ? "öffnen"
                            : cardActivation === "doubleTap"
                              ? "mit Doppeltipp öffnen"
                              : "auswählen";
                        return (
                          <AccessibleButton
                            key={app.shortcut ? "shortcut-" + index : app.id}
                            type="button"
                            className={`${styles.appTile} ${
                              isSelected ? styles.appTileSelected : ""
                            }`}
                            onClick={(event) =>
                              activateMenuAppFromTouch(app, index, event)
                            }
                            aria-label={`${app.label} ${activationLabel}`}
                            kind="hidden"
                            ref={(element) => {
                              appTileRefs.current[index] = element;
                            }}
                            onFocus={() => setSelectedAppIndex(index)}
                          >
                            {app.shortcut?.image ? (
                              <img className={styles.shortcutPhoto} src={app.shortcut.image} alt="" draggable={false} />
                            ) : <MainMenuIcon
                              appId={isMarketplaceView(app.id) ? packageIconId(app.id.slice(5)) : app.id}
                              iconStyle={iconStyle}
                              fallback={app.icon}
                              standardClassName={app.iconClassName}
                            />}
                            <span className={styles.tileCopy}>
                              <strong>{app.label}</strong>
                            </span>
                          </AccessibleButton>
                        );
                      })}
                    </nav>
                  ))}
                </div>
              </div>
            )}
            {pageCount > 1 ? (
              <ContentNavigation
                ariaLabel="Seiten im Hauptmenü"
                onPrevious={() => selectPage(currentPage - 1)}
                onNext={() => selectPage(currentPage + 1)}
                controllerEnabled={false}
                alwaysVisible
                previousDisabled={currentPage === 0}
                nextDisabled={currentPage === pageCount - 1}
                status={
                  <>
                    <strong>Auswahlmenü</strong>
                    <span>
                      Seite {currentPage + 1} von {pageCount}
                    </span>
                  </>
                }
              />
            ) : null}
          </main>
        </div>
      ) : isMarketplaceView(view) ? (
        <MarketplaceScreen
          appId={view.slice(5)}
          installations={installations}
          suspended={nativeContentSuspended}
          onRetry={() => void marketplace.refetch()}
          onReturn={() => onNavigate("menu")}
        />
      ) : (
        <BuiltinScreen
          shortcutTarget={shortcut?.action === view ? shortcut.target : undefined}
          view={view}
          pathname={pathname}
          onNavigate={onNavigate}
          onNavigatePath={onNavigatePath}
          onReturn={() => onNavigate("menu")}
          suspended={nativeContentSuspended}
          livePhotoHuntTaskId={livePhotoHuntTaskId}
          onPhotoHuntClose={onPhotoHuntClose}
        />
      )}
    </div>
  );
}
