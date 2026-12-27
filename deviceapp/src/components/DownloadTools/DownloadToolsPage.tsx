import { AppIcon, ReturnButton } from "@/components/DeviceUI";
import { Anchor, Disclosure, DisclosureTrigger } from "@/components/DeviceUI";
import {
  IconDeviceLaptop,
  IconDeviceMobile,
  IconDownload,
  IconFileZip,
  IconHistory,
  IconMaximize,
  IconTerminal2,
  type TablerIcon,
} from "@tabler/icons-react";

import styles from "./downloadTools.module.scss";

const WINDOWS_KIOSK_DOWNLOAD = "/downloads/OMAT-Windows-Kiosk-Launcher.zip";

type DownloadLink = Readonly<{
  label: string;
  accessibleLabel?: string;
  href: string;
  primary?: boolean;
}>;

type AppDownload = Readonly<{
  title: string;
  icon: TablerIcon;
  links: readonly DownloadLink[];
}>;

const appDownloads: readonly AppDownload[] = [
  {
    title: "Windows",
    icon: IconMaximize,
    links: [
      {
        label: "Herunterladen",
        accessibleLabel: "App für Windows herunterladen",
        href: "/downloads/desktop/windows",
        primary: true,
      },
    ],
  },
  {
    title: "Mac",
    icon: IconDeviceLaptop,
    links: [
      {
        label: "Herunterladen",
        accessibleLabel: "App für Mac herunterladen",
        href: "/downloads/desktop/macos",
        primary: true,
      },
    ],
  },
  {
    title: "Android",
    icon: IconDeviceMobile,
    links: [
      {
        label: "APK herunterladen",
        accessibleLabel: "App für Android als APK herunterladen",
        href: "/downloads/desktop/android",
        primary: true,
      },
    ],
  },
  {
    title: "Linux",
    icon: IconTerminal2,
    links: [
      {
        label: "x64 · .deb",
        accessibleLabel: "Linux x64 als DEB herunterladen",
        href: "/downloads/desktop/linux-x64-deb",
        primary: true,
      },
      {
        label: "x64 · AppImage",
        accessibleLabel: "Linux x64 als AppImage herunterladen",
        href: "/downloads/desktop/linux-x64-appimage",
      },
      {
        label: "ARM64 · .deb",
        accessibleLabel: "Linux ARM64 als DEB herunterladen",
        href: "/downloads/desktop/linux-arm64-deb",
      },
      {
        label: "ARM64 · AppImage",
        accessibleLabel: "Linux ARM64 als AppImage herunterladen",
        href: "/downloads/desktop/linux-arm64-appimage",
      },
    ],
  },
];

export default function DownloadToolsPage() {
  return (
    <main className={styles.page}>
      <section className={styles.content}>
        <ReturnButton inline onReturn={() => window.location.assign("/")} ariaLabel="Zurück zur Startseite" />

        <header className={styles.header}>
          <h1>Hallo Inge herunterladen</h1>
        </header>

        <div className={styles.downloadGrid}>
          {appDownloads.map((download) => (
            <article className={styles.toolCard} key={download.title}>
              <h2 className={styles.cardTitle}>
                <AppIcon icon={download.icon} />
                <span>{download.title}</span>
              </h2>
              <div className={styles.downloadActions}>
                {download.links.map((link) => (
                  <Anchor
                    className={
                      link.primary
                        ? styles.downloadButton
                        : styles.secondaryDownloadButton
                    }
                    aria-label={link.accessibleLabel}
                    href={link.href}
                    key={link.href}
                  >
                    <AppIcon icon={IconDownload} />
                    {link.label}
                  </Anchor>
                ))}
              </div>
            </article>
          ))}
        </div>

        <Disclosure className={styles.legacyTool}>
          <DisclosureTrigger>
            <AppIcon icon={IconHistory} />
            Windows Chrome Kiosk (alt)
          </DisclosureTrigger>
          <Anchor href={WINDOWS_KIOSK_DOWNLOAD} download>
            <AppIcon icon={IconFileZip} />
            ZIP herunterladen
          </Anchor>
        </Disclosure>
      </section>
    </main>
  );
}
