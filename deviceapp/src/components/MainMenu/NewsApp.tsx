import { useDeviceText } from "@/components/DeviceAddress/context";
import { newsArticleUrl } from "@/lib/newsArticleUrl";
import { SlideReader, type Slide } from "./SlideReader";
import { textPages } from "./familyMailbox";
import NewsWebsite from "./NewsWebsite";
import { deviceDateKey } from "@/lib/deviceDate";
import { useAppTimeZone } from "@/lib/useAppTimeZone";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { IconNews } from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import {
  DeviceShortcuts,
  AccessibleButton,
  ContentNavigation,
  ReturnButton,
  ScreenState,
  SelectableCard,
  SelectableGrid,
  StatusIndicator,
} from "@/components/DeviceUI";
import { useRegisterActiveAppControls } from "@/components/DeviceControl";
import { useSelectionNavigation } from "@/lib/useExternalControllerEnabled";
import type { DeviceNewsArticle } from "@/lib/devicePairing";
import { useGetNewsQuery } from "@/store/deviceSettingsApi";
import styles from "./newsApp.module.scss";

const ARTICLES_PER_PAGE = 3;
const REFRESH_INTERVAL_MS = 15 * 60 * 1000;

function formattedPublishedAt(value: string | null, timeZone: string): string {
  if (!value) return "Zeit nicht angegeben";
  const date = new Date(value);
  const now = new Date();
  const datePart = new Intl.DateTimeFormat("de-DE", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: deviceDateKey(date, timeZone).slice(0, 4) === deviceDateKey(now, timeZone).slice(0, 4) ? undefined : "numeric",
  }).format(date);
  const timePart = new Intl.DateTimeFormat("de-DE", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
  return `${datePart}, ${timePart} Uhr`;
}

function articleStyle(color: string | undefined): CSSProperties {
  return { "--news-source-color": color || "#2f6fed" } as CSSProperties;
}

type NewsAppProps = {
  onReturn: () => void;
  suspended?: boolean;
};

