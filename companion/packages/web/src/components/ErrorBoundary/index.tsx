import React from "react";
import { ConfirmAction } from "ui/Overlays";
import { Disclosure, DisclosureTrigger } from "ui/Controls";
import { LoadError } from "ui/SettingsFeedback";
import { Stack } from "ui/Patterns";

import styles from "./styles.module.scss";

export default class ErrorBoundaryWrapper extends React.Component<any, any> {
  constructor(props) {
    super(props);
    this.state = { error: null, errorInfo: null };
  }

  //useAuthStatus

  componentDidCatch(error, errorInfo) {
    // Catch errors in any components below and re-render with error message
    this.setState({
      error: error,
      errorInfo: errorInfo,
    });
    // You can also log error messages to an error reporting service here
  }

  reload = () => {
    window.location.replace(window.location.pathname);
    //window.location.reload(false);
  };

  clearLocalStorage = () => {
    localStorage.clear();
    window.location.replace(window.location.pathname);
    //window.location.reload(false);
  };

  render() {
    if (this.state.errorInfo) {
      // Error path
      return (
        <Stack className={styles.errorWrapper}>
          <LoadError title="Diese Seite konnte nicht angezeigt werden." onReload={this.reload}>
            Lade die Seite erneut. Wenn der Fehler bleibt, kannst du die lokalen Einstellungen
            zurücksetzen.
          </LoadError>
          <Disclosure>
            <DisclosureTrigger>Technische Details</DisclosureTrigger>
            <pre>
              {this.state.error?.toString()}
              {this.state.errorInfo.componentStack}
            </pre>
          </Disclosure>
          <ConfirmAction
            kind="danger--secondary"
            heading="Lokale Daten löschen?"
            description="Alle im lokalen Speicher dieser Website abgelegten Einstellungen werden gelöscht."
            confirmLabel="Daten löschen"
            onConfirm={this.clearLocalStorage}
          >
            Lokale Daten zurücksetzen
          </ConfirmAction>
        </Stack>
      );
    }
    // Normally, just render children

    return this.props.children;
  }
}
