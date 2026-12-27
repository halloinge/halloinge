import React from "react";

import styles from "./auth-wrapper.module.scss";
import { useHistory, useLocation } from "react-router-dom";
import { AppIcon } from "ui/AppIcon";
import { IconChevronLeft } from "@tabler/icons-react";
import classnames from "classnames";
import ButtonRouter from "components/ButtonRouter";
import type { LocationDescriptorObject } from "history";

interface AuthWrapperProps {
  children: React.ReactNode;
  logo?: React.ReactNode;
  rightSide?: React.ReactNode;
  customBack?: any;
  showBackLink?: boolean;
  backLinkText?: React.ReactNode;
  backLink?: string | boolean | LocationDescriptorObject;
  onClick?: () => void;
  hideImageMobile?: boolean;
  hideContentMobile?: boolean;
  backLinkIconReverse?: boolean;
  width?: number;
}

const AuthWrapper = ({
  children,
  logo,
  rightSide,
  customBack,
  showBackLink,
  backLinkText,
  backLink,
  hideContentMobile,
  hideImageMobile,
  backLinkIconReverse = true,
  width,
}: AuthWrapperProps) => {
  const location = useLocation();
  const history = useHistory();

  const classes = classnames(
    {
      [styles.loginHideContentMobile]: hideContentMobile === true,
      [styles.hideImageMobile]: hideImageMobile,
      [styles.rightSide]: rightSide,
      [styles.notRightSide]: !rightSide,
    },
    styles.login
  );

  const props: any = {
    icon: <AppIcon icon={IconChevronLeft} />,
    iconReverse: backLinkIconReverse,
    kind: "ghost",
    className: styles.backLink,
    to:
      typeof backLink === "object"
        ? backLink
        : { pathname: backLink, state: { prevPath: location.pathname } },
    replace: typeof backLink === "object",
  };

  if (location.backOption === "detailPage") {
    props.onClick = () => history.goBack();
  }

  const backLinkElement = customBack ? (
    customBack(props)
  ) : (
    <ButtonRouter {...props}>
      {backLinkText ? backLinkText : "Back to login"}
    </ButtonRouter>
  );

  return (
    <div id="auth-wrapper-scroll" className={classes}>
      <section
        className={styles.loginForm}
        style={{ width: width ? `${width}vw` : undefined }}
      >
        {logo && <div className={styles.loginLogo}>{logo}</div>}

        {showBackLink && backLinkElement}
        <div className={styles.loginFormContent}>{children}</div>
      </section>
      {rightSide && (
        <section
          className={styles.loginContent}
          style={{ width: width ? `${100 - width}vw` : undefined }}
        >
          {rightSide}
        </section>
      )}
    </div>
  );
};

export default AuthWrapper;

export function LoginWrapperTitle({ kind, ...other }: any) {
  const classes = classnames(styles.loginWrapperTitle, {
    [styles.loginWrapperTitleSmall]: kind === "small",
  });

  return <h1 className={classes} {...other} />;
}
