import { Callout } from "ui";
import { useLayoutEffect, useRef, useState } from "react";
import { mountFrame, type AppView, type Invoke } from "./sandbox/host";

type Props = { title: string; view: AppView; invoke?: Invoke };

export default function IsolatedApp({ title, view, invoke }: Props) {
  const ref = useRef<HTMLIFrameElement>(null);
  const latest = useRef(invoke);
  const [failed, setFailed] = useState(false);
  const { html, css, script } = view;
  useLayoutEffect(() => {
    latest.current = invoke;
  }, [invoke]);
  useLayoutEffect(() => {
    if (!ref.current) return;
    return mountFrame(ref.current, {
      view: { type: "iframe", html, css, script },
      surface: "companion",
      invoke: payload => latest.current ? latest.current(payload) : Promise.reject(new Error()),
      onError: () => setFailed(true),
    }).close;
  }, [html, css, script]);
  return failed ? (
    <Callout kind="error">Diese App konnte die Aktion nicht ausführen. Bitte schließe die App und öffne sie erneut.</Callout>
  ) : (
    <iframe ref={ref} title={title} sandbox="allow-scripts" referrerPolicy="no-referrer"
      style={{ width: "100%", height: "min(60dvh, 36rem)", border: 0 }} />
  );
}
