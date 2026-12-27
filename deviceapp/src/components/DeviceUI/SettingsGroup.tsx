import { useId, type ReactNode } from "react";

export function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="grid min-w-0 max-w-[920px] gap-2 rounded-control border border-solid border-border bg-surface-raised p-4 text-text"
    >
      <h2 id={titleId} className="m-0 text-[1.35rem] leading-tight">{title}</h2>
      {children}
    </section>
  );
}
