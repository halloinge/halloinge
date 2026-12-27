import React from "react";
import { useLocation } from "react-router-dom";
import styles from "./logout.module.scss";
import { AppIcon } from "ui/AppIcon";
import { IconChevronRight } from "@tabler/icons-react";
import { Trans } from "react-i18next";
import ButtonRouter from "components/ButtonRouter";
import email from "./email.svg";
import { Actions } from "ui/Patterns";
import { Button, Empty } from "ui/Primitives";

export default function RedirectSuccess() {
  const location = useLocation();

  const query = new URLSearchParams(location.search);
  const message = query.get("message");
  const success = query.get("success");

  return (
    <Empty
      className={styles.logout}
      title={<Trans>{message ? message : "No message"}</Trans>}
      kind="large"
      icon={<img src={email} alt="Email" className={styles.emailIcon} />}
    >
      <Actions>
        {success === "false" && (
          <Button href={`${import.meta.env.REACT_APP_SERVER_WEBSITE_URL}/posts`} kind="secondary">
            <Trans>Help & Support</Trans>
          </Button>
        )}

        <ButtonRouter to="/" icon={<AppIcon icon={IconChevronRight} />}>
          <Trans>Continue</Trans>
        </ButtonRouter>
      </Actions>
    </Empty>
  );
}
