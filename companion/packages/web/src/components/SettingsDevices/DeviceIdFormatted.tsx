import { deviceKindHasFeature } from "helpers/devices/deviceList";
import React from "react";
import { Trans } from "react-i18next";
import styles from "./deviceIdFormatted.module.scss";

export default function DeviceIdFormatted({ children, title, kind }: any) {
  if (deviceKindHasFeature("analog", kind)) return <Trans>analog device</Trans>;

  if (!children) return <Trans>No deviceId found</Trans>;
  const deviceId = String(children);

  // Object IDs and Hallo Inge hardware IDs do not use the legacy
  // prefix-000-000 display convention.
  if (kind === "objectId" || kind === "avatarmediki") {
    return (
      <span className={styles.name}>
        {title && (
          <>
            <Trans>{title}</Trans>{" "}
          </>
        )}
        {deviceId}
      </span>
    );
  }
  const deviceIdSplit = deviceId.split("-");
  const deviceIdSuffix = deviceIdSplit[1];

  // Some locally managed devices have an opaque ID without a dash. Display
  // those IDs unchanged instead of applying the legacy formatter.
  if (!deviceIdSuffix) {
    return (
      <span className={styles.name}>
        {title && (
          <>
            <Trans>{title}</Trans>{" "}
          </>
        )}
        {deviceId}
      </span>
    );
  }

  const groups = deviceIdSuffix.match(/.{1,3}/g) || [deviceIdSuffix];

  return (
    <span className={styles.name}>
      {title && (
        <>
          <Trans>{title}</Trans>{" "}
        </>
      )}
      {deviceIdSplit[0]}-
      {groups.map((e, i) => (
        <span key={i}>{e}</span>
      ))}
    </span>
  );
}
