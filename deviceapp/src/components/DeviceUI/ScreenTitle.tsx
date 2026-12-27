import type { ComponentPropsWithoutRef } from "react";
import { cn } from "./utils";

type ScreenTitleProps = ComponentPropsWithoutRef<"h1"> & {
  as?: "h1" | "h2";
};

export default function ScreenTitle({
  as: Heading = "h1",
  className,
  ...props
}: ScreenTitleProps) {
  return (
    <Heading
      {...props}
      className={cn(
        "m-0 w-full min-w-0 text-center text-[clamp(2rem,4vw,3.5rem)] font-extrabold leading-[1.15] text-balance wrap-anywhere text-inherit",
        className,
      )}
    />
  );
}
