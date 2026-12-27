import {
  type CSSProperties,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  IconClock,
  IconInfoCircle,
  IconMapPin,
  IconPhone,
  IconUserHeart,
} from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";
import {
  DeviceShortcuts,
  AccessibleButton,
  ActionGroup,
  ContentNavigation,
  ReturnButton,
  ScreenState,
  SelectableCard,
  SelectableGrid,
  SplitDetailLayout,
} from "@/components/DeviceUI";
import type { DeviceProviderEntry } from "@/lib/devicePairing";
import { useSelectionNavigation } from "@/lib/useExternalControllerEnabled";
import { useVideoCall } from "../VideoCall";
import { useRegisterActiveAppControls } from "../DeviceControl";
import styles from "./providersApp.module.scss";

const PROVIDERS_PER_PAGE = 3;
const EMPTY_PROVIDERS: DeviceProviderEntry[] = [];
const FALLBACK_PROVIDER_COLOR = "#238D68";
const COLOR_PATTERN = /^#[0-9A-F]{6}$/i;

type ProviderColorProperties = CSSProperties & {
  "--provider-color": string;
  "--provider-on-color": string;
};

function providerColorProperties(color: string): ProviderColorProperties {
  const normalized = COLOR_PATTERN.test(color) ? color : FALLBACK_PROVIDER_COLOR;
  const [red, green, blue] = [1, 3, 5].map((offset) =>
    Number.parseInt(normalized.slice(offset, offset + 2), 16),
  );
  const brightness = (red * 299 + green * 587 + blue * 114) / 1000;
  return {
    "--provider-color": normalized,
    "--provider-on-color": brightness > 160 ? "#111820" : "#FFFFFF",
  };
}

type ProvidersAppProps = {
  onReturn: () => void;
};

