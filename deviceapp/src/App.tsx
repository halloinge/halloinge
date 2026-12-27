import { useDeviceKeyboard } from "./lib/deviceKeyboard";
import { homeKiosk } from "./lib/homeSetup";
import { lazy, useEffect } from "react";
import DevicePairingGate from "./components/DevicePairing/DevicePairingGate";
import { AccessibleButton } from "./components/AccessibleButton";
import ScreenState from "./components/DeviceUI/ScreenState";
import DeferredScreen from "./components/DeviceUI/DeferredScreen";
import PatientScreen from "./components/DeviceUI/PatientScreen";

const Wrapper = lazy(() => import("./components/Wrapper"));
const HomeSetup = lazy(() => import("./components/HomeSetup"));
const DesignSystem = lazy(() => import("./design-system"));
const TestDataRecorder = lazy(
  () => import("./components/AiScanner/TestDataRecorder/TestDataRecorder"),
);
const DownloadToolsPage = lazy(
  () => import("./components/DownloadTools/DownloadToolsPage"),
);

const DEFAULT_TITLE = "Hallo Inge";
const TEST_RECORDER_TITLE = "Test Data Recorder | Hallo Inge";
const DOWNLOAD_TOOLS_TITLE = "Desktop-App herunterladen | Hallo Inge";

function normalizedPathname() {
  return window.location.pathname.replace(/\/+$/, "") || "/";
}

function NotFound() {
  const goHome = () => window.location.assign("/");
  return (
    <PatientScreen
      ariaLabel="Seite nicht gefunden"
      centered
      onReturn={goHome}
      returnAriaLabel="Zurück zur Startseite"
    >
      <ScreenState
        kind="error"
        title="Seite nicht gefunden"
        headingLevel={1}
        action={
          <AccessibleButton type="button" intent="primary" role="enter" onClick={goHome}>
            Zurück zur Startseite
          </AccessibleButton>
        }
      />
    </PatientScreen>
  );
}

export default function App() {
  useDeviceKeyboard();
  const pathname = normalizedPathname();
  const isDesignSystem = pathname === "/design-system";
  const isTestDataRecorder = pathname === "/test-data-recorder";
  const isDownloadTools = pathname === "/download-tools";
  const isWrapperRoute =
    pathname === "/" ||
    pathname === "/menu" ||
    pathname.startsWith("/menu/") ||
    pathname === "/settings" ||
    pathname.startsWith("/settings/");
  const isProductionVideoRecorder =
    !import.meta.env.DEV &&
    (pathname === "/settings/video-recorder" ||
      pathname.startsWith("/settings/video-recorder/"));

  useEffect(() => {
    if (isDesignSystem) {
      document.title = "Designsystem · Device App";
      return;
    }
    document.title = isTestDataRecorder
      ? TEST_RECORDER_TITLE
      : isDownloadTools
        ? DOWNLOAD_TOOLS_TITLE
        : DEFAULT_TITLE;
  }, [isDesignSystem, isDownloadTools, isTestDataRecorder]);

  const Standalone = homeKiosk && pathname === "/home-start"
    ? HomeSetup
    : isDesignSystem
    ? DesignSystem
    : isTestDataRecorder
      ? TestDataRecorder
      : isDownloadTools
        ? DownloadToolsPage
        : null;

  if (Standalone) {
    return (
      <DeferredScreen>
        <Standalone />
      </DeferredScreen>
    );
  }

  if (isWrapperRoute && !isProductionVideoRecorder) {
    return (
      <DevicePairingGate>
        <DeferredScreen>
          <Wrapper />
        </DeferredScreen>
      </DevicePairingGate>
    );
  }

  return <NotFound />;
}
