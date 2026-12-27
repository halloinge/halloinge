import React from "react";
import { useTranslation } from "react-i18next";
import LoginWrapper from "components/AuthWrapper";
import LoginImage from "components/Login/LoginImage";
import styles from "./onboarding.module.scss";

type Props = Omit<React.ComponentProps<typeof LoginWrapper>, "rightSide"> & {
  step?: 1 | 2 | 3;
};

export default function SetupLayout({ step, children, ...props }: Props) {
  const { t } = useTranslation();
  return (
    <LoginWrapper rightSide={<LoginImage />} {...props}>
      {step && (
        <div className={styles.progress}>
          {t("Step {{step}} of 3", { step })}
          <span aria-hidden>
            {[1, 2, 3].map((n) => (
              <i key={n} data-active={n <= step} />
            ))}
          </span>
        </div>
      )}
      {children}
    </LoginWrapper>
  );
}