export default function ProvidersApp({ onReturn }: ProvidersAppProps) {
  const { data: settings, isLoading } = useGetDeviceSettingsQuery();
  const selectionNavigation = useSelectionNavigation();
  const { startCall } = useVideoCall();
  const providers = settings?.providers?.entries || EMPTY_PROVIDERS;
  const telephonyConfigured = settings?.call?.twilioConfigured === true;
  const [screen, setScreen] = useState<"overview" | "detail">("overview");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [selectedProviderId, setSelectedProviderId] = useState<string | null>(null);
  const providerButtonsRef = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedProvider =
    providers.find((provider) => provider.id === selectedProviderId) || null;
  const pageCount = Math.max(1, Math.ceil(providers.length / PROVIDERS_PER_PAGE));
  const currentPage = Math.min(
    pageCount - 1,
    Math.floor(selectedIndex / PROVIDERS_PER_PAGE),
  );
  const pageStart = currentPage * PROVIDERS_PER_PAGE;
  const visibleProviders = providers.slice(
    pageStart,
    pageStart + PROVIDERS_PER_PAGE,
  );

  useEffect(() => {
    setSelectedIndex((current) =>
      providers.length === 0 ? 0 : Math.min(current, providers.length - 1),
    );
  }, [providers.length]);

  useEffect(() => {
    if (screen === "detail" && !selectedProvider) {
      setScreen("overview");
      setSelectedProviderId(null);
    }
  }, [screen, selectedProvider]);

  useEffect(() => {
    if (
      screen !== "overview" ||
      !selectionNavigation ||
      isLoading ||
      providers.length === 0
    ) {
      return;
    }
    providerButtonsRef.current[selectedIndex]?.focus();
  }, [
    selectionNavigation,
    isLoading,
    providers.length,
    screen,
    selectedIndex,
  ]);

  const openProvider = useCallback(
    (index: number) => {
      const provider = providers[index];
      if (!provider) {
        return {
          ok: false as const,
          error: {
            code: "not_found",
            message: "Dieser Versorger ist nicht mehr verfügbar.",
          },
        };
      }
      setSelectedIndex(index);
      setSelectedProviderId(provider.id);
      setScreen("detail");
      return {
        message: `Die Details von „${provider.name}“ werden angezeigt.`,
        state: { screen: "detail", providerName: provider.name },
      };
    },
    [providers],
  );

  const showOverview = useCallback(() => {
    setScreen("overview");
    setSelectedProviderId(null);
    return {
      message: "Die Übersicht aller Versorger wird angezeigt.",
      state: { screen: "overview", selectedProviderNumber: selectedIndex + 1 },
    };
  }, [selectedIndex]);

  const showPreviousProvider = useCallback(() => {
    if (providers.length === 0) {
      return {
        ok: false as const,
        error: { code: "not_found", message: "Es sind keine Versorger vorhanden." },
      };
    }
    const nextIndex = Math.max(0, selectedIndex - 1);
    setSelectedIndex(nextIndex);
    return {
      message:
        nextIndex === selectedIndex
          ? "Der erste Versorger ist bereits ausgewählt."
          : `„${providers[nextIndex].name}“ ist ausgewählt.`,
      state: { screen: "overview", selectedProviderNumber: nextIndex + 1 },
    };
  }, [providers, selectedIndex]);

  const showNextProvider = useCallback(() => {
    if (providers.length === 0) {
      return {
        ok: false as const,
        error: { code: "not_found", message: "Es sind keine Versorger vorhanden." },
      };
    }
    const nextIndex = Math.min(providers.length - 1, selectedIndex + 1);
    setSelectedIndex(nextIndex);
    return {
      message:
        nextIndex === selectedIndex
          ? "Der letzte Versorger ist bereits ausgewählt."
          : `„${providers[nextIndex].name}“ ist ausgewählt.`,
      state: { screen: "overview", selectedProviderNumber: nextIndex + 1 },
    };
  }, [providers, selectedIndex]);

  const callSelectedProvider = useCallback(async () => {
    if (!selectedProvider) {
      return {
        ok: false as const,
        error: {
          code: "not_found",
          message: "Dieser Versorger ist nicht mehr verfügbar.",
        },
      };
    }
    if (!telephonyConfigured) {
      return {
        ok: false as const,
        error: {
          code: "unavailable",
          message: "Anrufen ist auf diesem Gerät noch nicht eingerichtet.",
        },
      };
    }
    const started = await startCall(selectedProvider.id);
    return started
      ? { message: `„${selectedProvider.name}“ wird angerufen.` }
      : {
          ok: false as const,
          error: {
            code: "unavailable",
            message: `„${selectedProvider.name}“ kann gerade nicht angerufen werden.`,
          },
        };
  }, [selectedProvider, startCall, telephonyConfigured]);

  useRegisterActiveAppControls({
    id: "providers",
    label: screen === "detail" && selectedProvider ? selectedProvider.name : "Meine Versorger",
    back: screen === "detail" ? showOverview : undefined,
    ...(screen === "overview" && providers.length > 0
      ? { next: showNextProvider, previous: showPreviousProvider }
      : {}),
    ...(screen === "overview" && pageCount > 1
      ? {
          next_page: () => {
            const nextPage = Math.min(pageCount - 1, currentPage + 1);
            setSelectedIndex(nextPage * PROVIDERS_PER_PAGE);
            return {
              message:
                nextPage === currentPage
                  ? "Die letzte Versorgerseite wird bereits angezeigt."
                  : `Versorgerseite ${nextPage + 1} von ${pageCount} wird angezeigt.`,
            };
          },
          previous_page: () => {
            const nextPage = Math.max(0, currentPage - 1);
            setSelectedIndex(nextPage * PROVIDERS_PER_PAGE);
            return {
              message:
                nextPage === currentPage
                  ? "Die erste Versorgerseite wird bereits angezeigt."
                  : `Versorgerseite ${nextPage + 1} von ${pageCount} wird angezeigt.`,
            };
          },
        }
      : {}),
    actions:
      screen === "overview"
        ? [
            {
              id: "open_selected",
              description: "Öffnet die Details des ausgewählten Versorgers.",
              execute: () => openProvider(selectedIndex),
            },
          ]
        : [
            {
              id: "show_overview",
              description: "Zeigt wieder die Übersicht aller Versorger.",
              execute: showOverview,
            },
            {
              id: "call_provider",
              description: "Ruft den aktuell geöffneten Versorger an.",
              endAssistantSession: true,
              execute: callSelectedProvider,
            },
          ],
    getState: () => ({
      status: isLoading ? "loading" : "ready",
      screen,
      providerCount: providers.length,
      page: screen === "overview" ? currentPage + 1 : null,
      pageCount: screen === "overview" ? pageCount : null,
      selectedProviderNumber:
        providers.length > 0 && screen === "overview" ? selectedIndex + 1 : null,
      selectedProvider: selectedProvider
        ? {
            name: selectedProvider.name,
            category: selectedProvider.category,
            color: selectedProvider.color,
            openingHours: selectedProvider.openingHours,
            address: selectedProvider.address || null,
          }
        : null,
      providers: providers.map(({ name, category, color }) => ({ name, category, color })),
      callingAvailable: telephonyConfigured,
    }),
    getNavigation: () => ({
      kind: "item",
      current:
        screen === "overview" && providers[selectedIndex]
          ? selectedIndex + 1
          : null,
      total: screen === "overview" ? providers.length || null : null,
      currentLabel:
        screen === "overview" ? providers[selectedIndex]?.name || null : null,
      previousLabel:
        screen === "overview" ? providers[selectedIndex - 1]?.name || null : null,
      nextLabel:
        screen === "overview" ? providers[selectedIndex + 1]?.name || null : null,
      hasPrevious: screen === "overview" && selectedIndex > 0,
      hasNext:
        screen === "overview" && selectedIndex < providers.length - 1,
      pageCurrent: screen === "overview" ? currentPage + 1 : null,
      pageTotal: screen === "overview" ? pageCount : null,
      hasPreviousPage: screen === "overview" && currentPage > 0,
      hasNextPage: screen === "overview" && currentPage < pageCount - 1,
    }),
  });

  const selectPage = (page: number) => {
    const nextPage = Math.max(0, Math.min(pageCount - 1, page));
    setSelectedIndex(nextPage * PROVIDERS_PER_PAGE);
  };

  return (
    <main
      className={`${styles.page} ${
        screen === "overview" && providers.length > 1 ? styles.pageWithNavigation : ""
      }`}
    >
      {screen === "overview" && providers.length > 0 ? (
        <DeviceShortcuts
          previous={showPreviousProvider}
          next={showNextProvider}
          enter={() => openProvider(selectedIndex)}
        />
      ) : null}
      <ReturnButton
        onReturn={screen === "detail" ? () => void showOverview() : onReturn}
        ariaLabel={
          screen === "detail"
            ? "Zurück zur Übersicht meiner Versorger"
            : "Zurück zum Hauptmenü"
        }
      />

      {screen === "overview" ? (
        <section className={styles.overview} aria-label="Meine Versorger">
          {isLoading ? (
            <ScreenState kind="loading" title="Versorger werden geladen …" />
          ) : providers.length === 0 ? (
            <ScreenState
              kind="empty"
              title="Noch keine Versorger hinterlegt"
              description="Eine Betreuungsperson kann Versorger in der Companion App eintragen."
              icon={<AppIcon icon={IconUserHeart} />}
            />
          ) : (
            <SelectableGrid
              className={styles.overviewGrid}
              ariaLabel={`Meine Versorger, Seite ${currentPage + 1} von ${pageCount}`}
            >
              {visibleProviders.map((provider, pageIndex) => {
                const index = pageStart + pageIndex;
                return (
                  <SelectableCard
                    key={provider.id}
                    className={styles.providerCard}
                    ref={(node) => {
                      providerButtonsRef.current[index] = node;
                    }}
                    title={provider.name}
                    media={
                      <span
                        className={styles.providerCategoryBadge}
                        style={providerColorProperties(provider.color)}
                        aria-hidden="true"
                      >
                        {provider.category}
                      </span>
                    }
                    selected={index === selectedIndex}
                    onFocus={() => setSelectedIndex(index)}
                    onClick={() => void openProvider(index)}
                    aria-label={`${provider.name}, ${provider.category}, Details ansehen`}
                  />
                );
              })}
            </SelectableGrid>
          )}

          {pageCount === 1 && providers.length > 1 ? (
            <ContentNavigation
              ariaLabel="Versorger auswählen"
              controllerEnabled={false}
              previousDisabled={selectedIndex <= 0}
              nextDisabled={selectedIndex >= providers.length - 1}
              onPrevious={() => setSelectedIndex(i => Math.max(0, i - 1))}
              onNext={() => setSelectedIndex(i => Math.min(providers.length - 1, i + 1))}
              statusTitle={providers[selectedIndex]?.name}
              status={<span>{selectedIndex + 1} von {providers.length}</span>}
            />
          ) : pageCount > 1 ? (
            <ContentNavigation
              ariaLabel="Seiten der Versorgerübersicht"
              onPrevious={() => selectPage(currentPage - 1)}
              onNext={() => selectPage(currentPage + 1)}
              controllerEnabled={false}
              previousDisabled={currentPage === 0}
              nextDisabled={currentPage === pageCount - 1}
              status={
                <>
                  <strong>Versorger</strong>
                  <span>
                    Seite {currentPage + 1} von {pageCount}
                  </span>
                </>
              }
            />
          ) : null}
        </section>
      ) : selectedProvider ? (
        <article
          className={styles.detail}
          style={providerColorProperties(selectedProvider.color)}
          aria-labelledby="provider-detail-heading"
        >
          <SplitDetailLayout
            visual={
              <div className={styles.detailBrand}>
                <AppIcon icon={IconUserHeart} />
                <strong>{selectedProvider.category}</strong>
              </div>
            }
            contentClassName={styles.detailInformation}
          >
            <header className={styles.detailHeader}>
              <h1 id="provider-detail-heading">{selectedProvider.name}</h1>
            </header>

            <dl className={styles.detailList}>
              <div className={styles.detailRow}>
                <span className={styles.detailRowIcon} aria-hidden="true">
                  <AppIcon icon={IconMapPin} />
                </span>
                <div>
                  <dt>Adresse</dt>
                  <dd>{selectedProvider.address || "Keine Adresse hinterlegt."}</dd>
                </div>
              </div>

              <div className={styles.detailRow}>
                <span className={styles.detailRowIcon} aria-hidden="true">
                  <AppIcon icon={IconClock} />
                </span>
                <div>
                  <dt>Öffnungszeiten</dt>
                  <dd>{selectedProvider.openingHours}</dd>
                </div>
              </div>

              {selectedProvider.notes ? (
                <div className={styles.detailRow}>
                  <span className={styles.detailRowIcon} aria-hidden="true">
                    <AppIcon icon={IconInfoCircle} />
                  </span>
                  <div>
                    <dt>Hinweis</dt>
                    <dd>{selectedProvider.notes}</dd>
                  </div>
                </div>
              ) : null}
            </dl>

            <div className={styles.callArea}>
              <ActionGroup ariaLabel="Versorger anrufen" align="start">
                <AccessibleButton
                  type="button"
                  intent="confirm"
                  className={styles.callButton}
                  role="enter"
                  disabled={!telephonyConfigured}
                  onClick={() => void startCall(selectedProvider.id)}
                  aria-label={`${selectedProvider.name} anrufen`}
                  icon={<AppIcon icon={IconPhone} />}
                >
                  Anrufen
                </AccessibleButton>
              </ActionGroup>
              {!telephonyConfigured ? (
                <p>Anrufen ist auf diesem Gerät noch nicht eingerichtet.</p>
              ) : null}
            </div>
          </SplitDetailLayout>
        </article>
      ) : null}
    </main>
  );
}
