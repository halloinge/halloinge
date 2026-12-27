import { Empty, InlineLoading } from "ui/Primitives";
import { useEffect } from "react";
import ButtonRouter from "components/ButtonRouter";
import styles from "./logout.module.scss";

import useAccount from "helpers/useAccount";

export default function Logout() {
  const { logout, logoutStatus } = useAccount();

  useEffect(() => {
    void logout();
  }, [logout]);

  return (
    <Empty
      className={styles.logout}
      title={logoutStatus === "pending" ? "Abmelden" : "Abmeldung nicht abgeschlossen"}
      icon={logoutStatus === "pending" && <InlineLoading description="Abmeldung läuft …" />}
    >
      <ButtonRouter to="/" kind="secondary">
        Zur Übersicht
      </ButtonRouter>
    </Empty>
  );
}
