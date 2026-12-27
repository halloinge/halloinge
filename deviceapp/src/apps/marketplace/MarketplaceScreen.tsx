import { useState } from "react";
import { AccessibleButton, StandardFlow, ReturnButton, ScreenState, ScreenTitle } from "@/components/DeviceUI";
import type { AppCard, DeviceInstallation } from "./contract";
import Checklist from "./Checklist";
import FrameScreen from "./FrameScreen";
import { useScreenNavigation } from "./useScreenNavigation";
import styles from "./marketplace.module.scss";

type Props = {
  appId: string;
  installations: DeviceInstallation[] | null | undefined;
  onRetry: () => void;
  onReturn: () => void;
  suspended?: boolean;
};

function Cards({ cards, onReturn }: { cards: AppCard[]; onReturn: () => void }) {
  const [index, setIndex] = useState(0);
  const card = cards[index];
  const { previous, next } = useScreenNavigation("Karten", index, cards.length, setIndex, onReturn);
  return (
    <StandardFlow
      onReturn={onReturn}
      description={card.title}
      position={`${index + 1} von ${cards.length}`}
      navigationLabel="Karten durchblättern"
      atStart={index === 0}
      atEnd={index === cards.length - 1}
      onPrevious={previous}
      onNext={next}
    >
      <article className={styles.card} key={index} aria-live="polite">
        <ScreenTitle>{card.title}</ScreenTitle>
        <p>{card.body}</p>
      </article>
    </StandardFlow>
  );
}

export default function MarketplaceScreen({ appId, installations, onRetry, onReturn, suspended }: Props) {
  // A URL never grants access. Resolve it against the current device projection
  // on every render and discard drafts on reassignment, update or revocation.
  const app = installations?.find(entry => entry.appId === appId);
  if (!app) {
    return (
      <main className={styles.screen}>
        <ReturnButton onReturn={onReturn} />
        {installations === undefined ? (
          <ScreenState kind="loading" title="App wird geladen …" />
        ) : installations === null ? (
          <ScreenState kind="offline" title="Die Verbindung ist unterbrochen."
            action={<AccessibleButton onClick={onRetry}>Erneut versuchen</AccessibleButton>} />
        ) : (
          <ScreenState kind="info" title="Diese App ist hier nicht verfügbar."
            action={<AccessibleButton onClick={onReturn}>Zum Hauptmenü</AccessibleButton>} />
        )}
      </main>
    );
  }
  const key = `${app.installationId}:${app.package.manifest.version}`;
  if ("digest" in app) {
    return suspended ? null : <FrameScreen key={key + app.digest} app={app} onReturn={onReturn} />;
  }
  const view = app.package.device;
  return view.type === "cards"
    ? <Cards key={key} cards={view.cards} onReturn={onReturn} />
    : <Checklist key={key} app={app} quickAdd={view.quickAdd} onReturn={onReturn} />;
}
