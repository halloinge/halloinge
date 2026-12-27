import { NativeInput } from "ui";
import React, { useId } from "react";
import styles from "./styles.module.scss";
import classNames from "classnames";

interface MultiCheckboxProps /*InputProps,*/
  extends React.ComponentPropsWithRef<"div"> {
  className?: string;
  icon?: React.ReactNode;
  id?: string;
  labelText?: React.ReactNode;
  name?: string;
  type?: string;
  value?: string;
  fullWidth?: boolean;
  kind?: string;
  description?: React.ReactNode;
  mobile?: string;
}

/** Multicheckbox is a bigger checkbox next to each other */
const MultiCheckbox = React.forwardRef<HTMLInputElement, MultiCheckboxProps>(
  (
    {
      className,
      icon,
      id,
      labelText,
      name,
      type = "checkbox",
      fullWidth,
      kind,
      description,
      mobile,
      ...other
    },
    ref,
  ) => {
    const generatedId = useId();
    const calcId = id || generatedId;

    const classes = classNames(
      {
        [styles.fullWidth]: fullWidth,
        [styles.vertical]: kind === "vertical",
        [styles.mobileVertical]: mobile === "vertical",
      },
      styles.wrapper,
      className,
    );

    return (
      <div className={classes}>
        <NativeInput id={calcId} type={type} name={name} ref={ref} {...other} />
        <label htmlFor={calcId} className={styles.label}>
          <div className={styles.selector} />
          <span className={styles.labelText}>
            {labelText}
            {description && (
              <span className={styles.description}>{description}</span>
            )}
          </span>

          {icon && <span className={styles.icon}>{icon}</span>}
        </label>
      </div>
    );
  },
);

MultiCheckbox.displayName = "MultiCheckbox";

export default MultiCheckbox;
