import type { HTMLAttributes, ReactNode } from "react";
import styles from "./splitDetailLayout.module.scss";

type SplitDetailLayoutProps = Omit<
  HTMLAttributes<HTMLDivElement>,
  "children"
> & {
  visual: ReactNode;
  children: ReactNode;
  visualClassName?: string;
  contentClassName?: string;
};

export default function SplitDetailLayout({
  visual,
  children,
  className,
  visualClassName,
  contentClassName,
  ...props
}: SplitDetailLayoutProps) {
  return (
    <div
      {...props}
      className={[styles.layout, className].filter(Boolean).join(" ")}
    >
      <div
        className={[styles.visual, visualClassName].filter(Boolean).join(" ")}
      >
        {visual}
      </div>
      <div
        className={[styles.content, contentClassName]
          .filter(Boolean)
          .join(" ")}
      >
        {children}
      </div>
    </div>
  );
}
