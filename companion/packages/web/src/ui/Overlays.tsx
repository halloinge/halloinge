import React, {
  cloneElement,
  createContext,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import classNames from "classnames";
import { AppIcon } from "./AppIcon";
import { IconChevronDown, IconX } from "@tabler/icons-react";
import { Button } from "./Primitives";
import { DialogSurface, Disclosure, DisclosureTrigger, Pressable } from "./Controls";
import "./overlays.scss";

type ConfirmActionProps = Omit<React.ComponentProps<typeof Button>, "onClick" | "type" | "href"> & {
  heading: React.ReactNode;
  description?: React.ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
};

export function ConfirmAction({
  heading,
  description,
  confirmLabel,
  onConfirm,
  ...trigger
}: ConfirmActionProps) {
  const { t } = useTranslation();
  return (
    <ModalWrapper
      customButton={<Button {...trigger} />}
      danger
      modalHeading={heading}
      primaryButtonText={confirmLabel}
      primaryButtonDisabled={trigger.disabled}
      secondaryButtonText={t("Cancel", "Abbrechen")}
      handleSubmit={onConfirm}
    >
      {description}
    </ModalWrapper>
  );
}

type ModalProps = React.PropsWithChildren<{
  id?: string;
  open?: boolean;
  className?: string;
  modalHeading: React.ReactNode;
  modalLabel?: React.ReactNode;
  modalAriaLabel?: string;
  iconDescription?: string;
  hideClose?: boolean;
  passiveModal?: boolean;
  danger?: boolean;
  warning?: boolean;
  width?: "wide" | "narrow" | "full";
  kindMobile?: "fullscreen" | "bottomsheet";
  primaryButtonText?: React.ReactNode;
  secondaryButtonText?: React.ReactNode;
  primaryButtonDisabled?: boolean;
  secondaryButtonDisabled?: boolean;
  onRequestClose?: () => void;
  onRequestSubmit?: () => void;
  onSecondarySubmit?: () => void;
  shouldSubmitOnEnter?: boolean;
  inPortal?: boolean;
  lazyLoad?: boolean;
  overscrollBehavior?: "inside";
}>;

export function Modal(props: ModalProps) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const {
    open,
    onRequestClose,
    onRequestSubmit,
    onSecondarySubmit,
    primaryButtonText,
    secondaryButtonText,
    primaryButtonDisabled,
  } = props;

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node || !open) return;
    const opener = document.activeElement;
    node.showModal();
    return () => {
      node.close();
      // React may detach the portal before close() can return focus.
      if (
        opener instanceof HTMLElement &&
        opener.isConnected &&
        document.activeElement === document.body
      ) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <DialogSurface
      ref={dialog}
      id={props.id}
      role="dialog"
      aria-modal="true"
      aria-label={props.modalAriaLabel}
      aria-labelledby={props.modalAriaLabel ? undefined : titleId}
      className={classNames("ui-modal", props.className)}
      data-width={props.width}
      data-mobile={props.kindMobile}
      onCancel={(event) => {
        // A pending operation may veto the close by keeping open=true.
        event.preventDefault();
        onRequestClose?.();
      }}
      onClick={(event) => {
        event.stopPropagation();
        if (event.target !== event.currentTarget) return;
        const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < left ||
          event.clientX > right ||
          event.clientY < top ||
          event.clientY > bottom
        )
          onRequestClose?.();
      }}
      onKeyDown={(event) => {
        if (
          props.shouldSubmitOnEnter &&
          event.key === "Enter" &&
          !event.defaultPrevented &&
          !event.nativeEvent.isComposing &&
          event.target instanceof HTMLInputElement &&
          !event.target.form &&
          !primaryButtonDisabled &&
          !props.passiveModal
        ) {
          event.preventDefault();
          onRequestSubmit?.();
        }
      }}
    >
      <header className="ui-modal-header">
        <div>
          {props.modalLabel && <div className="ui-modal-label">{props.modalLabel}</div>}
          <h2 id={titleId}>{props.modalHeading}</h2>
        </div>
        {!props.hideClose && onRequestClose && (
          <Pressable
            type="button"
            className="ui-modal-close"
            aria-label={props.iconDescription || t("Close")}
            onClick={() => onRequestClose()}
          >
            <AppIcon icon={IconX} />
          </Pressable>
        )}
      </header>
      <div className="ui-modal-content">{props.children}</div>
      {!props.passiveModal && (primaryButtonText || secondaryButtonText) && (
        <footer className="ui-modal-footer">
          {secondaryButtonText && (
            <Button
              type="button"
              kind="secondary"
              disabled={props.secondaryButtonDisabled}
              onClick={() => (onSecondarySubmit ?? onRequestClose)?.()}
            >
              {secondaryButtonText}
            </Button>
          )}
          {primaryButtonText && (
            <Button
              type="button"
              kind={props.danger ? "danger" : "primary"}
              disabled={primaryButtonDisabled}
              onClick={() => onRequestSubmit?.()}
            >
              {primaryButtonText}
            </Button>
          )}
        </footer>
      )}
    </DialogSurface>,
    document.body,
  );
}

