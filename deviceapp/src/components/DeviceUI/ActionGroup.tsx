import type { ReactNode } from "react";
import { cn } from "./utils";

type ActionGroupProps = {
  ariaLabel?: string;
  children: ReactNode;
  align?: "start" | "center" | "end";
  className?: string;
};

export default function ActionGroup({
  ariaLabel,
  children,
  align = "center",
  className,
}: ActionGroupProps) {
  return (
    <div
      className={cn(
        "flex w-full flex-wrap items-stretch gap-4 [&>*]:flex-[0_1_14rem]",
        { start: "justify-start", center: "justify-center", end: "justify-end" }[align],
        className,
      )}
      role="group"
      aria-label={ariaLabel}
    >
      {children}
    </div>
  );
}
