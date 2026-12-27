import { AppIcon } from "ui/AppIcon";
import { IconCopy } from "@tabler/icons-react";
import { Button, TextInput, Tooltip } from "ui";
import type { ComponentProps } from "react";
import classNames from "classnames";

// derive the TextInput’s prop types directly from the component
type TextInputProps = ComponentProps<typeof TextInput>;

import React from "react";
import styles from "./inviteLink.module.scss";

interface TextInputWithCopyProps extends TextInputProps {
  value: string | number;
  tooltipContent?: (copied: boolean) => React.ReactNode;
  copyButtonText?: React.ReactNode;
}

export default function TextInputWithCopy({
  tooltipContent = () => "copy",
  copyButtonText,
  value,
  className,
  ...props
}: TextInputWithCopyProps) {
  const [copied, setCopied] = React.useState(false);

  const combinedClasses = classNames(styles.input, className);

  return (
    <div>
      <TextInput
        value={value}
        className={combinedClasses}
        {...props}
        readOnly
        addonAfter={
          <Tooltip content={tooltipContent(copied)}>
            <Button
              onClick={() => {
                navigator.clipboard.writeText(String(value));
                setCopied(true);
              }}
              icon={<AppIcon icon={IconCopy} />}
            >
              {copyButtonText}
            </Button>
          </Tooltip>
        }
      />
    </div>
  );
}
