import { shortcutForKey, useDeviceActions, type DeviceKey } from "@/lib/deviceKeyboard";
import {
  createElement,
  forwardRef,
  isValidElement,
  useRef,
  type ButtonHTMLAttributes,
  type ComponentType,
  type ReactNode,
} from "react";
import { cva } from "class-variance-authority";
import { IconLoader2 } from "@tabler/icons-react";
import { AppIcon } from "../DeviceUI/AppIcon";
import { Pressable } from "../DeviceUI/Controls";
import { cn } from "../DeviceUI/utils";
import styles from "./accessibleButton.module.scss";

const patientButton = cva(
  "inline-flex items-center justify-center gap-2 touch-manipulation disabled:opacity-50 motion-safe:transition-[background,border-color,transform]",
  {
    variants: {
      appearance: {
        default:
          "bg-surface-interactive border-border text-text enabled:hover:border-border-strong enabled:hover:bg-surface-interactive-hover",
        light:
          "bg-surface-light border-border-on-light text-text-on-light shadow-[0_0.3rem_0.8rem_#4735271f] enabled:hover:border-border-strong-on-light enabled:hover:bg-surface-light-raised focus-visible:outline-focus-on-light",
      },
      intent: {
        neutral: "",
        primary:
          "bg-primary-fill text-white border-primary-border enabled:hover:bg-primary-hover",
        confirm: "bg-confirm-fill text-white border-[#7adbaa] enabled:hover:bg-[#21895c]",
        danger: "bg-danger-fill text-white border-[#f19a9f] enabled:hover:bg-[#bf3b46]",
      },
      kind: {
        default:
          "min-h-prominent rounded-control border-solid px-7 py-4 text-[2.3em] font-[750] tracking-[0.02em] enabled:active:translate-y-0.5",
        hidden: "min-h-0 rounded-none border-0 bg-transparent p-0 text-inherit",
      },
      busy: { true: "disabled:cursor-wait" },
    },
  },
);

type AccessibleButtonIcon = ReactNode | ComponentType<{ "aria-hidden"?: boolean }>;
export type AccessibleButtonKind = "default" | "hidden";
export type AccessibleButtonAppearance = "default" | "light";
export type AccessibleButtonRole = DeviceKey;
export type AccessibleButtonIntent = "neutral" | "primary" | "confirm" | "danger";

export type AccessibleButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "role" | "onClick"
> &
  (
    | { role: AccessibleButtonRole; onClick?: () => void }
    | { role?: undefined; onClick?: ButtonHTMLAttributes<HTMLButtonElement>["onClick"] }
  ) & {
    icon?: AccessibleButtonIcon;
    iconReverse?: boolean;
    appearance?: AccessibleButtonAppearance;
    intent?: AccessibleButtonIntent;
    kind?: AccessibleButtonKind;
    busy?: boolean;
    busyLabel?: ReactNode;
  };

function renderIcon(icon: AccessibleButtonIcon) {
  if (isValidElement(icon)) return icon;
  if (typeof icon === "function") {
    return createElement(icon, { "aria-hidden": true });
  }
  return icon;
}

export const AccessibleButton = forwardRef<HTMLButtonElement, AccessibleButtonProps>(
  function AccessibleButton(
    {
      "aria-keyshortcuts": ariaKeyShortcuts,
      className,
      children,
      disabled,
      busy = false,
      busyLabel,
      icon,
      iconReverse = false,
      appearance = "default",
      intent = "neutral",
      kind = "default",
      role,
      onClick,
      ...props
    },
    forwardedRef,
  ) {
    const buttonRef = useRef<HTMLButtonElement>(null);
    const renderedIcon = icon ? renderIcon(icon) : null;
    const shortcutKey = role ? shortcutForKey(role) : undefined;
    useDeviceActions(
      buttonRef,
      role
        ? {
            [role]:
              disabled || busy
                ? undefined
                : (onClick ??
                  (() => {
                    const button = buttonRef.current;
                    if (button?.type === "submit") button.form?.requestSubmit(button);
                  })),
          }
        : {},
    );

    return (
      <Pressable
        {...props}
        ref={(element) => {
          buttonRef.current = element;
          if (typeof forwardedRef === "function") {
            forwardedRef(element);
          } else if (forwardedRef) {
            forwardedRef.current = element;
          }
        }}
        data-device-keys={role}
        onClick={onClick}
        disabled={disabled || busy}
        className={cn(
          patientButton({
            kind,
            busy,
            appearance: kind === "default" ? appearance : null,
            intent: kind === "default" ? intent : null,
          }),
          kind === "default" && styles.button,
          className,
        )}
        aria-keyshortcuts={ariaKeyShortcuts ?? shortcutKey}
        aria-busy={busy || undefined}
      >
        {busy ? <AppIcon icon={IconLoader2} spin /> : null}
        {!busy && iconReverse ? renderedIcon : null}
        {busy && busyLabel ? busyLabel : children}
        {!busy && !iconReverse ? renderedIcon : null}
      </Pressable>
    );
  },
);
