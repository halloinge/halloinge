import React from "react";
import { useIsDesktop } from "./platform";

type Content = React.PropsWithChildren;

export function Sidebar({
  sidebar,
  active,
  children,
}: Content & {
  sidebar: React.ReactNode;
  active?: string | boolean;
}) {
  const desktop = useIsDesktop();
  return (
    <div className="ui-split">
      <section className="ui-index" hidden={!desktop && !!active}>
        {sidebar}
      </section>
      {(desktop || active) && (
        <div className="ui-sidebar-content__container" key={String(active)}>
          <div className="ui-content-section">{children}</div>
        </div>
      )}
    </div>
  );
}

export function SidebarHeader({ children }: Content & { noPadding?: boolean }) {
  return <header className="ui-index-header">{children}</header>;
}

export function SidebarScroll({ children }: Content) {
  return <div className="ui-sidebar-content__scroll">{children}</div>;
}

export function SidebarContentHeader({ children }: Content) {
  return <header className="ui-detail-header">{children}</header>;
}

export function SidebarContentBody({ children }: Content) {
  return <div className="ui-detail-body">{children}</div>;
}