type ModalWrapperProps = Omit<ModalProps, "open" | "onRequestSubmit" | "onRequestClose"> & {
  customButton: React.ReactElement<React.ButtonHTMLAttributes<HTMLButtonElement>>;
  handleSubmit?: (close: () => void) => void;
  handleClose?: () => void;
  shouldCloseAfterSubmit?: boolean;
};

export function ModalWrapper({
  customButton,
  handleSubmit,
  handleClose,
  shouldCloseAfterSubmit = true,
  ...props
}: ModalWrapperProps) {
  const [open, setOpen] = useState(false);
  function close() {
    setOpen(false);
    handleClose?.();
  }
  return (
    <>
      {cloneElement(customButton, {
        type: "button",
        "aria-haspopup": "dialog",
        onClick: (event) => {
          customButton.props.onClick?.(event);
          if (!event.defaultPrevented) setOpen(true);
        },
      })}
      <Modal
        {...props}
        open={open}
        onRequestClose={close}
        onRequestSubmit={() => {
          handleSubmit?.(close);
          if (shouldCloseAfterSubmit) close();
        }}
      />
    </>
  );
}

export function Tabs({
  children,
  className,
  "aria-label": label,
}: React.PropsWithChildren<{
  "aria-label": string;
  className?: string;
  selected?: string;
}>) {
  return (
    <div role="tablist" aria-label={label} className={classNames("ui-tabs", className)}>
      {children}
    </div>
  );
}

type TabProps = {
  label: React.ReactNode;
  selected: boolean;
  onClick: () => void;
  onKeyDown: React.KeyboardEventHandler<HTMLButtonElement>;
  renderAnchor?: () => React.ReactElement<React.ButtonHTMLAttributes<HTMLButtonElement>>;
};

export function Tab({ label, selected, renderAnchor, onClick, onKeyDown }: TabProps) {
  const anchor = renderAnchor?.() || <Pressable type="button">{label}</Pressable>;
  return cloneElement(anchor, {
    className: classNames("ui-tab", anchor.props.className),
    role: "tab",
    tabIndex: selected ? 0 : -1,
    "aria-selected": selected,
    onClick,
    onKeyDown,
  });
}

type AccordionState = {
  name?: string;
  mountOnEnter?: boolean;
  onStateChange?: (state: { current: { isEnter: boolean } }) => void;
};
const AccordionContext = createContext<AccordionState>({});

export function Accordion({
  children,
  className,
  allowMultiple,
  mountOnEnter,
  onStateChange,
}: React.PropsWithChildren<
  Omit<AccordionState, "name"> & {
    allowMultiple?: boolean;
    className?: string;
  }
>) {
  const name = useId();
  return (
    <AccordionContext.Provider
      value={{
        name: allowMultiple ? undefined : name,
        mountOnEnter,
        onStateChange,
      }}
    >
      <div className={classNames("ui-accordion", className)}>{children}</div>
    </AccordionContext.Provider>
  );
}

export function AccordionItem({
  children,
  header,
  headingTag: Heading = "span",
  initialEntered = false,
}: React.PropsWithChildren<{
  header: React.ReactNode;
  headingTag?: "span" | "h2" | "h3" | "h4" | "h5" | "h6";
  initialEntered?: boolean;
}>) {
  const { name, mountOnEnter, onStateChange } = useContext(AccordionContext);
  const [visited, setVisited] = useState(initialEntered);
  return (
    <Disclosure
      className="ui-accordion-item"
      name={name}
      open={initialEntered}
      onToggle={(event) => {
        if (event.target !== event.currentTarget) return;
        const isEnter = event.currentTarget.open;
        if (isEnter) setVisited(true);
        onStateChange?.({ current: { isEnter } });
      }}
    >
      <DisclosureTrigger>
        <Heading>{header}</Heading>
        <AppIcon icon={IconChevronDown} />
      </DisclosureTrigger>
      {(!mountOnEnter || visited) && <div className="ui-accordion-panel">{children}</div>}
    </Disclosure>
  );
}
