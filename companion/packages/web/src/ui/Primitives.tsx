import React, { forwardRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import cx from "classnames";
import { cva, type VariantProps } from "class-variance-authority";
import { Anchor, DataTable, Pressable } from "./Controls";
import { cn } from "./utils";
import { AppIcon } from "./AppIcon";
import {
  IconAlertTriangle,
  IconChevronRight,
  IconCircleCheck,
  IconInfoCircle,
  IconUser,
} from "@tabler/icons-react";

type Content = React.PropsWithChildren<{ className?: string }>;
const buttonVariants = cva(
  "ui-btn inline-flex min-h-touch max-w-full items-center justify-center gap-[0.55rem] rounded-control border border-solid border-transparent text-center font-[620] leading-[1.35] tracking-[-0.012em] no-underline select-none transition-[filter,transform] enabled:active:scale-98 enabled:hover:brightness-95 [&[href]]:hover:brightness-95 [&[href]]:active:scale-98 disabled:opacity-55 disabled:shadow-none aria-disabled:opacity-55 aria-disabled:shadow-none",
  {
    variants: {
      kind: {
        primary: "bg-action text-white shadow-[0_2px_4px_#164ab427]",
        secondary: "border-line bg-surface text-ink shadow-panel",
        tertiary: "bg-tint text-accent",
        ghost: "bg-transparent text-accent",
        danger: "bg-danger-action text-white",
        "danger--primary": "bg-danger-action text-white",
        "danger--secondary": "bg-danger-bg text-danger",
      },
      size: {
        small: "px-[0.7rem] py-[0.4rem] text-[0.875rem]",
        default: "px-4 py-[0.65rem] text-[0.9375rem]",
        large: "min-h-[52px] px-[1.35rem] py-[0.65rem] text-[1rem]",
      },
      square: { true: "min-w-touch p-[0.6rem]" },
      reverse: { true: "flex-row-reverse" },
    },
  }
);

type ActionProps = React.HTMLAttributes<
  HTMLButtonElement | HTMLAnchorElement
> & {
  type?: "button" | "submit" | "reset" | "link";
  href?: string;
  target?: string;
  rel?: string;
  onClick?: React.MouseEventHandler<HTMLButtonElement | HTMLAnchorElement>;
  form?: string;
  disabled?: boolean;
  icon?: ReactNode;
  kind?: VariantProps<typeof buttonVariants>["kind"];
  small?: boolean;
  large?: boolean;
  iconReverse?: boolean;
};

export const Button = forwardRef<
  HTMLButtonElement | HTMLAnchorElement,
  ActionProps
>(function Button(
  {
    icon,
    iconReverse,
    kind = "primary",
    small,
    large,
    className,
    children,
    type = "button",
    href,
    disabled,
    onClick,
    ...rest
  },
  ref
) {
  const classes = cn(buttonVariants({
    kind,
    size: small ? "small" : large ? "large" : "default",
    square: !!icon && !children,
    reverse: iconReverse,
  }), "ui-btn--" + kind, className, {
    "ui-btn--small": small,
    "ui-btn--large": large,
    "ui-btn--reverse": iconReverse,
    "ui-btn--square": !!icon && !children,
  });
  const label = (
    <>
      {children}
      {icon && <span className="ui-btn__icon inline-flex items-center">{icon}</span>}
    </>
  );
  if (href || type === "link") {
    return (
      <Anchor
        {...rest}
        className={classes}
        ref={ref as React.Ref<HTMLAnchorElement>}
        href={disabled ? undefined : href}
        aria-disabled={disabled || undefined}
        onClick={disabled ? undefined : onClick}
      >
        {label}
      </Anchor>
    );
  }
  return (
    <Pressable
      {...rest}
      className={classes}
      disabled={disabled}
      onClick={onClick}
      type={type}
      ref={ref as React.Ref<HTMLButtonElement>}
    >
      {label}
    </Pressable>
  );
});

export function Link({
  children,
  href,
  onClick,
  className,
  ...rest
}: React.AnchorHTMLAttributes<HTMLAnchorElement> & {
  href?: string;
  className?: string;
  onClick?: React.MouseEventHandler<HTMLAnchorElement>;
}) {
  const classes = cx("ui-link", className);
  if (!href && onClick) {
    return (
      <Pressable
        type="button"
        className={classes}
        onClick={onClick as React.MouseEventHandler}
      >
        {children}
      </Pressable>
    );
  }
  return (
    <Anchor {...rest} className={classes} href={href} onClick={onClick}>
      {children}
    </Anchor>
  );
}

type NoticeProps = Content & {
  title?: ReactNode;
  subtitle?: ReactNode;
  kind?: "success" | "info" | "warning" | "error";
  actions?: ReactNode;
  role?: string;
  icon?: ReactNode;
  onClick?: React.MouseEventHandler<HTMLDivElement>;
};

export function Callout({
  title,
  children,
  subtitle,
  kind = "info",
  actions,
  icon = true,
  role,
  className,
  onClick,
}: NoticeProps) {
  return (
    <div
      className={cx("ui-callout", className)}
      data-tone={kind}
      role={role || (kind === "error" ? "alert" : "status")}
      onClick={onClick}
    >
      {icon === true ? (
        <AppIcon
          icon={
            kind === "success"
              ? IconCircleCheck
              : kind === "info"
              ? IconInfoCircle
              : IconAlertTriangle
          }
        />
      ) : (
        icon
      )}
      <div className="ui-notice-content">
        {title && <strong>{title}</strong>}
        {subtitle && <div>{subtitle}</div>}
        {children}
      </div>
      {actions && <div className="ui-actions">{actions}</div>}
    </div>
  );
}

export function Empty({
  compact,
  className,
  icon,
  title,
  children,
  button,
}: Content & {
  icon?: ReactNode;
  title?: ReactNode;
  button?: ReactNode;
  compact?: boolean;
  kind?: string;
}) {
  return (
    <div className={cx("ui-empty", compact && "ui-empty--compact", className)}>
      {icon && <div className="ui-empty__icon">{icon}</div>}
      {title && <h2>{title}</h2>}
      {children && <div>{children}</div>}
      {button}
    </div>
  );
}

export function InlineLoading({
  description,
  className,
  success,
  stacked,
}: {
  description?: ReactNode;
  stacked?: boolean;
  className?: string;
  success?: boolean;
}) {
  return (
    <span className={cx("ui-loading", className)} data-stacked={stacked || undefined} role="status">
      {success ? (
        <AppIcon icon={IconCircleCheck} />
      ) : (
        <span className="ui-spinner" aria-hidden />
      )}
      {description}
    </span>
  );
}
export function PageLoading({
  description,
  className,
}: Pick<React.ComponentProps<typeof InlineLoading>, "description" | "className">) {
  const { t, ready } = useTranslation(undefined, { useSuspense: false });
  return (
    <div className={cn("flex min-h-full w-full items-center justify-center", className)}>
      <InlineLoading description={description ?? (ready ? t("Loading content...") : "Inhalte werden geladen …")} />
    </div>
  );
}

export function Avatar({
  image,
  alt = "",
  className,
  kind,
  onError,
  initials,
}: {
  image?: string;
  alt?: string;
  className?: string;
  kind?: string;
  onError?: React.ReactEventHandler<HTMLImageElement>;
  initials?: string;
}) {
  return (
    <span className={cx("ui-avatar", className)} data-size={kind}>
      {image ? (
        <img src={image} alt={alt} onError={onError} />
      ) : (
        initials || <AppIcon icon={IconUser} />
      )}
    </span>
  );
}

export function Tag({
  children,
  type,
  className,
}: Content & { type?: string }) {
  return (
    <span className={cx("ui-tag", className)} data-tone={type}>
      {children}
    </span>
  );
}

export function Item({
  children,
  title,
  subContent,
  hint,
  additional,
  image,
  wrapper,
  unread,
  className,
  active,
}: Content & {
  title?: ReactNode;
  subContent?: ReactNode;
  hint?: ReactNode;
  additional?: ReactNode;
  image?: ReactNode;
  wrapper?: string;
  kind?: string;
  unread?: boolean;
  active?: boolean;
}) {
  return (
    <div className={cx("ui-item", className)} data-active={active || undefined}>
      {image && <div className="ui-item__image">{image}</div>}
      <div className="ui-item__body">
        <div className="ui-item__title-wrapper">
          {unread && <span className="ui-item__unread" />}
          <strong>{title}</strong>
          {hint}
        </div>
        {children && <div className="ui-item__text">{children}</div>}
        {subContent && <div className="ui-item__text">{subContent}</div>}
      </div>
      {additional && <div className="ui-item__additional">{additional}</div>}
      {wrapper && (
        <AppIcon
          className="ui-item__arrow"
          icon={IconChevronRight}
        />
      )}
    </div>
  );
}

export function Story({ className, children }: Content) {
  return <div className={cx("ui-story", className)}>{children}</div>;
}

export function List({
  kind,
  children,
  className,
}: Content & { kind?: string }) {
  return (
    <ul className={cx("ui-list", className)} data-kind={kind}>
      {children}
    </ul>
  );
}

export function ListItem({ title, children }: Content & { title?: ReactNode }) {
  return (
    <li>
      {title && <strong className="ui-list__element__title">{title} </strong>}
      {children}
    </li>
  );
}

export function Table({ children }: Content) {
  return (
    <div className="ui-table">
      <DataTable>{children}</DataTable>
    </div>
  );
}

export function Brand() {
  return (
    <span className="ui-brand">
      <img src="/icon-192.png" alt="" />
      Hallo Inge
    </span>
  );
}
