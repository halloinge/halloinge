import React from "react";
import { useIsDesktop } from "ui/platform";
import { Actions } from "ui";
import { useSettingsContent } from "../SettingsContentContext";
import DeleteModalSettings from "./DeleteModalSettings";

export const DeleteButtonWrapper = (props: any) => {
  const { additionalHeader, customDelete, urlId, hideDelete } = useSettingsContent();
  const isDesktop = useIsDesktop();
  const canDelete = urlId !== "new" && !hideDelete && !isDesktop;
  if (!additionalHeader && !canDelete) return null;

  return (
    <Actions>
      {additionalHeader}
      {customDelete || (canDelete && <DeleteModalSettings {...props} />)}
    </Actions>
  );
};
