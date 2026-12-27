import React, { useCallback, useContext, useEffect, useState } from "react";
import { Modal } from "ui/Overlays";
import { useDispatch, useSelector } from "react-redux";
import authDuck, { getAuthToken } from "ducks/auth";
import { emptySplitApi } from "ducks/emptyApi";
import { identityRequest } from "./identityRequest";
export { identityRequest };

type Session = {
  token: string;
  expiresAt: string;
  openHealthPreview?: boolean;
  deviceOrigin?: string;
  manageProviderKeys?: boolean;
  iceServers?: string;
  localAccount: boolean;
  user: {
    sub: string;
    email: string;
    name: string;
    email_verified: boolean;
    twoFactorEnabled: boolean;
    "https://halloinge.com/roles": string[];
  };
};

function useSession() {
  const [logoutStatus, setLogoutStatus] = useState<"idle" | "pending" | "failed">("idle");
  const dispatch = useDispatch();
  const reduxToken = useSelector(getAuthToken);
  const [session, setSession] = useState<Session>();
  const [isLoading, setLoading] = useState(true);
  const clear = useCallback(() => {
    dispatch(authDuck.actions.setTokenSync(null));
    dispatch(emptySplitApi.util.resetApiState());
    setSession(undefined);
  }, [dispatch]);

  const getToken = useCallback(async () => {
    try {
      const current: Session = await identityRequest("session", {});
      if (!current.user?.sub || !current.token) throw new Error("No session");
      dispatch(authDuck.actions.setTokenSync(current.token));
      setSession(current);
      return true;
    } catch {
      clear();
      return false;
    } finally {
      setLoading(false);
    }
  }, [clear, dispatch]);

  useEffect(() => {
    void getToken();
  }, [getToken]);
  useEffect(() => {
    if (!session) return;
    const timeout = window.setTimeout(
      clear,
      Math.max(0, Date.parse(session.expiresAt) - Date.now()),
    );
    return () => window.clearTimeout(timeout);
  }, [session, clear]);

  const logout = useCallback(async () => {
    setLogoutStatus("pending");
    try {
      await identityRequest("auth/sign-out", {});
      clear();
      window.location.replace("/login");
    } catch {
      setLogoutStatus("failed");
    }
  }, [clear]);
  const roles = session?.user?.["https://halloinge.com/roles"] ?? [];
  return {
    user: session?.user,
    localAccount: session?.localAccount,
    openHealthPreview: session?.openHealthPreview,
    deviceOrigin: session?.deviceOrigin,
    manageProviderKeys: session?.manageProviderKeys,
    iceServers: session?.iceServers,
    isAuthenticated: Boolean(session),
    isLoading,
    isDelayedLoading: isLoading,
    reduxToken,
    token: reduxToken,
    isAdmin: roles.includes("admin"),
    isDebug: roles.includes("debug"),
    isDigiHfMed: false,
    getToken,
    logout,
    logoutStatus,
    dismissLogoutError: () => setLogoutStatus("idle"),
  };
}

const Account = React.createContext<ReturnType<typeof useSession> | undefined>(
  undefined,
);

export function AccountProvider({ children }: React.PropsWithChildren) {
  const account = useSession();
  return (
    <Account.Provider value={account}>
      {children}
      <Modal
        open={account.logoutStatus === "failed"}
        modalHeading="Abmeldung fehlgeschlagen"
        primaryButtonText="Erneut versuchen"
        secondaryButtonText="Schließen"
        onRequestClose={account.dismissLogoutError}
        onRequestSubmit={() => {
          void account.logout();
        }}
      >
        Du bist weiterhin angemeldet. Prüfe deine Verbindung und versuche es erneut.
      </Modal>
    </Account.Provider>
  );
}

export default function useAccount() {
  const account = useContext(Account);
  if (!account) throw new Error("Missing AccountProvider");
  return account;
}
