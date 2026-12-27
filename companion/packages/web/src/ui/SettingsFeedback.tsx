import { Button, Callout } from "./Primitives";
import type { ReactNode } from "react";

type FeedbackProps = {
  onReload: () => void;
  title?: string;
  children?: ReactNode;
};

export function SettingsConflict({
  onReload,
  title = "Neuere Einstellungen verfügbar",
  children = "Ihr Entwurf bleibt erhalten, bis Sie neu laden.",
}: FeedbackProps) {
  return (
    <Callout
      kind="warning"
      role="alert"
      title={title}
      actions={
        <Button kind="secondary" onClick={onReload}>
          Aktuellen Stand laden
        </Button>
      }
    >
      {children}
    </Callout>
  );
}

export function LoadError({
  onReload,
  title,
  children,
  retryLabel = "Erneut laden",
}: FeedbackProps & { retryLabel?: ReactNode }) {
  return (
    <Callout
      kind="error"
      title={title}
      actions={
        <Button kind="secondary" onClick={onReload}>
          {retryLabel}
        </Button>
      }
    >
      {children}
    </Callout>
  );
}
