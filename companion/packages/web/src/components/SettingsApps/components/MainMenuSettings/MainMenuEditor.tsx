import React, { useEffect, useRef, useState } from "react";
import { AppIcon } from "ui/AppIcon";
import { IconPlus, IconX } from "@tabler/icons-react";
import { Checkbox, Empty, Modal, Panel, Pressable } from "ui";
import MainMenuIcon from "./MainMenuIcon";
import type { MainMenuApp, MainMenuAppId, MainMenuItem } from "./index";
import styles from "../../styles.module.scss";

// Keep pagination aligned with deviceapp/src/components/MainMenu/index.tsx.
const PAGE_SIZE = 8;

type Props = {
  items: MainMenuItem[];
  apps: readonly MainMenuApp[];
  iconStyle: "standard" | "familiar";
  onChange: (items: MainMenuItem[]) => void;
};

export default function MainMenuEditor({
  items,
  apps,
  iconStyle,
  onChange,
}: Props) {
  const [showApps, setShowApps] = useState(false);
  const [selectedApps, setSelectedApps] = useState<MainMenuAppId[]>([]);
  const [draggedId, setDraggedId] = useState<MainMenuAppId | null>(null);
  const [dropIndex, setDropIndex] = useState<{
    index: number;
    before: boolean;
  } | null>(null);
  const [dragPosition, setDragPosition] = useState({ x: 0, y: 0 });
  const [announcement, setAnnouncement] = useState("");
  const editorRef = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ appId: MainMenuAppId; x: number; y: number } | null>(
    null
  );
  const enabled = items.filter((item) => item.enabled);
  const available = items.filter((item) => !item.enabled);
  const pageCount = Math.max(1, Math.ceil(enabled.length / PAGE_SIZE));
  const appsById = new Map(apps.map((app) => [app.appId, app]));

  const cancelDrag = () => {
    pointer.current = null;
    setDraggedId(null);
    setDropIndex(null);
  };

  const move = (appId: MainMenuAppId, destination: number) => {
    const source = enabled.findIndex((item) => item.appId === appId);
    if (
      source < 0 ||
      destination < 0 ||
      destination >= enabled.length ||
      source === destination
    )
      return;
    const next = [...enabled];
    next.splice(destination, 0, next.splice(source, 1)[0]);
    // Hidden apps keep their settings but do not occupy positions on the tablet.
    onChange([...next, ...available]);
    setAnnouncement(
      `${appsById.get(appId)?.name} auf Position ${destination + 1} verschoben.`
    );
    requestAnimationFrame(() => {
      editorRef.current
        ?.querySelector<HTMLButtonElement>(`[data-menu-app="${appId}"] button`)
        ?.focus();
    });
  };

  const targetAt = (x: number, y: number) => {
    const grid = document
      .elementFromPoint(x, y)
      ?.closest<HTMLElement>("[data-menu-grid]");
    if (!grid || !editorRef.current?.contains(grid)) return null;
    let closest: { index: number; before: boolean } | null = null;
    let distance = Infinity;
    for (const tile of Array.from(
      grid.querySelectorAll<HTMLElement>("[data-menu-position]")
    )) {
      const rect = tile.getBoundingClientRect();
      // Pick an insertion edge in the nearest row, including the grid gaps.
      const dy = Math.max(rect.top - y, 0, y - rect.bottom);
      for (const before of [true, false]) {
        const dx = x - (before ? rect.left : rect.right);
        const candidate = dx * dx + dy * dy * 16;
        if (candidate < distance) {
          distance = candidate;
          closest = { index: Number(tile.dataset.menuPosition), before };
        }
      }
    }
    return closest;
  };

  useEffect(() => {
    if (!draggedId) return;
    let frame: number;
    const scroll = () => {
      let parent = editorRef.current?.parentElement;
      while (
        parent &&
        !(
          parent.scrollHeight > parent.clientHeight &&
          /auto|scroll/.test(getComputedStyle(parent).overflowY)
        )
      ) {
        parent = parent.parentElement;
      }
      const scroller = parent ?? document.scrollingElement;
      const rect = parent?.getBoundingClientRect();
      const top = Math.max(0, rect?.top ?? 0);
      const bottom = Math.min(
        window.innerHeight,
        rect?.bottom ?? window.innerHeight
      );
      const y = dragPosition.y;
      const delta = y < top + 64 ? -12 : y > bottom - 64 ? 12 : 0;
      if (delta && scroller) {
        scroller.scrollBy(0, delta);
        setDropIndex(targetAt(dragPosition.x, y));
      }
      frame = requestAnimationFrame(scroll);
    };
    frame = requestAnimationFrame(scroll);
    return () => cancelAnimationFrame(frame);
  }, [draggedId, dragPosition]);

  const selectedAvailable = available.filter((item) =>
    selectedApps.includes(item.appId)
  );
  const closeApps = () => {
    setShowApps(false);
    setSelectedApps([]);
  };
  const addSelectedApps = () => {
    if (selectedAvailable.length === 0) return;
    onChange([
      ...enabled,
      ...selectedAvailable.map((item) => ({ ...item, enabled: true })),
      ...available.filter((item) => !selectedApps.includes(item.appId)),
    ]);
    setAnnouncement(
      `${selectedAvailable
        .map((item) => appsById.get(item.appId)?.name)
        .join(", ")} hinzugefügt.`
    );
    closeApps();
  };

  return (
    <div
      ref={editorRef}
      className={styles.mainMenuEditorLayout}
      onKeyDown={(event) => {
        if (event.key === "Escape") cancelDrag();
      }}
    >
      <Panel as="section" className={styles.mainMenuPreviewPanel}
        aria-label="Gerätevorschau">
        <header>
          <div>
            <strong>Gerätevorschau</strong>
            <span>{enabled.length} Apps · 8 pro Seite</span>
          </div>
          <Pressable
            type="button"
            className={styles.mainMenuAddButton}
            aria-haspopup="dialog"
            aria-controls="main-menu-available-apps"
            onClick={() => {
              setSelectedApps([]);
              setShowApps(true);
            }}
          >
            <AppIcon icon={IconPlus} /> App hinzufügen
          </Pressable>
        </header>
        <div className={styles.mainMenuPreviewPages}>
          {Array.from({ length: pageCount }, (_, pageIndex) => (
            <section
              key={pageIndex}
              className={styles.mainMenuDevicePreview}
              aria-label={`Seite ${pageIndex + 1} von ${pageCount}`}
            >
              <h3 className={styles.mainMenuPageHeading}>
                Seite {pageIndex + 1} von {pageCount}
              </h3>
              <span className={styles.mainMenuPreviewBack} aria-hidden="true">
                ‹ Zurück
              </span>
              <div
                className={styles.mainMenuPreviewGrid}
                data-menu-grid="true"
                aria-label={`Apps, Seite ${pageIndex + 1} von ${pageCount}`}
              >
                {enabled
                  .slice(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE)
                  .map((item, offset) => {
                    const app = appsById.get(item.appId)!;
                    const index = pageIndex * PAGE_SIZE + offset;
                    return (
                      <div
                        key={item.appId}
                        className={styles.mainMenuPreviewTile}
                        data-menu-app={item.appId}
                        data-menu-position={index}
                        data-dragging={draggedId === item.appId}
                        data-insert-before={
                          draggedId !== null &&
                          dropIndex?.index === index &&
                          dropIndex.before
                        }
                        data-insert-after={
                          draggedId !== null &&
                          dropIndex?.index === index &&
                          !dropIndex.before
                        }
                      >
                        <Pressable
                          type="button"
                          className={styles.mainMenuTileDragButton}
                          aria-label={`${app.name} anordnen`}
                          aria-describedby="main-menu-sort-help"
                          onPointerDown={(event) => {
                            if (event.button !== 0 || !event.isPrimary) return;
                            pointer.current = {
                              appId: item.appId,
                              x: event.clientX,
                              y: event.clientY,
                            };
                            event.currentTarget.setPointerCapture(
                              event.pointerId
                            );
                          }}
                          onPointerMove={(event) => {
                            const start = pointer.current;
                            if (!start) return;
                            if (
                              Math.hypot(
                                event.clientX - start.x,
                                event.clientY - start.y
                              ) < 6 &&
                              !draggedId
                            )
                              return;
                            setDraggedId(start.appId);
                            setDragPosition({
                              x: event.clientX,
                              y: event.clientY,
                            });
                            setDropIndex(
                              targetAt(event.clientX, event.clientY)
                            );
                          }}
                          onPointerUp={(event) => {
                            const target = targetAt(
                              event.clientX,
                              event.clientY
                            );
                            if (
                              pointer.current &&
                              draggedId &&
                              target !== null
                            ) {
                              const source = enabled.findIndex(
                                (entry) =>
                                  entry.appId === pointer.current?.appId
                              );
                              const boundary =
                                target.index + (target.before ? 0 : 1);
                              move(
                                pointer.current.appId,
                                boundary > source ? boundary - 1 : boundary
                              );
                            }
                            cancelDrag();
                          }}
                          onPointerCancel={cancelDrag}
                          onLostPointerCapture={cancelDrag}
                          onKeyDown={(event) => {
                            const delta = {
                              ArrowLeft: -1,
                              ArrowRight: 1,
                              ArrowUp: -4,
                              ArrowDown: 4,
                            }[event.key];
                            if (delta !== undefined) {
                              event.preventDefault();
                              move(item.appId, index + delta);
                            }
                          }}
                        >
                          <MainMenuIcon
                            appId={item.appId}
                            iconStyle={iconStyle}
                            fallback={app.icon}
                            className={styles.mainMenuPreviewIcon}
                            standardClassName={app.iconClassName}
                          />
                          <strong>{app.name}</strong>
                        </Pressable>
                        <Pressable
                          type="button"
                          className={styles.mainMenuTileRemove}
                          aria-label={`${app.name} ausblenden`}
                          title="App ausblenden"
                          onClick={() => {
                            onChange(
                              items.map((entry) =>
                                entry.appId === item.appId
                                  ? { ...entry, enabled: false }
                                  : entry
                              )
                            );
                            setAnnouncement(`${app.name} ausgeblendet.`);
                          }}
                        >
                          <AppIcon icon={IconX} />
                        </Pressable>
                      </div>
                    );
                  })}
                {enabled.length === 0 && (
                  <Empty compact>
                    Keine Anwendungen eingerichtet
                  </Empty>
                )}
              </div>
            </section>
          ))}
        </div>
        <p id="main-menu-sort-help">
          Apps zwischen zwei Einträge ziehen. Die blaue Linie zeigt die
          Einfügeposition. Zum Verschieben auf eine andere Seite die App in die
          gewünschte Seite ziehen; am Rand wird automatisch gescrollt. Mit der
          Tastatur: App fokussieren und die Pfeiltasten verwenden.
        </p>
        <p>
          WhatsApp wird nur auf Geräten mit WhatsApp-Unterstützung angezeigt.
          Einstellungen werden im Wartungsmodus zusätzlich eingeblendet.
        </p>
      </Panel>
      <Modal
        id="main-menu-available-apps"
        open={showApps}
        inPortal
        overscrollBehavior="inside"
        modalHeading="App hinzufügen"
        modalAriaLabel="App hinzufügen"
        iconDescription="Schließen"
        primaryButtonText={
          selectedAvailable.length > 0
            ? `Hinzufügen (${selectedAvailable.length})`
            : "Hinzufügen"
        }
        primaryButtonDisabled={selectedAvailable.length === 0}
        secondaryButtonText="Abbrechen"
        onRequestClose={closeApps}
        onSecondarySubmit={closeApps}
        onRequestSubmit={addSelectedApps}
        shouldSubmitOnEnter={false}
      >
        {available.length === 0 ? (
          <p>Alle Apps sind bereits im Hauptmenü.</p>
        ) : (
          <>
            <p className={styles.mainMenuAppSelectionHelp}>
              Verfügbare Apps auswählen und zum Hauptmenü hinzufügen.
            </p>
            <ul className={styles.mainMenuAppList}>
              {available.map((item) => {
                const app = appsById.get(item.appId)!;
                return (
                  <li
                    key={item.appId}
                    className={styles.mainMenuAppChoice}
                    data-selected={selectedApps.includes(item.appId)}
                  >
                    <Checkbox
                      wrapperClassName={styles.mainMenuAppCheckbox}
                      id={`main-menu-add-${item.appId}`}
                      checked={selectedApps.includes(item.appId)}
                      onChange={(_, checked) =>
                        setSelectedApps((selected) =>
                          checked
                            ? [...selected, item.appId]
                            : selected.filter((id) => id !== item.appId)
                        )
                      }
                      labelText={
                        <span className={styles.mainMenuAvailableApp}>
                          <MainMenuIcon
                            appId={item.appId}
                            iconStyle={iconStyle}
                            fallback={app.icon}
                            className={styles.mainMenuAppIcon}
                            standardClassName={app.iconClassName}
                          />
                          <strong>{app.name}</strong>
                        </span>
                      }
                    />
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Modal>
      <span role="status" className={styles.mainMenuSrOnly}>
        {announcement}
      </span>
      {draggedId && (
        <div
          className={styles.mainMenuDragPreview}
          aria-hidden="true"
          style={{ left: dragPosition.x, top: dragPosition.y }}
        >
          <MainMenuIcon
            appId={draggedId}
            iconStyle={iconStyle}
            fallback={appsById.get(draggedId)!.icon}
            className={styles.mainMenuAppIcon}
            standardClassName={appsById.get(draggedId)!.iconClassName}
          />
          <strong>{appsById.get(draggedId)?.name}</strong>
        </div>
      )}
    </div>
  );
}
