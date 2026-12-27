import { AppIcon } from "ui/AppIcon";
import { IconPlus } from "@tabler/icons-react";
import React from "react";
import styles from "./addIcon.module.scss";

export default function AddIcon() {
  return <AppIcon icon={IconPlus} className={styles.icon} />;
}
