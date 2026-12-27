import React from "react";
import background from "../../ui/see.webp";

import styles from "./loginImage.module.scss";

export default function LoginImage() {
  return (
    <div className={styles.loginContent}>
      <img key={background} alt="" aria-hidden="true" src={background} />
    </div>
  );
}
