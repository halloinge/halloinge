import { Component, Suspense, type ReactNode } from "react";
import { AccessibleButton } from "../AccessibleButton";
import PatientScreen from "./PatientScreen";
import ScreenState from "./ScreenState";

type Props = {
  children: ReactNode;
  loadingTitle?: string;
  onReturn?: () => void;
  returnAriaLabel?: string;
};

// Keep the surrounding app and its background services mounted when an
// optional screen fails to load. Only a failed root screen needs a reload.
export default class DeferredScreen extends Component<Props> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    const { children, loadingTitle, onReturn, returnAriaLabel } = this.props;
    const { failed } = this.state;
    const title = failed
      ? "Die Ansicht konnte nicht geladen werden."
      : loadingTitle ?? "Wird geladen …";
    const status = (
      <div role="dialog" aria-label={title} className="fixed inset-0 z-[1200]">
        <PatientScreen
          centered
          ariaLabel={title}
          onReturn={onReturn}
          returnAriaLabel={returnAriaLabel}
        >
          <ScreenState
            kind={failed ? "error" : "loading"}
            title={title}
            action={failed && (
              <AccessibleButton
                role="enter"
                intent="primary"
                onClick={onReturn ?? (() => window.location.reload())}
              >
                {onReturn ? "Zurück" : "Erneut laden"}
              </AccessibleButton>
            )}
          />
        </PatientScreen>
      </div>
    );
    return failed ? status : <Suspense fallback={status}>{children}</Suspense>;
  }
}
