import { useLayoutEffect, useRef, useState } from "react";

// Prefer a new row at each page boundary. An oversized note must still be
// readable from beginning to end, even if it fills several viewports.
export function readingPageOffsets(height: number, scrollHeight: number, rowTops: number[] = []) {
  const end = scrollHeight - height;
  const stops = [0];
  if (height <= 0) return stops;
  // Overlap continuous prose so a line cut at the edge is fully readable.
  const stride = rowTops.length ? height : Math.max(1, Math.floor(height * 0.9));
  let row = 0;
  let top = 0;
  while (top < end - 1) {
    const limit = top + stride;
    while (row < rowTops.length && rowTops[row] <= limit) row++;
    const candidate = rowTops[row - 1];
    top = Math.min(end, candidate > top + 1 ? candidate : limit);
    stops.push(top);
  }
  return stops;
}

export function useReadingPages<T extends HTMLElement>(contentKey: string | number) {
  const ref = useRef<T>(null);
  const stops = useRef([0]);
  const [position, setPosition] = useState({ page: 1, total: 1 });
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) {
      setPosition({ page: 1, total: 1 });
      return;
    }
    node.scrollTop = 0;
    let rows: number[] = [];
    const updatePage = () => {
      const total = stops.current.length;
      const next = stops.current.findIndex((top) => top > node.scrollTop + 1);
      const page = next < 0 ? total : Math.max(1, next);
      // Hide partial rows only at a page stop. While swiping, the entire
      // list stays visible. Never hide part of an oversized entry.
      if (rows.length) {
        const top = node.scrollTop;
        const height = node.clientHeight;
        let clipTop = 0;
        let clipBottom = 0;
        if (total > 1 && Math.abs(stops.current[page - 1] - top) <= 1) {
          const first = rows.find((row) => row > top + 1);
          if (
            page === total &&
            !rows.includes(top) &&
            first &&
            first <= stops.current[page - 2] + height
          ) {
            clipTop = first - top;
          }
          const following = stops.current[page];
          if (following && rows.includes(following)) {
            clipBottom = Math.max(0, top + height - following);
          }
        }
        node.style.clipPath = clipTop || clipBottom ? `inset(${clipTop}px 0 ${clipBottom}px)` : "";
      }
      setPosition((old) => (old.page === page && old.total === total ? old : { page, total }));
    };
    const measure = () => {
      const origin = node.getBoundingClientRect().top + node.clientTop - node.scrollTop;
      rows = node.matches("ol,ul")
        ? Array.from(node.children, (child) =>
            Math.round(child.getBoundingClientRect().top - origin),
          )
        : [];
      stops.current = readingPageOffsets(node.clientHeight, node.scrollHeight, rows);
      updatePage();
    };
    const resize = new ResizeObserver(measure);
    const observeChildren = () => {
      resize.disconnect();
      resize.observe(node);
      for (const child of node.children) resize.observe(child);
      measure();
    };
    const mutations = new MutationObserver(observeChildren);
    mutations.observe(node, { childList: true });
    node.addEventListener("scroll", updatePage);
    observeChildren();
    return () => {
      mutations.disconnect();
      resize.disconnect();
      node.removeEventListener("scroll", updatePage);
      if (rows.length) node.style.clipPath = "";
    };
  }, [contentKey]);
  const move = (delta: number) => {
    const node = ref.current;
    const top = stops.current[position.page - 1 + delta];
    if (node && top !== undefined) node.scrollTop = top;
  };
  return {
    ref,
    ...position,
    previous: position.page > 1 ? () => move(-1) : undefined,
    next: position.page < position.total ? () => move(1) : undefined,
  };
}
