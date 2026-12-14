"use client";

import { useEffect, useRef } from "react";

/**
 * Calls refresh every `ms` while the page is visible, and at once when the
 * person comes back to the tab, so tickets update by themselves (a scan at
 * the door, an accepted transfer) without reloading the page.
 */
export function useAutoRefresh(refresh: () => void, ms = 10_000) {
  const latest = useRef(refresh);
  latest.current = refresh;
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => { if (!timer) timer = setInterval(() => latest.current(), ms); };
    const stop = () => { if (timer) clearInterval(timer); timer = undefined; };
    const onVisibility = () => {
      if (document.visibilityState === "visible") { latest.current(); start(); } else stop();
    };
    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => { stop(); document.removeEventListener("visibilitychange", onVisibility); };
  }, [ms]);
}
