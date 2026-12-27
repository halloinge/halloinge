import { useEffect, useLayoutEffect, useRef } from "react";
import { beginCard, type CardContext } from "./nfcCards";

export function useNfcCards(context: CardContext) {
  const latest = useRef(context);
  const session = useRef<ReturnType<typeof beginCard>>(undefined);
  useLayoutEffect(() => {
    latest.current = context;
    session.current?.observe();
  });
  const mappings = context.cards?.map(({ uid, action, target }) => [uid, action, target].join(":")).join(",");
  useEffect(() => {
    const reader = window.avatarmedikiShell?.cards;
    if (!reader || !mappings) return;
    function release() {
      session.current?.release();
      session.current = undefined;
    }
    const unsubscribe = reader.subscribe(uid => {
      if (uid === null) release();
      else if (!session.current) session.current = beginCard(uid, () => latest.current);
    });
    return () => { unsubscribe(); release(); };
  }, [mappings]);
}
