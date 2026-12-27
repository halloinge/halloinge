import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { Provider } from "react-redux";

import { store } from "./ducks/store";
import "./translation/i18n";
import * as Sentry from "@sentry/react";
import packageJson from "../package.json";
// import * as serviceWorkerRegistration from "./serviceWorkerRegistration";
// import { Capacitor } from "@capacitor/core";

// Telemetry is opt-in. Never forward raw exceptions, breadcrumbs or URLs.
if (import.meta.env.REACT_APP_SENTRY_ENABLED === "true" && import.meta.env.REACT_APP_SENTRY_DSN) {
  Sentry.init({
    dsn: import.meta.env.REACT_APP_SENTRY_DSN,
    release: import.meta.env.REACT_APP_SENTRY_RELEASE || `${packageJson.name}@${packageJson.version}`,
    environment: import.meta.env.REACT_APP_SENTRY_ENVIRONMENT || import.meta.env.MODE,
    sendDefaultPii: false,
    maxBreadcrumbs: 0,
    beforeSend: (event) => ({
      type: event.type,
      event_id: event.event_id,
      timestamp: event.timestamp,
      release: event.release,
      environment: event.environment,
      level: event.level,
      message: "Companion app error",
    }),
    beforeSendTransaction: () => null,
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Provider store={store}>
      <App />
    </Provider>
  </React.StrictMode>,
);
/*
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      registrations.forEach((registration) => {
        registration.unregister();
      });
    });
  });
}

if ("caches" in window) {
  caches.keys().then(function (cacheNames) {
    cacheNames.forEach(function (cacheName) {
      caches.delete(cacheName);
    });
  });
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("/service-worker.js")
    .then((registration) => {
      console.log("Service worker registered:", registration);

      registration.update(); // Update to this new service worker
    });
}
*/
