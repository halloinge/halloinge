import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconBulb,
  IconGauge,
  IconMaximize,
  IconPlayerPlayFilled,
  IconRefresh,
  IconSmartHome,
} from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import {
  executeHomeAssistantAction,
  HOME_ASSISTANT_ACTIONS,
  loadHomeAssistantSnapshot,
  type HomeAssistantAction,
  type HomeAssistantDomain,
  type HomeAssistantEntity,
  type HomeAssistantSnapshot,
} from "@/lib/homeAssistant";
import {
  AccessibleButton,
  ActionGroup,
  ScreenState,
  StatusIndicator,
} from "@/components/DeviceUI";
import { useRegisterActiveAppControls } from "../DeviceControl";
import styles from "./homeAssistantApp.module.scss";

const REFRESH_INTERVAL_MS = 15_000;

const DOMAIN_ICONS = {
  light: IconBulb,
  scene: IconPlayerPlayFilled,
  cover: IconMaximize,
  sensor: IconGauge,
  binary_sensor: IconAlertCircle,
  alert: IconAlertTriangle,
} satisfies Record<HomeAssistantDomain, typeof IconBulb>;

const ACTION_LABELS: Record<HomeAssistantAction, string> = {
  turn_on: "Einschalten",
  turn_off: "Ausschalten",
  activate: "Starten",
  open: "Öffnen",
  close: "Schließen",
  acknowledge: "Warnung bestätigen",
};

const ACTION_RESULT_LABELS: Record<HomeAssistantAction, string> = {
  turn_on: "eingeschaltet",
  turn_off: "ausgeschaltet",
  activate: "gestartet",
  open: "geöffnet",
  close: "geschlossen",
  acknowledge: "bestätigt",
};

const EMPTY_SNAPSHOT: HomeAssistantSnapshot = {
  configured: false,
  connected: false,
  entities: [],
  updatedAt: null,
};

function isAbortError(error: unknown) {
  return Boolean(
    error &&
      typeof error === "object" &&
      "name" in error &&
      error.name === "AbortError",
  );
}

function stateProjection(snapshot: HomeAssistantSnapshot) {
  return {
    configured: snapshot.configured,
    connected: snapshot.connected,
    devices: snapshot.entities.slice(0, 32).map((entity, index) => ({
      number: index + 1,
      name: entity.name,
      state: entity.stateLabel,
      actions: entity.actions,
    })),
  };
}

