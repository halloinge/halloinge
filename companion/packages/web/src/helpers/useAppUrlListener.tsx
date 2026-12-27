import { nativeNavigation } from "./appLink";
import { useEffect } from "react";
import { useHistory } from "react-router-dom";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";

const useAppUrlListener = () => {
  const history = useHistory();
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let active = true;
    let received = false;
    const navigate = (url: string) => {
      const path = nativeNavigation(url, import.meta.env.REACT_APP_AUTH_REDIRECT_URL);
      if (active && path && path !== history.location.pathname + history.location.search) {
        history.replace(path);
      }
    };
    const listener = App.addListener("appUrlOpen", event => {
      received = true;
      navigate(event.url);
    });
    void listener.then(async () => {
      if (!active || received) return;
      const launch = await App.getLaunchUrl();
      if (launch?.url && !received) navigate(launch.url);
    }).catch(() => undefined);
    return () => {
      active = false;
      void listener.then(handle => handle.remove()).catch(() => undefined);
    };
  }, [history]);
};

export function NativeNavigation() {
  useAppUrlListener();
  return null;
}

export default useAppUrlListener;
