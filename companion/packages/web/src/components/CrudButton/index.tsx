import React from "react";
import { Button, InlineLoading } from "ui";

import styles from "./styles.module.scss";
import { Trans } from "react-i18next";

export default function CrudButton({
  loading,
  status,
  wrapper,
  ...other
}: any) {
  const buttonProps: any = {
    id: other.id,
    children: other.children,
    kind: other.kind,
    large: other.large,
    type: "submit",
    icon: other.icon,
    href: other.href,
    form: other?.formId ? other?.formId : "settings-form",
    "data-testid": other["data-testid"],
  };


  if (wrapper === "inline") {
    return (
      <Button {...buttonProps} disabled={loading || other.disabled}>
        {loading ? <Trans>Saving...</Trans> : other.children}
      </Button>
    );
  }

  if (wrapper === "link") {
    return (
      <div className={styles.wrapperClasses}>
        {loading || status ? (
          <InlineLoading
            className={styles.saving}
            /* description={
              loading ? <Trans>Saving...</Trans> : <Trans>Saved</Trans>
            } */
            success={status}
          />
        ) : (
          <Button kind="ghost" type="submit" form={buttonProps.form} disabled={other.disabled} data-testid={buttonProps["data-testid"]} className={styles.linkButton}>{other.children}</Button>
        )}
      </div>
    );
  }

  return (
    <div className={styles.wrapperClasses}>
      <Button {...buttonProps} />
      {(loading || status) && (
        <InlineLoading
          className={styles.saving}
          description={
            loading ? <Trans>Saving...</Trans> : <Trans>Saved</Trans>
          }
          success={status}
        />
      )}
    </div>
  );
}