export default function HomeAssistantApp() {
  const [snapshot, setSnapshot] =
    useState<HomeAssistantSnapshot>(EMPTY_SNAPSHOT);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [pendingEntityId, setPendingEntityId] = useState<string | null>(null);
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  const refresh = useCallback(async (background = false, signal?: AbortSignal) => {
    if (background) setRefreshing(true);
    else setLoading(true);
    try {
      const next = await loadHomeAssistantSnapshot(signal);
      setSnapshot(next);
      setError("");
      return next;
    } catch (refreshError) {
      if (isAbortError(refreshError)) return null;
      setError(
        refreshError instanceof Error
          ? refreshError.message
          : "Home Assistant ist derzeit nicht erreichbar.",
      );
      return null;
    } finally {
      if (background) setRefreshing(false);
      else setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void refresh(false, controller.signal);
    const interval = window.setInterval(
      () => void refresh(true),
      REFRESH_INTERVAL_MS,
    );
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [refresh]);

  const runAction = useCallback(
    async (entity: HomeAssistantEntity, action: HomeAssistantAction) => {
      if (!entity.actions.includes(action)) {
        throw new Error("Diese Aktion ist für das Gerät nicht verfügbar.");
      }
      setPendingEntityId(entity.id);
      setError("");
      try {
        await executeHomeAssistantAction(entity.id, action);
        await refresh(true);
      } catch (actionError) {
        const message =
          actionError instanceof Error
            ? actionError.message
            : "Die Home-Assistant-Aktion konnte nicht ausgeführt werden.";
        setError(message);
        throw actionError;
      } finally {
        setPendingEntityId(null);
      }
    },
    [refresh],
  );

  const controlDevice = useCallback(
    async ({ number, action }: Record<string, unknown>) => {
      const entityIndex = Number(number) - 1;
      const currentSnapshot = snapshotRef.current;
      const entity = currentSnapshot.entities[entityIndex];
      if (!Number.isInteger(entityIndex) || !entity) {
        return {
          ok: false as const,
          error: {
            code: "not_found",
            message: `Nenne bitte eine Gerätenummer zwischen 1 und ${currentSnapshot.entities.length}.`,
          },
        };
      }
      if (
        typeof action !== "string" ||
        !(HOME_ASSISTANT_ACTIONS as readonly string[]).includes(action) ||
        !entity.actions.includes(action as HomeAssistantAction)
      ) {
        return {
          ok: false as const,
          error: {
            code: "action_not_allowed",
            message: `Diese Aktion ist für „${entity.name}“ gerade nicht verfügbar.`,
          },
        };
      }
      await runAction(entity, action as HomeAssistantAction);
      return {
        message: `„${entity.name}“ wurde ${ACTION_RESULT_LABELS[action as HomeAssistantAction]}.`,
        state: stateProjection(snapshotRef.current),
      };
    },
    [runAction],
  );

  const controllable = useMemo(
    () => snapshot.entities.some((entity) => entity.actions.length > 0),
    [snapshot.entities],
  );

  useRegisterActiveAppControls({
    id: "home_assistant",
    label: "Zuhause",
    actions: controllable
      ? [
          {
            id: "control_device",
            description:
              "Steuert ein sichtbares, freigegebenes Zuhause-Gerät anhand seiner Nummer und einer aktuell angebotenen Aktion.",
            parameters: {
              type: "object",
              properties: {
                number: {
                  type: "integer",
                  minimum: 1,
                  description: "Die sichtbare Gerätenummer, beginnend bei 1.",
                },
                action: {
                  type: "string",
                  enum: HOME_ASSISTANT_ACTIONS,
                  description:
                    "Eine der aktuell beim Gerät angebotenen Aktionen, zum Beispiel turn_on, close oder acknowledge.",
                },
              },
              required: ["number", "action"],
              additionalProperties: false,
            },
            parseArguments: (args: Record<string, unknown>) => {
              if (typeof args.number !== "number" || !Number.isInteger(args.number)) {
                throw new Error("Die Gerätenummer muss eine ganze Zahl sein.");
              }
              if (
                typeof args.action !== "string" ||
                !(HOME_ASSISTANT_ACTIONS as readonly string[]).includes(args.action)
              ) {
                throw new Error("Die Home-Assistant-Aktion ist nicht erlaubt.");
              }
              return { number: args.number, action: args.action };
            },
            execute: controlDevice,
          },
        ]
      : [],
    getState: () => stateProjection(snapshotRef.current),
  });

  if (loading) {
    return (
      <main className={styles.app} aria-label="Zuhause">
        <ScreenState
          kind="loading"
          title="Zuhause wird verbunden …"
          icon={<AppIcon icon={IconSmartHome} />}
          headingLevel={1}
        />
      </main>
    );
  }

  if (!snapshot.configured) {
    if (error) {
      return (
        <main className={styles.app} aria-label="Zuhause">
          <ScreenState
            kind="error"
            title="Verbindung nicht möglich"
            description={error}
            headingLevel={1}
            action={
              <AccessibleButton
                type="button"
                intent="primary"
                onClick={() => void refresh(false)}
                icon={<AppIcon icon={IconRefresh} />}
                iconReverse
              >
                Erneut versuchen
              </AccessibleButton>
            }
          />
        </main>
      );
    }
    return (
      <main className={styles.app} aria-label="Zuhause">
        <ScreenState
          kind="info"
          title="Home Assistant einrichten"
          description="Eine Betreuungsperson kann die Verbindung und die freigegebenen Geräte einrichten."
          icon={<AppIcon icon={IconSmartHome} />}
          headingLevel={1}
        />
      </main>
    );
  }

  return (
    <main className={styles.app} aria-label="Zuhause">
      <header className={styles.header}>
        <div>
          <span>Home Assistant</span>
          <h1>Mein Zuhause</h1>
          <p>
            {snapshot.connected
              ? `${snapshot.entities.length} freigegebene Geräte verbunden`
              : "Verbindung unterbrochen"}
          </p>
        </div>
        <AccessibleButton
          type="button"
          busy={refreshing}
          busyLabel="Wird aktualisiert …"
          onClick={() => void refresh(true)}
          icon={<AppIcon icon={IconRefresh} />}
          iconReverse
        >
          Aktualisieren
        </AccessibleButton>
      </header>

      {error ? (
        <StatusIndicator kind="error" announce className={styles.error}>
          {error}
        </StatusIndicator>
      ) : null}

      {snapshot.entities.length === 0 ? (
        <ScreenState
          kind="empty"
          title="Noch keine Geräte freigegeben"
          description="Eine Betreuungsperson kann Geräte in der Companion App freigeben."
          icon={<AppIcon icon={IconSmartHome} />}
        />
      ) : (
        <section className={styles.grid} aria-label="Freigegebene Geräte">
          {snapshot.entities.map((entity, index) => (
            <article
              key={entity.id}
              className={styles.card}
              data-active={entity.state === "on"}
              data-warning={
                (entity.domain === "binary_sensor" && entity.state === "on") ||
                (entity.domain === "alert" &&
                  (entity.state === "on" || entity.state === "off"))
              }
            >
              <div className={styles.deviceIcon} aria-hidden="true">
                <AppIcon icon={DOMAIN_ICONS[entity.domain]} />
                <span>{index + 1}</span>
              </div>
              <div className={styles.deviceCopy}>
                <h2>{entity.name}</h2>
                <strong>{entity.stateLabel}</strong>
                {entity.detail ? <small>{entity.detail}</small> : null}
              </div>
              {entity.actions.length > 0 ? (
                <ActionGroup className={styles.actions} ariaLabel={`${entity.name} bedienen`}>
                  {entity.actions.map((action) => (
                    <AccessibleButton
                      key={action}
                      type="button"
                      busy={pendingEntityId === entity.id}
                      busyLabel="Wird ausgeführt …"
                      disabled={
                        pendingEntityId !== null && pendingEntityId !== entity.id
                      }
                      onClick={() =>
                        void runAction(entity, action).catch(() => undefined)
                      }
                    >
                      {ACTION_LABELS[action]}
                    </AccessibleButton>
                  ))}
                </ActionGroup>
              ) : null}
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
