import React from "react";
import "./tailwind.css";
import "./scss/ui.scss";

import { Router, Route, Switch, Redirect } from "react-router-dom";
import { createBrowserHistory } from "history";
import Login from "components/Login";
import { NativePush } from "helpers/notifications/NativePush";
import { NativeNavigation } from "helpers/useAppUrlListener";
import {
  LoadingWithResetProvider,
  PrivateRouteWithOrganization,
  RouteWithRedirect,
} from "components/AuthWrapper/AuthRouter";

import Logout from "components/Logout";
import ErrorBoundaryWrapper from "components/ErrorBoundary";
import { PageLoading } from "ui/Primitives";
import { ThemeProvider } from "ui/Theme";
import { AccountProvider } from "helpers/useAccount";
import RedirectSuccess from "components/Logout/RedirectSuccess";
import ThemeHandler from "components/ThemeHandler";
import { VideoCallOverlay, VideoCallProvider } from "components/VideoCall";

const DesignSystem = React.lazy(() => import("./design-system"));
const Account = React.lazy(() => import("components/Account"));
const ReviewInvite = React.lazy(() => import("components/Invite"));
const Onboarding = React.lazy(() => import("components/Onboarding"));
const Settings = React.lazy(() => import("components/Settings"));
const SelectOrganization = React.lazy(
  () => import("components/SelectOrganization")
);

function App() {
  const [history] = React.useState(() => createBrowserHistory());
  const ErrorBoundaryWrapperMatch =
    import.meta.env.MODE === "development"
      ? React.Fragment
      : ErrorBoundaryWrapper;

  if (/^\/design-system\/?$/.test(history.location.pathname)) {
    return (
      <React.Suspense fallback={<PageLoading />}>
        <DesignSystem />
      </React.Suspense>
    );
  }

  return (
    <div className="App">
      <ThemeProvider>
        <ThemeHandler />
        <ErrorBoundaryWrapperMatch>
          <AccountProvider>
            <Router history={history}>
              <NativeNavigation />
              <NativePush>
                <VideoCallProvider>
                  <VideoCallOverlay />
                  <LoadingWithResetProvider>
                    <React.Suspense fallback={<PageLoading />}>
                      <Switch>
                        <RouteWithRedirect path="/login" component={Login} />
                        <Route path="/logout" component={Logout} />
                        <Route
                          path="/redirectsuccess"
                          component={RedirectSuccess}
                        />
                        <PrivateRouteWithOrganization
                          path="/account"
                          component={Account}
                        />
                        <Redirect
                          from="/:organization/onboarding/patient"
                          to="/:organization/users/new"
                        />
                        <Redirect
                          from="/:organization/onboarding/device"
                          to="/:organization/devices/new"
                        />
                        <Redirect
                          from="/:organization/onboarding/:step?"
                          to="/:organization/dashboard"
                        />

                        <PrivateRouteWithOrganization
                          path="/:organization/invite/:token?"
                          component={ReviewInvite}
                        />
                        <Redirect
                          from="/createOrganization/:entry?/:detail?"
                          to="/onboarding"
                        />
                        <PrivateRouteWithOrganization
                          path="/onboarding/:step?"
                          component={Onboarding}
                        />
                        <PrivateRouteWithOrganization
                          path="/:organization/:patient?/:action?/:detail?"
                          component={Settings}
                        />

                        <PrivateRouteWithOrganization
                          path="/"
                          component={SelectOrganization}
                        />
                      </Switch>
                    </React.Suspense>
                  </LoadingWithResetProvider>
                </VideoCallProvider>
              </NativePush>
            </Router>
          </AccountProvider>
        </ErrorBoundaryWrapperMatch>
      </ThemeProvider>
    </div>
  );
}

export default App;
