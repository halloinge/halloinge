import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import { FCM } from "@capacitor-community/fcm";
import useAccount from "helpers/useAccount";
import { buildCompanionBackendUrl } from "../backendBaseUrl";
import { appLink } from "../appLink";

type Status = "checking" | "unavailable" | "off" | "pending" | "on" | "denied" | "error";
type Navigation = { push: (path: string) => void };

export default function usePushNotifications(history: Navigation) {
  const { user, isAuthenticated, reduxToken } = useAccount();
  const [status, setStatus] = useState<Status>("checking");
  const [notice, showNotice] = useState(false);
  const control = useRef<(enabled: boolean) => void>(() => {});
  const toggle = useCallback((enabled: boolean) => control.current(enabled), []);

  useEffect(() => {
    if (!isAuthenticated || !user?.sub || !reduxToken) return;
    let active = true;
    let requested = false;
    let generation = 0;
    let timer: ReturnType<typeof setTimeout>;
    let writes = Promise.resolve();
    const update = (value: Status) => { if (active) setStatus(value); };
    // Native permission dialogs and token callbacks can fail to return. Expire
    // the attempt so a late reply cannot silently enable an abandoned request.
    const watch = (version: number, milliseconds: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!active || version !== generation) return;
        ++generation;
        requested = false;
        update("error");
      }, milliseconds);
    };
    const request = async (method: string, token?: string) => {
      const abort = new AbortController();
      const timeout = setTimeout(() => abort.abort(), 12000);
      try {
        const result = await fetch(buildCompanionBackendUrl("mobile/push"), {
          method, cache: "no-store", signal: abort.signal,
          headers: { authorization: "Bearer " + reduxToken, ...(token && { "content-type": "application/json" }) },
          body: token ? JSON.stringify({ platform: Capacitor.getPlatform(), token }) : undefined,
        });
        if (!result.ok) throw new Error("Push registration unavailable");
        return result;
      } finally { clearTimeout(timeout); }
    };
    const save = (version: number, token?: string) => {
      writes = writes.then(async () => {
        if (!active || version !== generation) return;
        await request(token ? "PUT" : "DELETE", token);
        if (version === generation) update(token ? "on" : "off");
      }).catch(() => { if (version === generation) update("error"); });
    };
    const listeners = [
      PushNotifications.addListener("registration", async event => {
        if (!active || !requested) return;
        const version = generation;
        watch(version, 20000);
        try {
          // iOS supplies an APNs token. Firebase can resolve it only after
          // registration. Android already supplies the FCM token.
          const token = Capacitor.getPlatform() === "ios" ? (await FCM.getToken()).token : event.value;
          if (!token) throw new Error();
          if (!active || version !== generation) return;
          clearTimeout(timer);
          save(version, token);
        } catch {
          if (version === generation) { clearTimeout(timer); update("error"); }
        }
      }),
      PushNotifications.addListener("registrationError", () => {
        if (requested) { clearTimeout(timer); update("error"); }
      }),
      PushNotifications.addListener("pushNotificationReceived", event => {
        if (active && requested && event.data?.type === "callback") showNotice(true);
      }),
      PushNotifications.addListener("pushNotificationActionPerformed", event => {
        const data = event.notification?.data;
        const path = data?.type === "callback" ? "/" :
          appLink(data?.url, import.meta.env.REACT_APP_AUTH_REDIRECT_URL);
        if (active && path) history.push(path);
      }),
    ];
    const ready = Promise.all(listeners);
    const register = async (prompt: boolean, version: number) => {
      watch(version, 45000);
      await ready;
      if (!active || version !== generation) return;
      const check = await PushNotifications.checkPermissions();
      if (!active || version !== generation) return;
      const permission = check.receive === "granted" || !prompt ? check : await PushNotifications.requestPermissions();
      if (!active || version !== generation) return;
      clearTimeout(timer);
      if (permission.receive !== "granted") {
        requested = false;
        if (!prompt) await request("DELETE");
        update("denied");
        return;
      }
      requested = true;
      watch(version, 20000);
      await PushNotifications.register();
    };
    const refresh = async () => {
      const version = ++generation;
      const state = await (await request("GET")).json();
      if (!active || version !== generation) return;
      if (state.enabled) await register(false, version);
      else {
        requested = false;
        update(state.available ? "off" : "unavailable");
      }
    };
    control.current = enabled => {
      clearTimeout(timer);
      const version = ++generation;
      update("pending");
      if (enabled) void register(true, version).catch(() => update("error"));
      else {
        requested = false;
        showNotice(false);
        save(version);
      }
    };
    const resume = () => {
      if (document.visibilityState === "visible" && requested) void refresh().catch(() => update("error"));
    };
    document.addEventListener("visibilitychange", resume);
    void ready.then(refresh).catch(() => update("error"));
    return () => {
      active = false;
      generation++;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
      control.current = () => {};
      for (const listener of listeners) void listener.then(handle => handle.remove()).catch(() => {});
    };
  }, [history, isAuthenticated, reduxToken, user?.sub]);

  return { status, toggle, notice, dismiss: () => showNotice(false) };
}

export const MobilePushContext = createContext<ReturnType<typeof usePushNotifications> | null>(null);
export const usePushContext = () => useContext(MobilePushContext);
