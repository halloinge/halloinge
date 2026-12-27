import React from "react";
import { deviceByKind } from "helpers/devices/deviceList";
import { AppIcon } from "ui/AppIcon";
import { IconHelpSquare } from "@tabler/icons-react";
import styles from "./styles.module.scss";

export default function DeviceIcon({
  className,
  device = "unknown",
  ...other
}: any) {
  const deviceKind = deviceByKind(device);
  return (
    <div
      {...other}
      className={`${styles.deviceIcon} ${className ? className : ""}`}
    >
      {deviceKind?.image ? (
        <img
          alt={`Icon of the device ${deviceKind?.name}`}
          src={deviceKind?.image}
        />
      ) : (
        <AppIcon
          icon={IconHelpSquare}
          className={styles.deviceIconImage}
        />
      )}
    </div>
  );
}