export default function NewsApp({ onReturn, suspended = false }: NewsAppProps) {
  const { timeZone } = useAppTimeZone();
  const selectionNavigation = useSelectionNavigation();
  const { data, isLoading, isFetching, isError, refetch } = useGetNewsQuery(
    undefined,
    {
      pollingInterval: REFRESH_INTERVAL_MS,
      refetchOnFocus: true,
      refetchOnMountOrArgChange: true,
      refetchOnReconnect: true,
    },
  );
  const articles = useMemo(() => data?.articles || [], [data?.articles]);
  const sourcesById = useMemo(
    () => new Map((data?.sources || []).map((source) => [source.id, source])),
    [data?.sources],
  );
  const [screen, setScreen] = useState<"overview" | "detail" | "website" | "slides">("overview");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [selectedArticle, setSelectedArticle] = useState<DeviceNewsArticle | null>(null);
  const [slideTitle, setSlideTitle] = useState("");
  const [slides, setSlides] = useState<Slide[]>([]);
  function startSlides() {
    const first = selectedArticle ?? articles[selectedIndex];
    if (!first) return { message: "Zurzeit sind keine Meldungen verfügbar." };
    const source = articles.filter(item => item.sourceId === first.sourceId && item.id !== first.id);
    // Keep a snapshot while reading so a feed refresh cannot move the current page.
    setSlideTitle(first.sourceName);
    setSlides([first, ...source].flatMap((item, index) =>
      textPages([item.title, item.summary].filter(Boolean).join(" — "), 125)
        .map(text => ({ label: "Meldung " + (index + 1) + " von " + (source.length + 1), text }))));
    setScreen("slides");
    return { message: "Die Zeitungsdiashow startet." };
  }
  const articleButtonsRef = useRef<Array<HTMLButtonElement | null>>([]);
  const pageCount = Math.max(1, Math.ceil(articles.length / ARTICLES_PER_PAGE));
  const currentPage = Math.min(
    pageCount - 1,
    Math.floor(selectedIndex / ARTICLES_PER_PAGE),
  );
  const pageStart = currentPage * ARTICLES_PER_PAGE;
  const visibleArticles = articles.slice(
    pageStart,
    pageStart + ARTICLES_PER_PAGE,
  );

  useEffect(() => {
    setSelectedIndex((current) =>
      articles.length === 0 ? 0 : Math.min(current, articles.length - 1),
    );
  }, [articles.length]);

  useEffect(() => {
    if (screen === "detail" && !selectedArticle) {
      setScreen("overview");
      setSelectedArticle(null);
    }
  }, [screen, selectedArticle]);

  useEffect(() => {
    if (
      screen !== "overview" ||
      !selectionNavigation ||
      isLoading ||
      articles.length === 0
    ) {
      return;
    }
    articleButtonsRef.current[selectedIndex]?.focus();
  }, [articles.length, selectionNavigation, isLoading, screen, selectedIndex]);

  const openArticle = useCallback(
    (index: number) => {
      const article = articles[index];
      if (!article) {
        return {
          ok: false as const,
          error: {
            code: "not_found",
            message: "Diese Meldung ist nicht mehr verfügbar.",
          },
        };
      }
      setSelectedIndex(index);
      setSelectedArticle(article);
      setScreen("detail");
      return {
        message: `Die Meldung „${article.title}“ wird angezeigt.`,
        state: { screen: "detail", articleTitle: article.title },
      };
    },
    [articles],
  );

  const showOverview = useCallback(() => {
    setScreen("overview");
    setSelectedArticle(null);
    return {
      message: "Die Nachrichtenübersicht wird angezeigt.",
      state: { screen: "overview", selectedArticleNumber: selectedIndex + 1 },
    };
  }, [selectedIndex]);

  const showPreviousArticle = useCallback(() => {
    if (articles.length === 0) return { message: "Es sind keine Meldungen vorhanden." };
    const nextIndex = Math.max(0, selectedIndex - 1);
    setSelectedIndex(nextIndex);
    return {
      message:
        nextIndex === selectedIndex
          ? "Die erste Meldung ist bereits ausgewählt."
          : `„${articles[nextIndex].title}“ ist ausgewählt.`,
      state: { screen: "overview", selectedArticleNumber: nextIndex + 1 },
    };
  }, [articles, selectedIndex]);

  const showNextArticle = useCallback(() => {
    if (articles.length === 0) return { message: "Es sind keine Meldungen vorhanden." };
    const nextIndex = Math.min(articles.length - 1, selectedIndex + 1);
    setSelectedIndex(nextIndex);
    return {
      message:
        nextIndex === selectedIndex
          ? "Die letzte Meldung ist bereits ausgewählt."
          : `„${articles[nextIndex].title}“ ist ausgewählt.`,
      state: { screen: "overview", selectedArticleNumber: nextIndex + 1 },
    };
  }, [articles, selectedIndex]);

  useRegisterActiveAppControls({
    id: "news",
    label: screen === "detail" && selectedArticle ? selectedArticle.title : "Nachrichten",
    back: screen === "detail" ? showOverview : undefined,
    ...(screen === "overview" && articles.length > 0
      ? { next: showNextArticle, previous: showPreviousArticle }
      : {}),
    ...(screen === "overview" && pageCount > 1
      ? {
          next_page: () => {
            const nextPage = Math.min(pageCount - 1, currentPage + 1);
            setSelectedIndex(nextPage * ARTICLES_PER_PAGE);
            return {
              message:
                nextPage === currentPage
                  ? "Die letzte Nachrichtenseite wird bereits angezeigt."
                  : `Nachrichtenseite ${nextPage + 1} von ${pageCount} wird angezeigt.`,
            };
          },
          previous_page: () => {
            const nextPage = Math.max(0, currentPage - 1);
            setSelectedIndex(nextPage * ARTICLES_PER_PAGE);
            return {
              message:
                nextPage === currentPage
                  ? "Die erste Nachrichtenseite wird bereits angezeigt."
                  : `Nachrichtenseite ${nextPage + 1} von ${pageCount} wird angezeigt.`,
            };
          },
        }
      : {}),
    actions:
      screen === "overview"
        ? [
            {
              id: "open_selected",
              description: "Öffnet die ausgewählte Nachricht.",
              execute: () => openArticle(selectedIndex),
            },
            {
              id: "source_slideshow",
              description: "Startet die Diashow zur ausgewählten Nachrichtenquelle.",
              execute: startSlides,
            },
            {
              id: "refresh_news",
              description: "Lädt die Nachrichten neu.",
              execute: async () => {
                await refetch();
                return { message: "Die Nachrichten wurden aktualisiert." };
              },
            },
          ]
        : [
            {
              id: "show_overview",
              description: "Zeigt wieder die Nachrichtenübersicht.",
              execute: showOverview,
            },
          ],
    getState: () => ({
      status: isLoading || isFetching ? "loading" : isError ? "error" : "ready",
      screen,
      articleCount: articles.length,
      page: screen === "overview" ? currentPage + 1 : null,
      pageCount: screen === "overview" ? pageCount : null,
      selectedArticleNumber:
        articles.length > 0 && screen === "overview" ? selectedIndex + 1 : null,
      selectedArticle: selectedArticle
        ? {
            source: selectedArticle.sourceName,
            title: selectedArticle.title,
            summary: selectedArticle.summary,
            publishedAt: selectedArticle.publishedAt,
          }
        : null,
    }),
    getNavigation: () => ({
      kind: "item",
      current:
        screen === "overview" && articles[selectedIndex]
          ? selectedIndex + 1
          : null,
      total: screen === "overview" ? articles.length || null : null,
      currentLabel:
        screen === "overview" ? articles[selectedIndex]?.title || null : null,
      previousLabel:
        screen === "overview" ? articles[selectedIndex - 1]?.title || null : null,
      nextLabel:
        screen === "overview" ? articles[selectedIndex + 1]?.title || null : null,
      hasPrevious: screen === "overview" && selectedIndex > 0,
      hasNext:
        screen === "overview" && selectedIndex < articles.length - 1,
      pageCurrent: screen === "overview" ? currentPage + 1 : null,
      pageTotal: screen === "overview" ? pageCount : null,
      hasPreviousPage: screen === "overview" && currentPage > 0,
      hasNextPage: screen === "overview" && currentPage < pageCount - 1,
    }),
  }, screen === "overview");

  const selectPage = (page: number) => {
    const nextPage = Math.max(0, Math.min(pageCount - 1, page));
    setSelectedIndex(nextPage * ARTICLES_PER_PAGE);
  };

  if (screen === "slides") {
    return <SlideReader id="news" title={slideTitle} slides={slides} suspended={suspended}
      onReturn={() => setScreen(selectedArticle ? "detail" : "overview")} />;
  }
  const partialFailure = Boolean(data?.unavailableSourceIds.length);

  return (
    <main
      className={`${styles.page} ${
        screen === "detail" || (screen === "overview" && articles.length > 1) ? styles.pageWithNavigation : ""
      }`}
    >
      {screen === "overview" && articles.length > 0 ? (
        <DeviceShortcuts
          previous={showPreviousArticle}
          next={showNextArticle}
          enter={() => openArticle(selectedIndex)}
        />
      ) : null}
      <ReturnButton
        onReturn={screen === "website" ? () => setScreen("detail") : screen === "detail" ? () => void showOverview() : onReturn}
        ariaLabel={
          screen === "website" ? "Zurück zur Meldung" : screen === "detail"
            ? "Zurück zur Nachrichtenübersicht"
            : "Zurück zum Hauptmenü"
        }
      />

      {screen === "overview" ? (
        <section className={styles.overview} aria-label="Nachrichtenübersicht">
          {articles[selectedIndex] && <AccessibleButton className={styles.slideStart} onClick={startSlides}>
            Diashow · {articles[selectedIndex].sourceName}
          </AccessibleButton>}
          {partialFailure ? (
            <StatusIndicator kind="warning" announce className={styles.warning}>
              Einige Quellen sind gerade nicht erreichbar. Die verfügbaren Meldungen werden angezeigt.
            </StatusIndicator>
          ) : null}

          {isLoading ? (
            <ScreenState kind="loading" title="Nachrichten werden geladen …" />
          ) : !data ? (
            <ScreenState
              kind="offline"
              title="Nachrichten sind gerade nicht erreichbar"
              description="Bitte prüfe die Internetverbindung und versuche es erneut."
              action={
                <AccessibleButton type="button" intent="primary" onClick={() => void refetch()}>
                  Erneut versuchen
                </AccessibleButton>
              }
            />
          ) : articles.length === 0 && partialFailure ? (
            <ScreenState
              kind="offline"
              title="Nachrichtenquellen sind gerade nicht erreichbar"
              description="Bitte versuche es in einigen Minuten erneut."
              action={
                <AccessibleButton type="button" intent="primary" onClick={() => void refetch()}>
                  Erneut versuchen
                </AccessibleButton>
              }
            />
          ) : articles.length === 0 ? (
            <ScreenState
              kind="empty"
              title="Keine Meldungen verfügbar"
              description="Eine Betreuungsperson kann Nachrichtenquellen in der Companion App auswählen."
              icon={<AppIcon icon={IconNews} />}
              action={
                <AccessibleButton type="button" intent="primary" onClick={() => void refetch()}>
                  Aktualisieren
                </AccessibleButton>
              }
            />
          ) : (
            <SelectableGrid
              className={styles.articleGrid}
              ariaLabel={`Nachrichten, Seite ${currentPage + 1} von ${pageCount}`}
            >
              {visibleArticles.map((article, pageIndex) => {
                const index = pageStart + pageIndex;
                const source = sourcesById.get(article.sourceId);
                return (
                  <SelectableCard
                    key={article.id}
                    ref={(node) => {
                      articleButtonsRef.current[index] = node;
                    }}
                    className={styles.articleCard}
                    style={articleStyle(source?.color)}
                    eyebrow={article.sourceName}
                    title={article.title}
                    meta={formattedPublishedAt(article.publishedAt, timeZone)}
                    media={
                      <NewsImage article={article} />
                    }
                    selected={index === selectedIndex}
                    onFocus={() => setSelectedIndex(index)}
                    onClick={() => void openArticle(index)}
                    aria-label={`${article.sourceName}: ${article.title}. Meldung lesen`}
                  />
                );
              })}
            </SelectableGrid>
          )}

          {pageCount === 1 && articles.length > 1 ? (
            <ContentNavigation
              ariaLabel="Meldung auswählen"
              controllerEnabled={false}
              previousDisabled={selectedIndex <= 0}
              nextDisabled={selectedIndex >= articles.length - 1}
              onPrevious={() => setSelectedIndex(i => Math.max(0, i - 1))}
              onNext={() => setSelectedIndex(i => Math.min(articles.length - 1, i + 1))}
              statusTitle={articles[selectedIndex]?.title}
              status={<span>{selectedIndex + 1} von {articles.length}</span>}
            />
          ) : pageCount > 1 ? (
            <ContentNavigation
              ariaLabel="Seiten der Nachrichtenübersicht"
              onPrevious={() => selectPage(currentPage - 1)}
              onNext={() => selectPage(currentPage + 1)}
              controllerEnabled={false}
              previousDisabled={currentPage === 0}
              nextDisabled={currentPage === pageCount - 1}
              status={
                <>
                  <strong>Nachrichten</strong>
                  <span>
                    Seite {currentPage + 1} von {pageCount}
                  </span>
                </>
              }
            />
          ) : null}
        </section>
      ) : selectedArticle ? (
        <div className={styles.detailContainer} hidden={screen === "website"}>
        <NewsArticleDetail
          key={selectedArticle.id}
          article={selectedArticle}
          active={screen === "detail"}
          onSlides={startSlides}
          onOpenWebsite={() => setScreen("website")}
          onReturn={() => void showOverview()}
          color={sourcesById.get(selectedArticle.sourceId)?.color}
        />
        </div>
      ) : null}
      {screen === "website" && selectedArticle && newsArticleUrl(selectedArticle.url) ? (
        <NewsWebsite url={newsArticleUrl(selectedArticle.url)!} source={selectedArticle.sourceName}
          suspended={suspended} onReturn={() => setScreen("detail")} />
      ) : null}
    </main>
  );
}

