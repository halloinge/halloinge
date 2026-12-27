import React from "react";
import { Switch, Route, useLocation } from "react-router-dom";
import Device from "./Device";
import Patient from "./Patient";
import Success from "./Success";
import Organization from "./Organization";
import DeviceCreate from "./DeviceCreate";
import styles from "./onboarding.module.scss";

export default function Onboarding() {
  const { pathname } = useLocation();

  return (
    <main key={pathname} className={styles.onboardingWrapper}>
      <Switch>
        <Route path="/onboarding/patient" component={Patient} />
        <Route path="/onboarding/device" component={Device} />
        <Route path="/onboarding/device-create" component={DeviceCreate} />
        <Route path="/onboarding/success" component={Success} />
        <Route path="/onboarding" component={Organization} />
      </Switch>
    </main>
  );
}
