"use client";

import { useEffect, useRef, useState } from "react";

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  const media = useRef<MediaQueryList | null>(null);

  useEffect(() => {
    media.current = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setReduced(Boolean(media.current?.matches));
    apply();
    media.current.addEventListener("change", apply);
    return () => media.current?.removeEventListener("change", apply);
  }, []);

  return reduced;
}
