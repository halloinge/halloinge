import React from "react";
import styles from "./controls.module.scss";

type ControlsProps = {
  title?: string;
  description?: string;
  children: React.ReactNode;
};

export default function Controls({
  title,
  description,
  children,
}: ControlsProps) {
  return (
    <div className={styles.controlsWrapper}>
      {(title || description) && (
        <div className={styles.header}>
          {title && <h4 className={styles.title}>{title}</h4>}
          {description && <p className={styles.description}>{description}</p>}
        </div>
      )}
      <div className={styles.controls}>{children}</div>
    </div>
  );
}
