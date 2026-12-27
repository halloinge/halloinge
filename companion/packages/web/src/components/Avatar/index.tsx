import React, { useState } from "react";
import { Avatar } from "ui";
import { buildCompanionBackendUrl } from "helpers/backendBaseUrl";

export default function AvatarElement({
  className,
  name,
  user,
  ...other
}: any) {
  const split = user && user.avatar ? user.avatar.split("/") : undefined;
  const fileName = split ? split[split.length - 1] : undefined;

  const image = fileName
    ? buildCompanionBackendUrl(
        `users/userimage/?file=user/resized/small/resized-${fileName}`
      )
    : user?.auth0User?.picture
    ? user?.auth0User?.picture
    : user?.picture
    ? user?.picture
    : undefined;

  const [brokenImage, setBrokenImage] = useState<string>();
  const fullName =
    (typeof name === "string" && name) ||
    [user?.meta?.firstName, user?.meta?.lastName].filter(Boolean).join(" ") ||
    user?.name;
  const initials =
    typeof fullName === "string"
      ? fullName
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((part: string) => part[0])
          .join("")
          .toUpperCase()
      : undefined;
  return (
    <Avatar
      className={className}
      image={image === brokenImage ? undefined : image}
      initials={initials}
      alt={typeof fullName === "string" ? fullName : ""}
      onError={() => setBrokenImage(image)}
      {...other}
    />
  );
}
