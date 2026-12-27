import { AppIcon } from "ui/AppIcon";
import { IconChevronLeft } from "@tabler/icons-react";
import ButtonRouter from "components/ButtonRouter";
import React from "react";
import { Trans } from "react-i18next";
import classnames from "classnames";
import styles from "./returnButton.module.scss";

export default function ReturnButton({ overviewUrl, narrow, normal }: any) {
  const returnButtonClasses = classnames(styles.returnButton, {
    [`${styles.narrow}`]: narrow,
    [`${styles.normal}`]: normal,
  });

  return (
    <div>
      <ButtonRouter
        to={overviewUrl}
        className={returnButtonClasses}
        icon={<AppIcon icon={IconChevronLeft} />}
        iconReverse
        kind="tertiary"
      >
        <Trans>Return</Trans>
      </ButtonRouter>
    </div>
  );
}