function NewsImage({ article }: { article: DeviceNewsArticle }) {
  const [failed, setFailed] = useState(false);
  return article.imageUrl && !failed ? (
    <img src={article.imageUrl} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
  ) : (
    <span className={styles.sourceBanner} aria-hidden="true">
      <AppIcon icon={IconNews} />
      <strong>{article.sourceName}</strong>
    </span>
  );
}

function NewsArticleDetail({ article, color, onReturn, active, onOpenWebsite, onSlides }: {
  onSlides: () => { message: string };
  active: boolean;
  onOpenWebsite: () => void;
  article: DeviceNewsArticle;
  color: string | undefined;
  onReturn: () => void;
}) {
  const t = useDeviceText();
  const { timeZone } = useAppTimeZone();
  const originalUrl = newsArticleUrl(article.url);
  const nativeReader = window.avatarmedikiShell?.newsReader;
  const canOpenWebsite = Boolean(originalUrl && (!window.avatarmedikiShell || nativeReader));
  const openWebsite = () => {
    if (!originalUrl || !canOpenWebsite) return { message: "Diese Webseite kann hier nicht geöffnet werden." };
    if (nativeReader) onOpenWebsite();
    else window.open(originalUrl, "_blank", "noopener,noreferrer");
    return { message: "Der Originalartikel wird geöffnet." };
  };
  const contentRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ current: 1, total: 1 });
  const measure = useCallback(() => {
    const element = contentRef.current;
    if (!element || !element.clientHeight) return;
    const step = Math.max(1, element.clientHeight * 0.8);
    const max = Math.max(0, element.scrollHeight - element.clientHeight);
    const total = Math.ceil(max / step) + 1;
    const current = element.scrollTop >= max - 2 ? total : Math.floor(element.scrollTop / step) + 1;
    setPosition({ current, total });
  }, []);
  useEffect(() => {
    const element = contentRef.current;
    if (!element || !active) return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    measure();
    element.focus({ preventScroll: true });
    return () => observer.disconnect();
  }, [measure, active]);
  const move = useCallback((direction: number) => {
    const element = contentRef.current;
    if (element) {
      // Overlap keeps lines at the viewport edge readable on the next section.
      element.scrollTop += direction * element.clientHeight * 0.8;
      measure();
    }
    return { message: direction > 0 ? "Der nächste Abschnitt wird angezeigt." : "Der vorherige Abschnitt wird angezeigt." };
  }, [measure]);
  useRegisterActiveAppControls({
    id: "news", label: article.title, back: () => { onReturn(); return { message: "Die Nachrichtenübersicht wird angezeigt." }; },
    next: () => move(1), previous: () => move(-1),
    next_page: () => move(1), previous_page: () => move(-1),
    actions: [{ id: "source_slideshow", description: "Meldungen dieser Zeitung als Diashow lesen.", execute: onSlides }, ...(canOpenWebsite ? [{ id: "open_original", description: "Originalartikel auf der Webseite weiterlesen.", endAssistantSession: true, execute: openWebsite }] : []), { id: "show_overview", description: "Zur Nachrichtenübersicht zurückkehren.", execute: () => { onReturn(); return { message: "Die Nachrichtenübersicht wird angezeigt." }; } }],
    getState: () => ({ screen: "detail", articleTitle: article.title, section: position.current, sectionCount: position.total }),
    getNavigation: () => ({ kind: "page", current: position.current, total: position.total,
      currentLabel: `Abschnitt ${position.current}`, previousLabel: "Vorheriger Abschnitt", nextLabel: "Weiterlesen",
      hasPrevious: position.current > 1, hasNext: position.current < position.total }),
  }, active);
  const paragraphs = article.content?.length ? article.content : [article.summary];
  return (
    <article className={styles.detail} style={articleStyle(color)} aria-labelledby="news-article-heading">
      <div className={styles.detailContent} ref={contentRef} tabIndex={0} onScroll={measure} aria-label="Artikel lesen">
        <div>
          <header className={styles.detailHeader}>
            <p>{article.sourceName}</p>
            <span>{formattedPublishedAt(article.publishedAt, timeZone)}</span>
          </header>
          <AccessibleButton disabled={!active} onClick={onSlides}>Zeitung als Diashow</AccessibleButton>
          <h1 id="news-article-heading">{article.title}</h1>
          {article.imageUrl ? <div className={styles.detailImage}><NewsImage article={article} /></div> : null}
          {paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
          <footer className={styles.detailFooter}>
            {article.contentKind === "article" ? `Artikel von ${article.sourceName}`
              : article.contentKind === "feed" ? `Von ${article.sourceName} bereitgestellter Artikeltext.`
              : `Hier ist nur der von ${article.sourceName} bereitgestellte Auszug verfügbar.`}
            {canOpenWebsite ? (
              <div className={styles.originalAction}>
                <AccessibleButton intent="primary" role="enter" disabled={!active} onClick={openWebsite}>Auf der Webseite weiterlesen</AccessibleButton>
                {!nativeReader ? <p>{t("Die Webseite öffnet in einem neuen Tab. Schließe diesen Tab, um zu dieser Meldung zurückzukehren.")}</p> : null}
              </div>
            ) : null}
          </footer>
        </div>
      </div>
      {active ? <ContentNavigation ariaLabel="Im Artikel blättern"
        onPrevious={() => move(-1)} onNext={() => move(1)}
        previousDisabled={position.current === 1} nextDisabled={position.current === position.total}
        status={<><strong>Artikel lesen</strong><span>Abschnitt {position.current} von {position.total}</span></>} /> : null}
    </article>
  );
}
