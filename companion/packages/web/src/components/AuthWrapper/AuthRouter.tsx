import React, { useEffect } from "react";
import { Route } from "react-router-dom";
import useAccount from "helpers/useAccount";
import { useLocation, useHistory } from "react-router-dom";
import ErrorOverlay from "components/ErrorOverlay";
import { Trans } from "react-i18next";
import {
  defaultLoadingWithResetText,
  LoadingWithResetProvider as SharedLoadingWithResetProvider,
  useLoadingWithResetContext,
  useSyncLoadingWithResetState,
} from "ui/platform";
import CompanionSync from "components/CompanionSync";

export { useLoadingWithResetContext };

type LoadingWithResetProviderProps = {
  children: React.ReactNode;
};

export const LoadingWithResetProvider = ({
  children,
}: LoadingWithResetProviderProps) => {
  const { logout } = useAccount();

  return (
    <SharedLoadingWithResetProvider
      onLogout={logout}
      resetLabel={<Trans>Reset local data</Trans>}
      appVersion={import.meta.env.REACT_APP_VERSION}
    >
      {children}
    </SharedLoadingWithResetProvider>
  );
};

export const useLoginRedirect = ({
  isAuthenticated,
  isLoading,
  isDelayedLoading,
}) => {
  const history = useHistory();
  useEffect(() => {
    if (isAuthenticated === false && isDelayedLoading === false) {
      const pathname = new URLSearchParams({
        pathname: history.location.pathname + history.location.search + history.location.hash,
      });

      history.push(`/login?${pathname}`);
    }
  }, [isAuthenticated, isLoading, isDelayedLoading, history]);
};

export default function useAuthRedirect() {
  const location = useLocation();
  const history = useHistory();

  const values = new URLSearchParams(location.search).getAll("success");
  if (values.length === 1 && (values[0] === "true" || values[0] === "false"))
    history.push(`/redirectsuccess/${location.search}`);

  return null;
}

export const RouteWithRedirect = ({ component: Component, ...rest }: any) => {
  return (
    <Route
      {...rest}
      render={(props) => {
        return <Component {...props} {...rest} />;
      }}
    />
  );
};

export const PrivateRouteWithOrganization = ({
  component: Component,
  ...rest
}: any) => {
  const { setLoadingWithResetState } = useLoadingWithResetContext();
  const { isAuthenticated, isLoading, isDelayedLoading, reduxToken, getToken } =
    useAccount();

  const showLoadingWithReset = isLoading || !reduxToken || !isAuthenticated;

  useLoginRedirect({
    isAuthenticated,
    isLoading,
    isDelayedLoading,
  });

  useAuthRedirect();

  useSyncLoadingWithResetState({
    isVisible: showLoadingWithReset,
    setLoadingWithResetState,
    ...defaultLoadingWithResetText,
  });

  if (showLoadingWithReset) return null;

  return (
    <Route
      {...rest}
      render={(props) => {
        return (
          <>
            <ErrorOverlay getToken={getToken} />
            <CompanionSync organization={props.match?.params?.organization} />
            <Component {...props} {...rest} />
          </>
        );
      }}
    />
  );
};

export const PrivateRoute = ({ component: Component, ...rest }: any) => {
  const { setLoadingWithResetState } = useLoadingWithResetContext();
  const {
    isAuthenticated,
    isLoading,
    isDelayedLoading,
    // token,
    reduxToken,
    getToken,
  } = useAccount();

  const showLoadingWithReset = isLoading || !reduxToken || !isAuthenticated;

  useSyncLoadingWithResetState({
    isVisible: showLoadingWithReset,
    setLoadingWithResetState,
    ...defaultLoadingWithResetText,
  });

  /*const loginRedirect =*/ useLoginRedirect({
    isAuthenticated,
    isLoading,
    isDelayedLoading,
  });

  if (showLoadingWithReset) return null;

  return (
    <Route
      {...rest}
      render={(props) => (
        <>
          <ErrorOverlay getToken={getToken} />
          <Component {...props} {...rest} />
        </>
      )}
    />
  );
};
