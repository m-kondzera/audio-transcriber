"use client";

import { useEffect, useState } from "react";

export function usePrefersReducedMotion(): boolean {
  const [prefers, setPrefers] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (e: MediaQueryListEvent) => setPrefers(e.matches);
    mq.addEventListener("change", onChange);
    // Read the current OS preference once on mount (external system sync).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPrefers(mq.matches);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return prefers;
}
