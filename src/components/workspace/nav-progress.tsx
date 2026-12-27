"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

const START = "evergrace:navigate";

/** For moves made by code rather than by clicking a link. */
export const announceNavigation = () => window.dispatchEvent(new Event(START));

/**
 * A thin bar along the top while the next page is fetched. Used instead of
 * loading.tsx, which would send "200 OK" before a missing page could say 404.
 */
export function NavProgress() {
  const here = `${usePathname()}?${useSearchParams()}`;
  const [busy, setBusy] = useState(false);

  useEffect(() => setBusy(false), [here]);

  useEffect(() => {
    const start = () => setBusy(true);
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target || link.hasAttribute("download")) return;
      const { origin, pathname, search } = new URL(link.href);
      if (origin !== location.origin || pathname.startsWith("/api/")) return;
      if (pathname + search !== location.pathname + location.search) start();
    };
    // On the way down, because Link stops the browser's own handling on the way up.
    document.addEventListener("click", onClick, true);
    window.addEventListener(START, start);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener(START, start);
    };
  }, []);

  // A move that was called off, or a page that never comes, must not leave it running.
  useEffect(() => {
    if (!busy) return undefined;
    const timer = setTimeout(() => setBusy(false), 10_000);
    return () => clearTimeout(timer);
  }, [busy]);

  return busy ? <div aria-hidden className="nav-progress no-print" /> : null;
}
