import { useEffect } from "react";
import { useSelector } from "react-redux";
import { appsApi } from "ducks/appsApi";
import { getAuthToken } from "ducks/auth";
import { deviceLiveUpdated } from "ducks/deviceLive";
import { store } from "ducks/store";
import { companionSocketUrl } from "helpers/backendBaseUrl";
import {
  handleDeviceCommandMessage,
  registerDeviceCommandSender,
} from "./deviceCommands";
import { settingsChangedTags } from "./settingsInvalidation";

const ORGANIZATION_ID = /^[a-f\d]{24}$/i;
const RECONNECT_MIN_DELAY_MS = 1_000;
const RECONNECT_MAX_DELAY_MS = 30_000;
const HEARTBEAT_INTERVAL_MS = 25_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function syncSocketUrl(): string | null {
  try {
    return companionSocketUrl("sync");
  } catch {
    return null;
  }
}

function reconnectDelay(attempt: number): number {
  const exponential = Math.min(
    RECONNECT_MAX_DELAY_MS,
    RECONNECT_MIN_DELAY_MS * 2 ** Math.min(attempt, 5)
  );
  return Math.round(exponential * (0.8 + Math.random() * 0.4));
}

function setLiveState(
  deviceId: string,
  update: {
    online?: boolean;
    state?: Record<string, unknown> | null;
    changedAt?: string;
  }
) {
  store.dispatch(
    deviceLiveUpdated({
      deviceId,
      ...update,
    })
  );
}

function handleSyncMessage(
  rawValue: string,
  knownDeviceIds: Set<string>
): void {
  let message: Record<string, unknown>;
  try {
    const parsed = JSON.parse(rawValue) as unknown;
    if (!isRecord(parsed) || typeof parsed.type !== "string") return;
    message = parsed;
  } catch {
    return;
  }

  if (handleDeviceCommandMessage(message)) return;

  if (
    message.type === "settings.changed" &&
    typeof message.patientId === "string"
  ) {
    store.dispatch(
      appsApi.util.invalidateTags(settingsChangedTags(message.patientId))
    );
    return;
  }

  if (message.type === "welcome" && Array.isArray(message.devices)) {
    message.devices.forEach((entry) => {
      if (!isRecord(entry) || typeof entry.deviceId !== "string") return;
      knownDeviceIds.add(entry.deviceId);
      setLiveState(entry.deviceId, { online: entry.online === true });
    });
    return;
  }

  if (
    message.type === "device.presence" &&
    typeof message.deviceId === "string"
  ) {
    knownDeviceIds.add(message.deviceId);
    setLiveState(message.deviceId, {
      online: message.online === true,
      changedAt:
        typeof message.changedAt === "string"
          ? message.changedAt
          : new Date().toISOString(),
    });
    return;
  }

  if (
    message.type === "device.state" &&
    typeof message.deviceId === "string" &&
    isRecord(message.state)
  ) {
    knownDeviceIds.add(message.deviceId);
    setLiveState(message.deviceId, {
      online: true,
      state: message.state,
      changedAt:
        typeof message.receivedAt === "string"
          ? message.receivedAt
          : new Date().toISOString(),
    });
  }
}

export default function CompanionSync({
  organization,
}: {
  organization?: string;
}) {
  const token = useSelector(getAuthToken) as string | undefined;

  useEffect(() => {
    const url = syncSocketUrl();
    if (
      !url ||
      !token ||
      !organization ||
      !ORGANIZATION_ID.test(organization)
    ) {
      return;
    }

    const knownDeviceIds = new Set<string>();
    let disposed = false;
    let reconnectAttempt = 0;
    let reconnectTimer: number | null = null;
    let heartbeatTimer: number | null = null;
    let socket: WebSocket | null = null;
    let unregisterCommandSender: (() => void) | null = null;

    const clearTimers = () => {
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer);
      reconnectTimer = null;
      heartbeatTimer = null;
    };

    const markKnownDevicesOffline = () => {
      knownDeviceIds.forEach((deviceId) =>
        setLiveState(deviceId, { online: false })
      );
    };

    const scheduleReconnect = () => {
      if (disposed || reconnectTimer !== null) return;
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, reconnectDelay(reconnectAttempt++));
    };

    const connect = () => {
      if (disposed || socket) return;
      try {
        socket = new WebSocket(url);
      } catch {
        socket = null;
        scheduleReconnect();
        return;
      }

      const activeSocket = socket;
      activeSocket.onopen = () => {
        reconnectAttempt = 0;
        activeSocket.send(
          JSON.stringify({
            type: "hello",
            role: "companion",
            token,
            organization,
          })
        );
        unregisterCommandSender?.();
        unregisterCommandSender = registerDeviceCommandSender((message) => {
          if (activeSocket.readyState !== WebSocket.OPEN) return false;
          try {
            activeSocket.send(JSON.stringify(message));
            return true;
          } catch {
            return false;
          }
        });
        heartbeatTimer = window.setInterval(() => {
          if (activeSocket.readyState === WebSocket.OPEN) {
            activeSocket.send(JSON.stringify({ type: "heartbeat" }));
          }
        }, HEARTBEAT_INTERVAL_MS);
      };
      activeSocket.onmessage = (event) => {
        if (typeof event.data === "string") {
          handleSyncMessage(event.data, knownDeviceIds);
        }
      };
      activeSocket.onerror = () => activeSocket.close();
      activeSocket.onclose = () => {
        if (socket === activeSocket) socket = null;
        unregisterCommandSender?.();
        unregisterCommandSender = null;
        if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer);
        heartbeatTimer = null;
        markKnownDevicesOffline();
        scheduleReconnect();
      };
    };

    connect();

    return () => {
      disposed = true;
      clearTimers();
      const activeSocket = socket;
      socket = null;
      unregisterCommandSender?.();
      unregisterCommandSender = null;
      activeSocket?.close();
      markKnownDevicesOffline();
      knownDeviceIds.clear();
    };
  }, [organization, token]);

  return null;
}
