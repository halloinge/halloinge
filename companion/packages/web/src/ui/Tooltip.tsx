import React, { useRef } from "react";
import { Pressable } from "./Controls";
import Tippy from "@tippyjs/react";
import type { Plugin } from "tippy.js";
import "tippy.js/dist/tippy.css";

const dismissOnEscape: Plugin = {
  fn(instance) {
    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      instance.hide();
      if (instance.props.interactive && instance.reference instanceof HTMLElement) {
        instance.reference.focus();
      }
    }
    return {
      onShow: () => document.addEventListener("keydown", dismiss),
      onHide: () => document.removeEventListener("keydown", dismiss),
      onDestroy: () => document.removeEventListener("keydown", dismiss),
    };
  },
};

export function Tooltip({
  content,
  trigger = "hover",
  children,
  "aria-label": label,
}: {
  content: React.ReactNode;
  trigger?: "hover" | "click";
  children: React.ReactElement;
  "aria-label"?: string;
}) {
  const interactive = trigger === "click";
  // Pass the click trigger by reference. Cloning it makes Tippy read the
  // deprecated element.ref property in React 19.
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      {interactive && (
        <Pressable
          ref={button}
          type="button"
          className="ui-popover-trigger"
          aria-label={label}
          aria-haspopup="dialog"
        >
          {children}
        </Pressable>
      )}
      <Tippy
        reference={interactive ? button : undefined}
        content={content}
        plugins={[dismissOnEscape]}
        arrow={false}
        className={interactive ? "ui-popover" : "ui-tooltip"}
        trigger={interactive ? "click" : "mouseenter focus click"}
        role={interactive ? "dialog" : "tooltip"}
        interactive={interactive}
        appendTo={
          interactive ? "parent" : (reference) => reference.closest("dialog") || document.body
        }
      >
        {interactive ? undefined : children}
      </Tippy>
    </>
  );
}
