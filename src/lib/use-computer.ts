"use client";

import { useSyncExternalStore } from "react";

const QUERY = "(min-width: 1024px)";

function subscribe(changed: () => void) {
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", changed);
  return () => media.removeEventListener("change", changed);
}

/** True on a computer-sized screen, false on a smaller one, null until the page runs in the browser. */
export function useComputer(): boolean | null {
  return useSyncExternalStore<boolean | null>(subscribe, () => window.matchMedia(QUERY).matches, () => null);
}
