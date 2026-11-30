"use client";

import { useEffect, useRef } from "react";

// The app's pages scroll inside <main>, not the window. Observing against
// that element is what makes the 600px head start work; against the
// viewport, the clipping <main> would only report once the sentinel is
// actually on screen.
function scrollParent(el: Element): Element | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if (overflowY === "auto" || overflowY === "scroll") return p;
  }
  return null;
}

/**
 * Calls `loadMore` when the returned ref's element (a sentinel placed under
 * a list) scrolls within 600px of view — no "Load more" button.
 *
 * The observer is rebuilt whenever `canLoad` or `deps` change. A fresh
 * observer reports straight away if the sentinel is already in view, so when
 * one page doesn't fill the screen, the next one loads too. Pass
 * `canLoad = false` while a load is running, or after one failed, so it
 * can't fire twice or retry in a loop.
 */
export function useInfiniteScroll<T extends Element = HTMLDivElement>(
  loadMore: () => void,
  canLoad: boolean,
  deps: unknown[] = []
) {
  const ref = useRef<T>(null);
  const latest = useRef(loadMore);
  latest.current = loadMore;

  useEffect(() => {
    const el = ref.current;
    if (!el || !canLoad) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) latest.current();
      },
      { root: scrollParent(el), rootMargin: "600px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canLoad, ...deps]);

  return ref;
}
