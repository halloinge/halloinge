import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Button as AriaButton } from "react-aria-components";
import { cn } from "./utils";

// Calls sit above both themes on a dark video backdrop.
const callButton = cva(
  "inline-flex min-h-touch items-center justify-center gap-2 rounded-full border-0 px-4 py-3 font-semibold text-white focus-visible:outline-white disabled:opacity-55",
  {
    variants: {
      iconOnly: { true: "size-touch shrink-0 p-0" },
      intent: {
        accept: "bg-[#45b978] text-[#07170d]",
        end: "bg-danger-action",
        retry: "bg-action",
        playback: "bg-[#e7f1ff] text-[#102b50]",
        tool: "min-h-12 justify-start rounded-control border border-solid border-[#425064] bg-[#273444] px-3 text-left text-[0.9rem] enabled:hover:bg-[#354960] aria-pressed:border-[#74c39a] aria-pressed:bg-[#22543d] [&_svg]:w-[1.1rem] [&_svg]:shrink-0 [&_svg]:text-[#aecfff]",
        toolbar: "bg-[#26323d] aria-expanded:bg-[#e7f1ff] aria-expanded:text-[#102b50]",
        close: "size-touch shrink-0 bg-[#2c3947] p-0",
      },
    },
    defaultVariants: { intent: "toolbar" },
  },
);

type Props = Omit<ComponentPropsWithoutRef<typeof AriaButton>, "className" | "onClick"> &
  VariantProps<typeof callButton> & {
    className?: string;
    onClick: () => void;
    disabled?: boolean;
    title?: string;
  };

export const CallButton = forwardRef<HTMLButtonElement, Props>(function CallButton(
  { intent, iconOnly, className, onClick, disabled, title, ...props },
  ref,
) {
  return (
    <AriaButton
      {...props}
      data-slot="call-button"
      render={(attrs) => <button {...attrs} title={title} />}
      onPress={onClick}
      isDisabled={disabled}
      ref={ref}
      className={cn(callButton({ intent, iconOnly }), className)}
    />
  );
});
